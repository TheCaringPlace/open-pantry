import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.js";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      setupFiles: ["./test/setup.tsx"],
      include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
      coverage: { thresholds: { lines: 89 } },
    },
  }),
);
