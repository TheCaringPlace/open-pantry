import { afterEach, describe, expect, it, vi } from "vitest";
import { createPantryApiClient, unwrapApiResponse } from "../src/index.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createPantryApiClient", () => {
  it("adds a request ID to OpenAPI client requests", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ authenticated: false }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await createPantryApiClient("http://localhost").GET("/api/me");

    expect(fetchMock).toHaveBeenCalledOnce();
    const firstCall = fetchMock.mock.calls.at(0);
    if (!firstCall) {
      throw new Error("Expected fetch to be called.");
    }
    const [input, init] = firstCall;
    const request = new Request(input, init);
    expect(request.headers.get("x-request-id")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it("serializes advanced filters as JSON while preserving other query parameters", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const filters = [{ field: "name", operator: "contains" as const, value: "pantry" }];

    await createPantryApiClient("http://localhost").GET("/api/facilities", {
      params: { query: { filters, search: "north pantry" } },
    });

    const firstCall = fetchMock.mock.calls.at(0);
    if (!firstCall) {
      throw new Error("Expected fetch to be called.");
    }
    const request = new Request(firstCall[0], firstCall[1]);
    const url = new URL(request.url);
    expect(url.searchParams.get("filters")).toBe(JSON.stringify(filters));
    expect(url.searchParams.get("search")).toBe("north pantry");
  });

  it("waits for the advertised reset before sending another request", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ authenticated: false }), {
          status: 200,
          headers: {
            "content-type": "application/json",
            "x-ratelimit-remaining": "0",
            "x-ratelimit-reset": "0.05",
          },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = createPantryApiClient("http://rate-limit-wait.test");

    await client.GET("/api/me");
    const startedAt = Date.now();
    await client.GET("/api/me");

    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(30);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("waits for Retry-After and retries a rate-limited GET once", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ title: "Too many requests", status: 429 }), {
          status: 429,
          headers: {
            "content-type": "application/problem+json",
            "retry-after": "0.01",
          },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authenticated: false }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createPantryApiClient("http://rate-limit-retry.test").GET("/api/me");

    expect(result.data).toEqual({ authenticated: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("replaces a fetch network error with an actionable message", async () => {
    const fetchError = new TypeError("Failed to fetch");
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(fetchError));

    await expect(
      createPantryApiClient("http://network-error.test").GET("/api/me"),
    ).rejects.toMatchObject({
      message: "Couldn't connect to Open Pantry. Check your connection and try again.",
      cause: fetchError,
    });
  });

  it("preserves abort errors from fetch", async () => {
    const abortError = new DOMException("The request was aborted.", "AbortError");
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(abortError));

    await expect(createPantryApiClient("http://aborted-request.test").GET("/api/me")).rejects.toBe(
      abortError,
    );
  });
});

describe("unwrapApiResponse", () => {
  it("returns successful response data unchanged", () => {
    const data = { value: 42 };

    expect(unwrapApiResponse({ data })).toBe(data);
  });

  it("throws the Problem Details message for failed responses", () => {
    expect(() =>
      unwrapApiResponse({
        error: { title: "Invalid request", status: 400, detail: "Name is required" },
      }),
    ).toThrow("Name is required");
  });
});
