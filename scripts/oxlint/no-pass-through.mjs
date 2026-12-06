const rule = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow exported declarations that only alias imports or forward calls",
    },
    schema: [],
    messages: {
      importAlias:
        "Export the imported binding directly or add behavior instead of wrapping it in '{{name}}'.",
      typeImportAlias:
        "Type '{{name}}' is re-exported from this implementation module; remove the re-export or define a local public type.",
      forwardedCall: "Exported '{{name}}' only forwards a call; inline the call or add behavior.",
    },
  },
  create(context) {
    let importedNames = new Set();
    let importedTypeNames = new Set();
    let exportedNames = new Set();
    let isBarrel = false;
    const fileName = context.getFilename();
    const isIndexFile = /(?:^|[\\/])index\.[cm]?[jt]sx?$/.test(fileName);

    return {
      Program(program) {
        importedNames = new Set();
        importedTypeNames = new Set();
        exportedNames = new Set();
        const statements = program.body;
        const exportStatements = statements.filter(isExportStatement);
        isBarrel =
          isIndexFile ||
          (exportStatements.length > 0 &&
            statements.every(
              (statement) =>
                statement.type === "ImportDeclaration" ||
                statement.type === "ExportAllDeclaration" ||
                (statement.type === "ExportNamedDeclaration" && !statement.declaration),
            ));

        for (const statement of statements) {
          if (statement.type === "ImportDeclaration") {
            for (const specifier of statement.specifiers) {
              if (statement.importKind === "type" || specifier.importKind === "type") {
                importedTypeNames.add(specifier.local.name);
              } else {
                importedNames.add(specifier.local.name);
              }
            }
          }

          if (statement.type === "ExportNamedDeclaration") {
            if (statement.declaration) {
              addDeclarationNames(exportedNames, statement.declaration);
            } else if (!statement.source) {
              for (const specifier of statement.specifiers) {
                if (specifier.exportKind !== "type") {
                  exportedNames.add(specifier.local.name);
                }
              }
            }
          }

          if (statement.type === "ExportDefaultDeclaration") {
            const declaration = statement.declaration;
            if (declaration.type === "Identifier") {
              exportedNames.add(declaration.name);
            } else if (declaration.type === "FunctionDeclaration" && declaration.id) {
              exportedNames.add(declaration.id.name);
            }
          }
        }
      },

      FunctionDeclaration(node) {
        if (isBarrel || !isTopLevelFunction(node) || !node.id || !exportedNames.has(node.id.name)) {
          return;
        }
        reportForwarder(node, node.id.name, node);
      },

      VariableDeclarator(node) {
        if (
          isBarrel ||
          node.parent.kind !== "const" ||
          !isTopLevelVariable(node) ||
          node.id.type !== "Identifier" ||
          !exportedNames.has(node.id.name)
        ) {
          return;
        }

        const name = node.id.name;
        if (isImportedBinding(node.init, importedNames)) {
          context.report({ node, messageId: "importAlias", data: { name } });
          return;
        }

        if (isFunctionExpression(node.init)) {
          reportForwarder(node.init, name, node);
        }
      },

      ExportDefaultDeclaration(node) {
        if (isBarrel) {
          return;
        }

        const declaration = node.declaration;
        if (isImportedBinding(declaration, importedNames)) {
          context.report({
            node,
            messageId: "importAlias",
            data: { name: "default" },
          });
        } else if (
          declaration.type === "ArrowFunctionExpression" ||
          declaration.type === "FunctionExpression"
        ) {
          reportForwarder(declaration, "default", node);
        } else if (declaration.type === "FunctionDeclaration" && !declaration.id) {
          reportForwarder(declaration, "default", node);
        }
      },

      ExportNamedDeclaration(node) {
        if (isBarrel || !node.source || node.exportKind === "type") {
          return;
        }
        for (const specifier of node.specifiers) {
          if (specifier.exportKind !== "type") {
            context.report({
              node: specifier,
              messageId: "importAlias",
              data: { name: specifier.exported.name ?? "export" },
            });
          }
        }
      },

      ExportSpecifier(node) {
        if (
          isBarrel ||
          node.parent.source ||
          node.local.type !== "Identifier" ||
          (!importedNames.has(node.local.name) && !importedTypeNames.has(node.local.name))
        ) {
          return;
        }
        if (
          importedTypeNames.has(node.local.name) &&
          (node.exportKind === "type" || node.parent.exportKind === "type")
        ) {
          context.report({
            node,
            messageId: "typeImportAlias",
            data: { name: node.exported.name ?? "export" },
          });
          return;
        }
        if (!importedNames.has(node.local.name) || node.exportKind === "type") {
          return;
        }
        context.report({
          node,
          messageId: "importAlias",
          data: { name: node.exported.name ?? "export" },
        });
      },
    };

    function reportForwarder(fn, name, node) {
      const call = getReturnedCall(fn);
      if (call && forwardsParameters(fn.params, call)) {
        context.report({ node, messageId: "forwardedCall", data: { name } });
      }
    }
  },
};

function isExportStatement(statement) {
  return (
    statement.type === "ExportAllDeclaration" ||
    statement.type === "ExportNamedDeclaration" ||
    statement.type === "ExportDefaultDeclaration"
  );
}

function addDeclarationNames(names, declaration) {
  if (declaration.type === "FunctionDeclaration" && declaration.id) {
    names.add(declaration.id.name);
  } else if (declaration.type === "VariableDeclaration") {
    for (const declarator of declaration.declarations) {
      if (declarator.id.type === "Identifier") {
        names.add(declarator.id.name);
      }
    }
  }
}

function isTopLevelFunction(node) {
  return (
    node.parent.type === "Program" ||
    ((node.parent.type === "ExportNamedDeclaration" ||
      node.parent.type === "ExportDefaultDeclaration") &&
      node.parent.parent.type === "Program")
  );
}

function isTopLevelVariable(node) {
  const declaration = node.parent;
  const parent = declaration.parent;
  return (
    (declaration.type === "VariableDeclaration" && parent.type === "Program") ||
    (declaration.type === "VariableDeclaration" &&
      parent.type === "ExportNamedDeclaration" &&
      parent.parent.type === "Program")
  );
}

function isFunctionExpression(node) {
  return node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";
}

function isImportedBinding(expression, importedNames) {
  return expression?.type === "Identifier"
    ? importedNames.has(expression.name)
    : expression?.type === "MemberExpression" && importedNames.has(rootIdentifier(expression));
}

function getReturnedCall(fn) {
  if (fn.body.type === "CallExpression" && !fn.body.typeArguments && !fn.body.typeParameters) {
    return fn.body;
  }
  if (
    fn.body.type === "BlockStatement" &&
    fn.body.body.length === 1 &&
    fn.body.body[0].type === "ReturnStatement" &&
    fn.body.body[0].argument?.type === "CallExpression" &&
    !fn.body.body[0].argument.typeArguments &&
    !fn.body.body[0].argument.typeParameters
  ) {
    return fn.body.body[0].argument;
  }
  return null;
}

function forwardsParameters(parameters, call) {
  const parameterDescriptors = parameters.map((parameter) => {
    if (parameter.type === "Identifier") {
      return { name: parameter.name, rest: false };
    }
    if (parameter.type === "RestElement" && parameter.argument.type === "Identifier") {
      return { name: parameter.argument.name, rest: true };
    }
    return null;
  });
  if (parameterDescriptors.some((parameter) => parameter === null)) {
    return false;
  }

  if (argumentsMatch(call.arguments, parameterDescriptors)) {
    return true;
  }

  const receiver = rootIdentifier(call.callee);
  return (
    parameterDescriptors.length > 0 &&
    !parameterDescriptors[0].rest &&
    receiver === parameterDescriptors[0].name &&
    argumentsMatch(call.arguments, parameterDescriptors.slice(1))
  );
}

function argumentsMatch(args, parameters) {
  return (
    args.length === parameters.length &&
    args.every((argument, index) => {
      const parameter = parameters[index];
      if (parameter.rest) {
        return (
          argument.type === "SpreadElement" &&
          argument.argument.type === "Identifier" &&
          argument.argument.name === parameter.name
        );
      }
      return argument.type === "Identifier" && argument.name === parameter.name;
    })
  );
}

function rootIdentifier(expression) {
  if (expression.type === "Identifier") {
    return expression.name;
  }
  if (expression.type === "MemberExpression") {
    return rootIdentifier(expression.object);
  }
  return undefined;
}

export default {
  meta: { name: "open-pantry" },
  rules: { "no-pass-through-export": rule },
};
