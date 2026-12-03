import { defineConfig, devices } from "@playwright/test";
import { config } from "./apps/api/src/config.js";

const reuseExistingServer = !config.ci;

export default defineConfig({
  testDir: "./tests/playwright",
  fullyParallel: true,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:5173",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "pnpm --filter @thecaringplace/open-pantry-portal dev",
      url: "http://127.0.0.1:5173/portal/",
      reuseExistingServer,
      timeout: 120_000,
    },
    {
      command: "pnpm --filter @thecaringplace/open-pantry-time-tracker dev",
      url: "http://127.0.0.1:5175/time-tracker/",
      reuseExistingServer,
      timeout: 120_000,
    },
  ],
});
