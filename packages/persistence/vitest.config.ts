import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Ratchet the current baseline until the repository tests are expanded.
    coverage: { thresholds: { lines: 8 } },
  },
});
