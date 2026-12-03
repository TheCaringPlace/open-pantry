import { mkdtemp, rm } from "node:fs/promises";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import { buildPortalServerForTests } from "@thecaringplace/open-pantry-portal-api/portal-server.js";
import { getOpenApiDocument } from "@thecaringplace/open-pantry-api-common/server/common.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
const output = resolve(currentDir, "../../../packages/contracts/openapi/openapi.json");
const directory = await mkdtemp(join(tmpdir(), "pantry-openapi-"));
const settings = new SettingsStore(directory);
await settings.initialize();
const persistence = {
  // OpenAPI generation registers routes but never reaches database-backed handlers.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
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
const app = buildPortalServerForTests(persistence, auth, settings);
try {
  await app.ready();
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(getOpenApiDocument(app), null, 2)}\n`);
  console.log(`OpenAPI written to ${output}`);
} finally {
  await app.close();
  settings.close();
  await rm(directory, { recursive: true, force: true });
}
