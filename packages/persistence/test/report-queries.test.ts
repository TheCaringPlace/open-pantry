import { describe, expect, it, vi } from "vitest";
import { executeReportQueries } from "../src/report-queries.js";

describe("executeReportQueries", () => {
  it("runs report queries in a read-only transaction and excludes non-object rows", async () => {
    const client = {
      query: vi.fn(async (query: string) =>
        query === "select report"
          ? { rows: [{ value: 1 }, null, ["invalid"], "invalid"] }
          : { rows: [] },
      ),
      release: vi.fn(),
    };
    const pool = { connect: vi.fn().mockResolvedValue(client) };

    const result = await executeReportQueries(pool, [{ id: "summary", sql: "select report" }], {
      from: "2026-01-01",
      to: "2026-01-31",
    });

    expect(result).toEqual({ summary: [{ value: 1 }] });
    expect(client.query).toHaveBeenNthCalledWith(
      1,
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
    );
    expect(client.query).toHaveBeenNthCalledWith(2, "SET LOCAL statement_timeout = '10s'");
    expect(client.query).toHaveBeenNthCalledWith(3, "select report", [
      "2026-01-01",
      "2026-01-31",
      null,
    ]);
    expect(client.query).toHaveBeenNthCalledWith(4, "COMMIT");
    expect(client.release).toHaveBeenCalledOnce();
  });
});
