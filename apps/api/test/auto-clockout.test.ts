import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { startAutoClockOutWorker } from "../src/time-tracking/auto-clockout.js";

describe("volunteer auto-clock-out worker", () => {
  it('updates expired entries in the quoted "timeEntries" table', async () => {
    const database = new PGlite();
    await database.exec(`
      create table "timeEntries" (
        "clockedInAt" timestamptz not null,
        "clockedOutAt" timestamptz,
        "autoClockOutAt" timestamptz,
        "loggedTime" double precision not null default 0,
        "updatedAt" timestamptz,
        "updatedBy" text
      );
      insert into "timeEntries" ("clockedInAt", "autoClockOutAt", "updatedBy")
      values ('1999-12-31T22:00:00Z', '2000-01-01T00:00:00Z', 'volunteer');
    `);

    let finishQuery!: () => void;
    const queryFinished = new Promise<void>((resolve) => {
      finishQuery = resolve;
    });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const pool = {
      query: async (query: string) => {
        try {
          return await database.query(query);
        } finally {
          finishQuery();
        }
      },
    } as unknown as Pool;

    const stop = startAutoClockOutWorker(pool, (error) => {
      throw error;
    });
    try {
      await queryFinished;
      const result = await database.query<{
        clockedOutAt: string;
        autoClockOutAt: string | null;
        loggedTime: number;
        updatedBy: string | null;
      }>(`select "clockedOutAt", "autoClockOutAt", "loggedTime", "updatedBy" from "timeEntries"`);

      assert.equal(result.rows.length, 1);
      assert.ok(result.rows[0]?.clockedOutAt);
      assert.equal(result.rows[0]?.autoClockOutAt, null);
      assert.equal(result.rows[0]?.loggedTime, 2);
      assert.equal(result.rows[0]?.updatedBy, null);
    } finally {
      stop();
      await database.close();
    }
  });
});
