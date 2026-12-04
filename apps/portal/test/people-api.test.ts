import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@thecaringplace/open-pantry-api-client", () => ({
  pantryApiClient: { GET: get },
  unwrapApiResponse: (result: { data: unknown }) => result.data,
}));

import { listPeopleByRolePage, listPeoplePage } from "../src/people/api.js";

describe("people API list query", () => {
  beforeEach(() => {
    get.mockResolvedValue({ data: { items: [] } });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("sends the selected role to the people endpoint", async () => {
    await listPeoplePage({ cursor: null, search: null, role: "volunteer" });

    expect(get).toHaveBeenCalledWith("/api/people", {
      params: { query: { role: "volunteer" } },
    });
  });

  it("sends the client role for people lists", async () => {
    await listPeopleByRolePage({ cursor: null, search: null }, "client");

    expect(get).toHaveBeenCalledWith("/api/people", {
      params: { query: { role: "client" } },
    });
  });
});
