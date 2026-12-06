import type { FastifyRequest } from "fastify";
import type { AuthenticatedContext } from "./routes.js";

export function requirePantryAuthContext(request: FastifyRequest): AuthenticatedContext {
  // Every caller is a route handler with an authentication prehandler.
  // oxlint-disable-next-line typescript/no-non-null-assertion -- the prehandler guarantees this context
  return request.pantryAuthContext!;
}
