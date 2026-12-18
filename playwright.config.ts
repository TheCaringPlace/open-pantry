import { defineConfig, devices } from "@playwright/test";

// Give each worktree its own ports so dev servers from another worktree can't
// be reused accidentally (and make the tests exercise stale application code).
const worktreeHash = Array.from(process.cwd()).reduce(
  (hash, character) => (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0,
  0,
);
const testPortBase = 20_000 + (worktreeHash % 20_000) * 2;
process.env.PORTAL_TEST_PORT ??= String(testPortBase);
process.env.TIME_TRACKER_TEST_PORT ??= String(testPortBase + 1);
const portalPort = process.env.PORTAL_TEST_PORT;
const timeTrackerPort = process.env.TIME_TRACKER_TEST_PORT;

export default defineConfig({
  testDir: "./tests/playwright",
  fullyParallel: true,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${portalPort}`,
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: `pnpm --filter @thecaringplace/open-pantry-portal dev --port ${portalPort} --bypass-lock`,
      url: `http://127.0.0.1:${portalPort}/portal/`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm --filter @thecaringplace/open-pantry-time-tracker dev --port ${timeTrackerPort} --bypass-lock`,
      url: `http://127.0.0.1:${timeTrackerPort}/time-tracker/`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
