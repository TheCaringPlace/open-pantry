import assert from "node:assert/strict";
import { describe, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { startAutoClockOutWorker } from "../src/auto-clockout.js";

describe("volunteer auto-clock-out worker", () => {
  it("checks for due entries every five minutes by default", async () => {
    vi.useFakeTimers();
    const processDueEntries = vi.fn(async () => {});
    const worker = startAutoClockOutWorker(processDueEntries, () => {});

    try {
      assert.equal(processDueEntries.mock.calls.length, 1);
      await vi.advanceTimersByTimeAsync(5 * 60_000 - 1);
      assert.equal(processDueEntries.mock.calls.length, 1);
      await vi.advanceTimersByTimeAsync(1);
      assert.equal(processDueEntries.mock.calls.length, 2);
    } finally {
      await worker.stop();
      vi.useRealTimers();
    }
  });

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
      values
        ('1999-12-31T22:00:00Z', '2000-01-01T00:04:00Z', 'volunteer'),
        ('1999-12-31T22:00:00Z', '2000-01-01T00:05:00Z', 'volunteer');
    `);

    let finishQuery!: () => void;
    const queryFinished = new Promise<void>((resolve) => {
      finishQuery = resolve;
    });
    const stop = startAutoClockOutWorker(
      async () => {
        try {
          await database.query(`
          UPDATE "timeEntries"
          SET "clockedOutAt" = "autoClockOutAt",
              "loggedTime" = (
                FLOOR(
                  GREATEST(0, EXTRACT(EPOCH FROM ("autoClockOutAt" - "clockedInAt")) / 60.0) / 15
                ) * 15
                + CASE
                    WHEN MOD(
                      GREATEST(0, EXTRACT(EPOCH FROM ("autoClockOutAt" - "clockedInAt")) / 60.0),
                      15
                    ) >= 5 THEN 15
                    ELSE 0
                  END
              ) / 60.0,
              "autoClockOutAt" = NULL,
              "updatedAt" = NOW(),
              "updatedBy" = NULL
          WHERE "clockedOutAt" IS NULL AND "autoClockOutAt" IS NOT NULL AND "autoClockOutAt" <= NOW()
        `);
        } finally {
          finishQuery();
        }
      },
      (error) => {
        throw error;
      },
    );
    try {
      await queryFinished;
      await new Promise<void>((resolve) => setImmediate(resolve));
      const result = await database.query<{
        clockedOutAt: string;
        autoClockOutAt: string | null;
        loggedTime: number;
        updatedBy: string | null;
      }>(
        `select "clockedOutAt", "autoClockOutAt", "loggedTime", "updatedBy" from "timeEntries" order by "clockedOutAt"`,
      );

      assert.equal(result.rows.length, 2);
      assert.ok(result.rows[0]?.clockedOutAt);
      assert.equal(result.rows[0]?.autoClockOutAt, null);
      assert.equal(result.rows[0]?.loggedTime, 2);
      assert.equal(result.rows[0]?.updatedBy, null);
      assert.equal(result.rows[1]?.loggedTime, 2.25);
      assert.equal(result.rows[1]?.updatedBy, null);
    } finally {
      await stop.stop();
      await database.close();
    }
  }, 15_000);

  it("reports failed processing to the error callback", async () => {
    let reportFailure!: (error: unknown) => void;
    const failed = new Promise<unknown>((resolve) => {
      reportFailure = resolve;
    });
    const worker = startAutoClockOutWorker(async () => {
      throw new Error("database unavailable");
    }, reportFailure);
    try {
      assert.match(String(await failed), /database unavailable/);
    } finally {
      await worker.stop();
    }
  });
});
