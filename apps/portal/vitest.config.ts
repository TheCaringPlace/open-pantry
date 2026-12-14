import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.js";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      isolate: false,
      setupFiles: ["./test/setup.tsx"],
      environmentOptions: {
        jsdom: { url: "http://localhost:5173/portal/" },
      },
      include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
      coverage: { thresholds: { lines: 69 } },
    },
  }),
);
