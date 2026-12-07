import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("@thecaringplace/open-pantry-api-client", () => ({
  pantryApiClient: { GET: get, POST: post },
  unwrapApiResponse: (result: { data: unknown }) => result.data,
}));

import { createNote, listNotes } from "../src/notes/api.js";

const noteRoutes = [
  { entityType: "person", path: "/api/people/{entityId}/notes" },
  { entityType: "visit", path: "/api/visits/{entityId}/notes" },
  { entityType: "campaign", path: "/api/campaigns/{entityId}/notes" },
  { entityType: "donation", path: "/api/donations/{entityId}/notes" },
] as const;

describe("notes API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    get.mockResolvedValue({ data: [] });
    post.mockResolvedValue({ data: { id: "note-1" } });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  for (const { entityType, path } of noteRoutes) {
    it(`lists ${entityType} notes from its entity route`, async () => {
      await listNotes(entityType, "entity-1");

      expect(get).toHaveBeenCalledWith(path, {
        params: { path: { entityId: "entity-1" } },
      });
    });

    it(`creates ${entityType} notes on its entity route`, async () => {
      await createNote(entityType, "entity-1", "A note");

      expect(post).toHaveBeenCalledWith(path, {
        params: { path: { entityId: "entity-1" } },
        body: { note: "A note" },
      });
    });
  }
});
