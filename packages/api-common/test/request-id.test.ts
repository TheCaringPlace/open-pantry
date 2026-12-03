import { describe, expect, it } from "vitest";
import { resolveRequestId } from "@thecaringplace/open-pantry-api-common/http/request-id.js";

describe("resolveRequestId", () => {
  it("preserves a valid UUID request ID", () => {
    const requestId = "84f6d5aa-1c1d-4c15-b816-645c9ed28fc4";

    expect(resolveRequestId(requestId)).toBe(requestId);
  });

  it("generates a UUID for missing or invalid request IDs", () => {
    for (const requestId of [
      undefined,
      null,
      "not-a-uuid",
      ["84f6d5aa-1c1d-4c15-b816-645c9ed28fc4"],
    ]) {
      expect(resolveRequestId(requestId)).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
    }
  });
});
