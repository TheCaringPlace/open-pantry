import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.js";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
      coverage: { thresholds: { lines: 86 } },
    },
  }),
);
