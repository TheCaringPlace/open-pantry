import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "vitest";
import { defaultBranding } from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { buildTrackerServerForTests } from "@thecaringplace/open-pantry-tracker-api/tracker-server.js";

describe("Time Tracker API composition", () => {
  // The test only reaches handlers that do not access the database.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const persistence = {
    db: {},
    pool: { query: async () => ({ rows: [] }) },
    checkConnection: async () => undefined,
    ensureSchema: async () => undefined,
    close: async () => undefined,
  } as unknown as Persistence;
  const app = buildTrackerServerForTests(persistence);

  afterEach(async () => app.close());

  it("registers the kiosk operations and excludes Portal workflows", async () => {
    await app.ready();
    const paths = Object.keys(app.swagger().paths ?? {});
    assert.deepEqual(
      paths.filter((path) => path.startsWith("/api/time-tracking/")),
      [
        "/api/time-tracking/facilities",
        "/api/time-tracking/setup",
        "/api/time-tracking/person-lookup",
        "/api/time-tracking/badge-lookup",
        "/api/time-tracking/clock-in",
        "/api/time-tracking/clock-out",
      ],
    );
    assert.equal(
      paths.some((path) => path.startsWith("/api/people")),
      false,
    );
    assert.equal(
      paths.some((path) => path.startsWith("/api/facilities")),
      false,
    );
    assert.equal(
      paths.some((path) => path.startsWith("/api/auth")),
      false,
    );
    assert.equal((await app.inject("/api/people")).statusCode, 404);
    assert.equal((await app.inject("/api/role-access")).statusCode, 404);
  });

  it("serves cached branding and refreshes it when the shared settings file changes", async () => {
    const directory = await mkdtemp(join(tmpdir(), "pantry-tracker-settings-"));
    const tracker = buildTrackerServerForTests(persistence, directory);
    try {
      const saved = { ...defaultBranding, pantryName: "First Pantry Name" };
      await writeFile(join(directory, "branding.json"), JSON.stringify(saved));
      const initialResponse = await tracker.inject("/api/branding");
      assert.equal(initialResponse.statusCode, 200);
      assert.deepEqual(initialResponse.json(), saved);

      const updated = { ...defaultBranding, pantryName: "Updated Pantry Name" };
      await writeFile(join(directory, "branding.json"), JSON.stringify(updated));
      const updatedResponse = await tracker.inject("/api/branding");
      assert.equal(updatedResponse.statusCode, 200);
      assert.deepEqual(updatedResponse.json(), updated);
    } finally {
      await tracker.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
});
