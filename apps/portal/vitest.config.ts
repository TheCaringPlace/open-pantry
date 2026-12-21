import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.js";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      setupFiles: ["./test/setup.tsx"],
      environmentOptions: {
        jsdom: { url: "http://localhost:5173/" },
      },
      include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
      env: {
        BETTER_AUTH_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        TIME_TRACKER_TOKEN_SECRET:
          "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      },
      coverage: { thresholds: { lines: 72 } },
    },
  }),
);
