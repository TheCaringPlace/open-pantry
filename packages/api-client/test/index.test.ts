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
    const firstCall = fetchMock.mock.calls[0];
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

    const firstCall = fetchMock.mock.calls[0];
    if (!firstCall) {
      throw new Error("Expected fetch to be called.");
    }
    const request = new Request(firstCall[0], firstCall[1]);
    const url = new URL(request.url);
    expect(url.searchParams.get("filters")).toBe(JSON.stringify(filters));
    expect(url.searchParams.get("search")).toBe("north pantry");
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
