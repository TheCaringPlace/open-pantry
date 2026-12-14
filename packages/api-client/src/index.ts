import createClient, { createQuerySerializer } from "openapi-typesafe-fetch";
import { problemDetailsSchema } from "@thecaringplace/open-pantry-contracts";
import type { paths as ApiPaths } from "@thecaringplace/open-pantry-contracts/generated/api";

const defaultQuerySerializer = createQuerySerializer<Record<string, unknown>>();
const rateLimitWaitUntil = new Map<string, number>();
const connectionErrorMessage =
  "Couldn't connect to Open Pantry. Check your connection and try again.";

function originFor(input: RequestInfo | URL): string {
  const fallbackOrigin =
    typeof window === "undefined" ? "http://localhost" : window.location.origin;
  const url = input instanceof Request ? input.url : input.toString();
  return new URL(url, fallbackOrigin).origin;
}

function delayFromHeader(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

async function waitForRateLimit(origin: string, signal?: AbortSignal): Promise<void> {
  for (;;) {
    const wait = (rateLimitWaitUntil.get(origin) ?? 0) - Date.now();
    if (wait <= 0) {
      return;
    }
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException("The request was aborted.", "AbortError");
    }
    await new Promise<void>((resolve, reject) => {
      const timeout = globalThis.setTimeout(() => {
        signal?.removeEventListener("abort", abort);
        resolve();
      }, Math.ceil(wait));
      const abort = () => {
        globalThis.clearTimeout(timeout);
        reject(signal?.reason ?? new DOMException("The request was aborted.", "AbortError"));
      };
      signal?.addEventListener("abort", abort, { once: true });
    });
  }
}

async function fetchResponse(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    return await globalThis.fetch(input, init);
  } catch (reason) {
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    if (reason instanceof TypeError && !signal?.aborted) {
      throw new Error(connectionErrorMessage, { cause: reason });
    }
    throw reason;
  }
}

function recordRateLimit(response: Response, origin: string): void {
  const retryAfter = delayFromHeader(response.headers.get("retry-after"));
  const reset = delayFromHeader(response.headers.get("x-ratelimit-reset"));
  const remainingHeader = response.headers.get("x-ratelimit-remaining");
  const remaining = remainingHeader === null ? undefined : Number(remainingHeader);
  let delay: number | undefined;
  if (response.status === 429) {
    delay = retryAfter ?? reset ?? 1000;
  } else if (remaining === 0) {
    delay = reset;
  }
  if (delay !== undefined && delay > 0) {
    rateLimitWaitUntil.set(
      origin,
      Math.max(rateLimitWaitUntil.get(origin) ?? 0, Date.now() + delay),
    );
  }
}

async function rateLimitedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const origin = originFor(input);
  const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  await waitForRateLimit(origin, signal);

  let response = await fetchResponse(input, init);
  recordRateLimit(response, origin);
  if (response.status === 429 && method === "GET") {
    await waitForRateLimit(origin, signal);
    response = await fetchResponse(input, init);
    recordRateLimit(response, origin);
  }
  return response;
}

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
    fetch: rateLimitedFetch,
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

export class ApiResponseError extends Error {
  constructor(
    readonly problem: ReturnType<typeof problemDetailsSchema.parse> | undefined,
    readonly requestId: string | null,
    fallback = "The request could not be completed.",
  ) {
    super(problem?.detail ?? problem?.title ?? fallback);
    this.name = "ApiResponseError";
  }
}

function responseError(body: unknown, response?: Response, fallback?: string) {
  const problem = problemDetailsSchema.safeParse(body);
  return new ApiResponseError(
    problem.success ? problem.data : undefined,
    response?.headers.get("x-request-id") ?? null,
    fallback,
  );
}

export async function fetchApiResponse(
  path: string,
  init?: RequestInit,
  fallback?: string,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set("x-request-id", globalThis.crypto.randomUUID());
  const response = await fetchResponse(path, { credentials: "same-origin", ...init, headers });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    // Better Auth uses a message instead of a Problem Details response.
    const message =
      body && typeof body === "object" && "message" in body && typeof body.message === "string"
        ? body.message
        : undefined;
    throw responseError(
      body,
      response,
      message ?? fallback ?? `Request failed (${response.status}).`,
    );
  }
  return response;
}

export function unwrapApiResponse<T>(
  result: ({ data: T; error?: never } | { data?: never; error: unknown }) & { response?: Response },
): T {
  if ("error" in result) {
    throw responseError(result.error, result.response);
  }
  return result.data;
}
