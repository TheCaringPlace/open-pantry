import { describe, expect, it } from "vitest";
import { userCreateSchema, userSchema } from "../src/users.js";

describe("user color mode", () => {
  it("defaults new profiles to following the system preference", () => {
    expect(
      userCreateSchema.parse({
        name: "Pat Example",
        email: "pat@example.test",
        status: "active",
        role: "admin",
        customFields: {},
      }).colorMode,
    ).toBe("system");
  });

  it.each(["system", "light", "dark"] as const)("accepts %s mode", (colorMode) => {
    expect(userSchema.shape.colorMode.parse(colorMode)).toBe(colorMode);
  });

  it("rejects unsupported color modes", () => {
    expect(userSchema.shape.colorMode.safeParse("sepia").success).toBe(false);
  });
});
