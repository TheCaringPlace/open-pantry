import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: { thresholds: { lines: 74 } },
    env: {
      BETTER_AUTH_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      TIME_TRACKER_TOKEN_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    },
  },
});
