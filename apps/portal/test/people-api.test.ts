import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@thecaringplace/open-pantry-api-client", () => ({
  pantryApiClient: { GET: get },
  unwrapApiResponse: (result: { data: unknown }) => result.data,
}));

describe("people API list query", () => {
  beforeEach(() => {
    vi.resetModules();
    get.mockResolvedValue({ data: { items: [] } });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("sends the selected role to the people endpoint", async () => {
    const { listPeoplePage } = await import("../src/people/api.js");
    await listPeoplePage({ cursor: null, search: null, role: "volunteer" });

    expect(get).toHaveBeenCalledWith("/api/people", {
      params: { query: { role: "volunteer" } },
    });
  });

  it("sends the client role for people lists", async () => {
    const { listPeopleByRolePage } = await import("../src/people/api.js");
    await listPeopleByRolePage({ cursor: null, search: null }, "client");

    expect(get).toHaveBeenCalledWith("/api/people", {
      params: { query: { role: "client" } },
    });
  });
});
