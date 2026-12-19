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
    checkConnection: async () => undefined,
    migrate: async () => undefined,
    close: async () => undefined,
    facilityRepository: { listActive: async () => [] },
  } as unknown as Persistence;
  const app = buildTrackerServerForTests(persistence);

  afterEach(async () => app.close());

  it("registers Tracker endpoints under /api and excludes Portal and kiosk workflows", async () => {
    await app.ready();
    const paths = Object.keys(app.swagger().paths ?? {});
    assert.deepEqual(
      paths.filter((path) => path.startsWith("/api/")),
      [
        "/api/health/live",
        "/api/health/ready",
        "/api/branding",
        "/api/facilities",
        "/api/setup",
        "/api/volunteers/lookup",
        "/api/volunteers/badge-lookup",
        "/api/volunteers",
        "/api/clock-in",
        "/api/clock-out",
      ],
    );
    assert.equal(
      paths.some((path) => path.startsWith("/api/people")),
      false,
    );
    assert.equal(
      paths.some((path) => path.startsWith("/api/auth")),
      false,
    );
    assert.equal((await app.inject("/api/people")).statusCode, 404);
    assert.equal((await app.inject("/api/tracker/people")).statusCode, 404);
    assert.equal((await app.inject("/api/client-kiosk/setup")).statusCode, 404);
    assert.deepEqual((await app.inject("/api/facilities")).json(), { facilities: [] });
  });

  it("serves cached branding and refreshes it when the shared settings file changes", async () => {
    const directory = await mkdtemp(join(tmpdir(), "pantry-tracker-settings-"));
    const tracker = buildTrackerServerForTests(persistence, directory);
    try {
      const missingResponse = await tracker.inject("/api/branding");
      assert.equal(missingResponse.statusCode, 200);
      assert.deepEqual(missingResponse.json(), defaultBranding);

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
