import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import { buildPortalServerForTests } from "@thecaringplace/open-pantry-portal-api/portal-server.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { buildTrackerServerForTests } from "@thecaringplace/open-pantry-tracker-api/tracker-server.js";
import { getOpenApiDocument } from "@thecaringplace/open-pantry-api-common/server/common.js";

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const portalOutput = resolve(currentDirectory, "../packages/contracts/openapi/openapi.json");
const trackerOutput = resolve(currentDirectory, "../apps/time-tracker/openapi/openapi.json");
async function exportOpenApi(): Promise<void> {
  const settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-openapi-"));
  const settings = new SettingsStore(settingsDirectory);
  const closeApps: Array<() => Promise<void>> = [];

  try {
    await settings.initialize();
    const persistence = {
      // OpenAPI generation registers routes but never reaches database-backed handlers.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unsafe-class-instance-assignment
      db: {} as Persistence["db"],
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      pool: { query: async () => ({ rows: [] }) } as unknown as Persistence["pool"],
      checkConnection: async () => undefined,
      ensureSchema: async () => undefined,
      close: async () => undefined,
    } satisfies Persistence;
    const fakeAuth = {
      api: { getSession: async () => null },
      handler: async () => new Response(null, { status: 404 }),
      options: {},
    };
    // The API is not invoked during OpenAPI generation; only route registration needs these stubs.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const portalApp = buildPortalServerForTests(persistence, auth, settings);
    closeApps.push(() => portalApp.close());
    const trackerApp = buildTrackerServerForTests(persistence, settingsDirectory);
    closeApps.push(() => trackerApp.close());

    await Promise.all([portalApp.ready(), trackerApp.ready()]);
    const portalDocument = getOpenApiDocument(portalApp);
    const trackerDocument = getOpenApiDocument(trackerApp);
    await Promise.all([
      mkdir(dirname(portalOutput), { recursive: true }),
      mkdir(dirname(trackerOutput), { recursive: true }),
    ]);
    await Promise.all([
      writeFile(portalOutput, `${JSON.stringify(portalDocument, null, 2)}\n`),
      writeFile(trackerOutput, `${JSON.stringify(trackerDocument, null, 2)}\n`),
    ]);
    console.log(`Portal OpenAPI written to ${portalOutput}`);
    console.log(`Tracker OpenAPI written to ${trackerOutput}`);
  } finally {
    await Promise.all(closeApps.map((close) => close()));
    settings.close();
    await rm(settingsDirectory, { recursive: true, force: true });
  }
}

void exportOpenApi().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
