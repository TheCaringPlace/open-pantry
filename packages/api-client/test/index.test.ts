import { afterEach, describe, expect, it, vi } from "vitest";
import { requestJson } from "../src/index.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("requestJson", () => {
  it("sends same-origin requests and parses successful JSON responses", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ value: 42 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const parser = vi.fn((data: unknown) => {
      if (
        typeof data !== "object" ||
        data === null ||
        !("value" in data) ||
        typeof data.value !== "number"
      ) {
        throw new Error("Expected a numeric value.");
      }
      return { value: data.value * 2 };
    });

    await expect(
      requestJson("/api/example", {
        method: "POST",
        body: JSON.stringify({ name: "example" }),
        headers: { "x-request-id": "request-1" },
        parser,
      }),
    ).resolves.toEqual({ value: 84 });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe("/api/example");
    expect(init?.credentials).toBe("same-origin");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ name: "example" }));
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
    expect(new Headers(init?.headers).get("x-request-id")).toBe("request-1");
    expect(parser).toHaveBeenCalledWith({ value: 42 });
  });

  it("preserves an explicitly supplied content type", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await requestJson("/api/example", {
      method: "POST",
      body: "payload",
      headers: { "content-type": "text/plain" },
    });

    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init?.headers).get("content-type")).toBe("text/plain");
  });

  it("uses Problem Details text for failed responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ title: "Invalid request", status: 400, detail: "Name is required" }),
            {
              status: 400,
            },
          ),
      ),
    );

    await expect(requestJson("/api/example")).rejects.toThrow("Name is required");
  });

  it("falls back to a response message or a generic error for unstructured failures", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Service unavailable" }), { status: 503 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ reason: "unknown" }), { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestJson("/api/example")).rejects.toThrow("Service unavailable");
    await expect(requestJson("/api/example")).rejects.toThrow(
      "The request could not be completed.",
    );
  });

  it("passes an empty object to the parser when a response has no JSON body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not json", { status: 200 })),
    );
    const parser = vi.fn((data: unknown) => data);

    await expect(requestJson("/api/example", { parser })).resolves.toEqual({});
    expect(parser).toHaveBeenCalledWith({});
  });
});
