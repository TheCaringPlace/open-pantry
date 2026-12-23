import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: { thresholds: { lines: 78 } },
    env: {
      TIME_TRACKER_TOKEN_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    },
  },
});
