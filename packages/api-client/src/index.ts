import createClient, { createQuerySerializer } from "openapi-fetch";
import { problemDetailsSchema } from "@thecaringplace/open-pantry-contracts";
import type { paths as ApiPaths } from "@thecaringplace/open-pantry-contracts/generated/api";

const defaultQuerySerializer = createQuerySerializer<Record<string, unknown>>();

function serializeApiQuery(query: Record<string, unknown>): string {
  const filters = query.filters;
  if (!Array.isArray(filters)) {
    return defaultQuerySerializer(query);
  }

  return defaultQuerySerializer({ ...query, filters: JSON.stringify(filters) });
}

export function createApiClient<TPaths extends object>(
  baseUrl = typeof window === "undefined" ? "/" : window.location.origin,
) {
  const client = createClient<TPaths>({
    baseUrl,
    fetch: (...args) => globalThis.fetch(...args),
    querySerializer: serializeApiQuery,
  });
  client.use({
    onRequest({ request }) {
      const headers = new Headers(request.headers);
      headers.set("x-request-id", globalThis.crypto.randomUUID());
      return new Request(request, { headers });
    },
  });
  return client;
}

export const createPantryApiClient = (baseUrl?: string) => createApiClient<ApiPaths>(baseUrl);
export const pantryApiClient = createPantryApiClient();

export function unwrapApiResponse<T>(
  result: { data: T; error?: never } | { data?: never; error: unknown },
): T {
  if ("error" in result) {
    const problem = problemDetailsSchema.safeParse(result.error);
    const message = problem.success ? (problem.data.detail ?? problem.data.title) : undefined;
    throw new Error(message ?? "The request could not be completed.");
  }
  return result.data;
}
