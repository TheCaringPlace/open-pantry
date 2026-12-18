import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Integration tests initialize PGlite and run migrations under coverage on CI.
    testTimeout: 20_000,
    // Ratchet the current baseline until the repository tests are expanded.
    coverage: { thresholds: { lines: 9 } },
  },
});
