import { describe, it } from "node:test";
import { RuleTester } from "oxlint/plugins-dev";
import plugin from "./no-pass-through.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });

ruleTester.run("no-pass-through-export", plugin.rules["no-pass-through-export"], {
  valid: [
    {
      name: "barrel files may re-export imported names",
      code: `import { target } from "./target.js"; export { target };`,
    },
    {
      name: "non-barrel files may export real behavior",
      code: `import { target } from "./target.js"; export const wrapped = (value) => target(value + 1);`,
    },
    {
      name: "functions that are not exported are outside the rule",
      code: `const wrapped = (value) => target(value);`,
    },
    {
      name: "forwarders that transform arguments are not pass-throughs",
      code: `export const wrapped = (value) => target(String(value));`,
    },
    {
      name: "barrel files may re-export source modules",
      code: `export { target } from "./target.js"; export * from "./other.js";`,
    },
    {
      name: "index modules may expose their public API",
      filename: "/project/packages/api-client/src/index.ts",
      code: `export const createClient = (baseUrl?: string) => createTypedClient<ApiPaths>(baseUrl);`,
    },
    {
      name: "generic specialization is meaningful behavior",
      code: `export const createClient = (baseUrl?: string) => createTypedClient<ApiPaths>(baseUrl);`,
    },
    {
      name: "type-only re-exports are not runtime wrappers",
      code: `export type { Person } from "./person.js"; const helper = 1;`,
    },
    {
      name: "implementation modules may import types without re-exporting them",
      code: `import type { Person } from "./person.js"; export function getPerson(): Person { return null as any; }`,
    },
    {
      name: "forwarders with additional behavior are not pass-throughs",
      code: `export function wrapped(value) { if (!value) return null; return target(value); }`,
    },
  ],
  invalid: [
    {
      name: "exported function declaration forwarding its parameters",
      code: `export function wrapped(value) { return target(value); }`,
      errors: [{ messageId: "forwardedCall" }],
    },
    {
      name: "exported arrow function forwarding its parameters",
      code: `export const wrapped = (value) => target(value);`,
      errors: [{ messageId: "forwardedCall" }],
    },
    {
      name: "repository method forwarder with a receiver parameter",
      code: `export const wrapped = (persistence, id) => persistence.repository.get(id);`,
      errors: [{ messageId: "forwardedCall" }],
    },
    {
      name: "exported const aliasing an imported binding",
      code: `import { target } from "./target.js"; export const wrapped = target;`,
      errors: [{ messageId: "importAlias" }],
    },
    {
      name: "local const alias exported from a non-barrel file",
      code: `import { target } from "./target.js"; const wrapped = target; export { wrapped }; const local = 1;`,
      errors: [{ messageId: "importAlias" }],
    },
    {
      name: "direct import re-export from a non-barrel file",
      code: `import { target } from "./target.js"; export { target }; const local = 1;`,
      errors: [{ messageId: "importAlias" }],
    },
    {
      name: "imported type re-export from an implementation module",
      code: `import type { Person } from "./person.js"; export type { Person }; export function getPerson(): Person { return null as any; }`,
      errors: [{ messageId: "typeImportAlias" }],
    },
    {
      name: "default exported arrow function forwarding its arguments",
      code: `export default (value) => target(value);`,
      errors: [{ messageId: "forwardedCall" }],
    },
    {
      name: "rest parameters forwarded as a spread",
      code: `export const wrapped = (...args) => target(...args);`,
      errors: [{ messageId: "forwardedCall" }],
    },
    {
      name: "named default-exported function forwarding its arguments",
      code: `export default function wrapped(value) { return target(value); }`,
      errors: [{ messageId: "forwardedCall" }],
    },
    {
      name: "namespace import alias",
      code: `import * as api from "./api.js"; export const wrapped = api.target;`,
      errors: [{ messageId: "importAlias" }],
    },
  ],
});
