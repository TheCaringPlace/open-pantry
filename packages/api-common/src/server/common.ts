import Fastify, { type FastifyError } from "fastify";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  ZodTypeProvider,
} from "@fastify/type-provider-zod";
import { healthSchema, problemDetailsSchema } from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { config } from "../config.js";
import { resolveRequestId } from "../http/request-id.js";
import { sendProblem } from "../http/problem.js";
import { registerFrontend } from "../http/frontend.js";
import { z } from "zod";

export function createCommonServer(options: {
  persistence: Persistence;
  frontend: { basePath: "/" | "/time-tracker"; directory: string };
  apiBasePath?: string;
  onClose?: () => void | Promise<void>;
}) {
  const { persistence } = options;
  const apiBasePath = options.apiBasePath ?? "/api";
  const app = Fastify({
    requestIdHeader: false,
    genReqId: (request) => resolveRequestId(request.headers["x-request-id"]),
    logger: {
      level: config.logLevel,
      redact: ["req.headers.authorization", "req.headers.cookie", "res.headers.set-cookie"],
    },
    // With pinned proxies, forwarded client-IP/protocol headers are honored only from those
    // addresses; with an empty list the behavior matches a directly exposed development
    // socket, and production logs a warning.
    trustProxy: config.trustedProxies.length > 0 ? config.trustedProxies : true,
  }).withTypeProvider<ZodTypeProvider>();

  // The plugin is always registered so that per-route limits (such as the unauthenticated
  // Time Tracker kiosk routes) keep applying; DISABLE_RATE_LIMITING only lifts the shared
  // per-IP limit on routes without their own configuration.
  app.register(rateLimit, {
    global: !config.disableRateLimiting,
    max: 300,
    timeWindow: "1 minute",
  });
  if (config.isProduction && config.trustedProxies.length === 0) {
    app.log.warn(
      "TRUSTED_PROXIES is not set, so forwarded client-IP and protocol headers are trusted. " +
        "Set TRUSTED_PROXIES to the addresses of your reverse proxy to keep per-IP rate " +
        "limiting and request logs accurate.",
    );
  }
  app.decorateRequest("pantryAuthContext", null);
  app.addHook("onRequest", async (request, reply) => {
    reply.header("x-request-id", request.id);
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  const sessionCookieSecurity = [{ pantrySessionCookie: [] }, { securePantrySessionCookie: [] }];
  const authenticatedSecurity = [...sessionCookieSecurity, { personalAccessToken: [] }];
  app.addHook("onRoute", (routeOptions) => {
    const schema = routeOptions.schema ?? {};
    // Better Auth owns its response format and this catch-all route is hidden from OpenAPI.
    if (schema.hide) {
      return;
    }

    const response: Record<string, unknown> = Object.assign({}, schema.response);
    response.default ??= problemDetailsSchema;
    response[500] ??= problemDetailsSchema;
    if (schema.body || schema.params || schema.querystring || schema.headers) {
      response[400] ??= problemDetailsSchema;
    }
    if (routeOptions.preHandler) {
      response[401] ??= problemDetailsSchema;
      response[403] ??= problemDetailsSchema;
    }

    const isPersonalAccessTokenRoute = routeOptions.url.includes("/personal-access-tokens");
    routeOptions.schema = {
      ...schema,
      response,
      ...(!routeOptions.preHandler || schema.security
        ? {}
        : {
            security: isPersonalAccessTokenRoute ? sessionCookieSecurity : authenticatedSecurity,
          }),
    };
  });
  // The OpenAPI document inventories every endpoint, so it is only published outside
  // production; production requests for it receive the normal 404.
  if (!config.isProduction) {
    app.register(swagger, {
      openapi: {
        openapi: "3.1.0",
        info: { title: "Open Pantry API", version: "0.1.0-alpha.0" },
        components: {
          securitySchemes: {
            pantrySessionCookie: {
              type: "apiKey",
              in: "cookie",
              name: "pantry.session_token",
              description: "Better Auth session cookie for local or non-secure deployments.",
            },
            securePantrySessionCookie: {
              type: "apiKey",
              in: "cookie",
              name: "__Secure-pantry.session_token",
              description: "Better Auth session cookie for secure deployments.",
            },
            personalAccessToken: {
              type: "http",
              scheme: "bearer",
              bearerFormat: "PAT",
              description: "Personal access token supplied as a Bearer token.",
            },
          },
        },
        tags: [
          { name: "branding" },
          { name: "people" },
          { name: "configuration" },
          { name: "facilities" },
          { name: "forms" },
          { name: "health" },
          { name: "identity" },
          { name: "income bands" },
          { name: "personal access tokens" },
          { name: "reports" },
          { name: "services" },
          { name: "time-entries" },
          { name: "users" },
          { name: "visits" },
        ],
      },
      transform: transformProblemResponses,
    });
  }

  app.setErrorHandler((error: FastifyError, request, reply) => {
    const status =
      error.statusCode && error.statusCode >= 400 && error.statusCode < 600
        ? error.statusCode
        : 500;
    if (status >= 500) {
      request.log.error({ err: error }, "Request failed");
    }
    const validationErrors = error.validation?.map((issue) => ({
      field: validationField(error.validationContext, issue.instancePath),
      message: issue.message ?? "Invalid value.",
    }));
    let detail: string;
    if (validationErrors?.length) {
      detail = "One or more request fields are invalid.";
    } else if (status < 500) {
      detail = "The request could not be processed.";
    } else {
      detail = "An unexpected error occurred.";
    }
    return sendProblem(reply, status, detail, undefined, validationErrors);
  });
  app.setNotFoundHandler((_request, reply) =>
    sendProblem(reply, 404, "The requested resource was not found."),
  );

  app.register(
    async (healthRoutes) => {
      healthRoutes.get(
        "/health/live",
        {
          schema: {
            tags: ["health"],
            summary: "Liveness probe",
            response: { 200: healthSchema },
          },
        },
        async () => ({ status: "ok" as const, checks: { process: "ok" as const } }),
      );

      healthRoutes.get(
        "/health/ready",
        {
          schema: {
            tags: ["health"],
            summary: "Readiness probe",
            response: { 200: healthSchema, 503: healthSchema },
          },
        },
        async (_request, reply) => {
          try {
            await persistence.checkConnection();
            return { status: "ok" as const, checks: { database: "ok" as const } };
          } catch {
            return reply
              .code(503)
              .send({ status: "degraded" as const, checks: { database: "failed" as const } });
          }
        },
      );
    },
    { prefix: apiBasePath },
  );

  if (!config.isProduction) {
    app.get(
      `${apiBasePath}/openapi.json`,
      {
        schema: { hide: true },
      },
      async (_request, reply) => reply.type("application/json").send(getOpenApiDocument(app)),
    );
  }

  registerFrontend(app, options.frontend);

  app.addHook("onClose", async () => {
    await options.onClose?.();
    await persistence.close();
  });
  return app;
}

export type CommonServer = ReturnType<typeof createCommonServer>;

function transformProblemResponses(document: Parameters<typeof jsonSchemaTransform>[0]) {
  const transformed = jsonSchemaTransform(document);
  const sourceResponses = document.schema.response;
  const transformedResponses = transformed.schema.response;
  if (!isRecord(sourceResponses) || !isRecord(transformedResponses)) {
    return transformed;
  }

  const response = { ...transformedResponses };
  for (const [status, responseSchema] of Object.entries(sourceResponses)) {
    if (responseSchema !== problemDetailsSchema || !response[status]) {
      continue;
    }
    response[status] = {
      description: problemResponseDescription(status),
      content: {
        "application/problem+json": {
          schema: response[status],
        },
      },
    };
  }

  return {
    ...transformed,
    schema: {
      ...transformed.schema,
      response,
    },
  };
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  z.record(z.string(), z.unknown()).safeParse(value).success;

function problemResponseDescription(status: string): string {
  switch (status) {
    case "400":
      return "The request is invalid, including field-level validation details when available.";
    case "401":
      return "Authentication is required.";
    case "403":
      return "The caller is not authorized to perform this operation.";
    case "500":
      return "An unexpected server error occurred.";
    case "default":
      return "An error response in Problem Details format.";
    default:
      return `The request failed with status ${status}.`;
  }
}

function validationField(context: string | undefined, instancePath: string): string {
  let prefix = "request";
  if (context === "querystring") {
    prefix = "query";
  } else if (context === "params") {
    prefix = "path";
  } else if (context === "headers") {
    prefix = "headers";
  } else if (context === "body") {
    prefix = "body";
  }
  const fieldPath = instancePath
    .split("/")
    .slice(1)
    .map((segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~"))
    .join(".");
  return fieldPath ? `${prefix}.${fieldPath}` : prefix;
}

export function getOpenApiDocument(app: ReturnType<typeof createCommonServer>) {
  const document = app.swagger();
  preserveFieldRequiredMetadata(document);
  return document;
}

const schemaChildKeys = new Set([
  "additionalProperties",
  "allOf",
  "anyOf",
  "else",
  "if",
  "items",
  "not",
  "oneOf",
  "prefixItems",
  "then",
]);

function preserveFieldRequiredMetadata(value: unknown, isSchema = false): void {
  if (Array.isArray(value)) {
    value.forEach((child) => preserveFieldRequiredMetadata(child, isSchema));
    return;
  }
  if (!value || typeof value !== "object") {
    return;
  }

  const required = Reflect.get(value, "required");
  if (isSchema && typeof required === "boolean") {
    Reflect.set(value, "x-field-required", required);
    Reflect.deleteProperty(value, "required");
  }

  for (const key of Object.keys(value)) {
    const child = Reflect.get(value, key);
    if ((isSchema && key === "properties") || (key === "schemas" && !isSchema)) {
      if (child && typeof child === "object" && !Array.isArray(child)) {
        for (const propertyName of Object.keys(child)) {
          preserveFieldRequiredMetadata(Reflect.get(child, propertyName), true);
        }
      }
      continue;
    }

    const childIsSchema = key === "schema" || (isSchema && schemaChildKeys.has(key));
    preserveFieldRequiredMetadata(child, childIsSchema);
  }
}
