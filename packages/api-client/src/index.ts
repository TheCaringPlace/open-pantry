import createClient from "openapi-fetch";
import { problemDetailsSchema } from "@thecaringplace/open-pantry-contracts";
import type { paths as ApiPaths } from "@thecaringplace/open-pantry-contracts/generated/api";

export function createPantryApiClient() {
  return createClient<ApiPaths>({ baseUrl: "/" });
}

export function requestJson<T>(
  path: string,
  init: RequestInit & { parser: (data: unknown) => T },
): Promise<T>;
export function requestJson(path: string, init?: RequestInit): Promise<unknown>;
export async function requestJson<T>(
  path: string,
  init: RequestInit & { parser?: (data: unknown) => T } = {},
): Promise<unknown> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers,
  });
  const result: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const problem = problemDetailsSchema.safeParse(result);
    if (problem.success) {
      throw new Error(problem.data.detail ?? problem.data.title);
    }
    const message =
      typeof result === "object" && result !== null && "message" in result
        ? result.message
        : undefined;
    throw new Error(typeof message === "string" ? message : "The request could not be completed.");
  }
  return init.parser ? init.parser(result) : result;
}
