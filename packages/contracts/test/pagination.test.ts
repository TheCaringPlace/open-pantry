import { describe, expect, it } from "vitest";
import { paginationQuerySchema } from "../src/api.js";

describe("paginationQuerySchema page size", () => {
  it("accepts and coerces page sizes up to 100", () => {
    expect(paginationQuerySchema.parse({ pageSize: "100" }).pageSize).toBe(100);
  });

  it.each(["0", "101", "invalid", "1.5"])("rejects pageSize=%s", (pageSize) => {
    expect(paginationQuerySchema.safeParse({ pageSize }).success).toBe(false);
  });
});
