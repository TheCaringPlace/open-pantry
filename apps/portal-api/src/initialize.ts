import { getMigrations } from "better-auth/db/migration";
import { createPersistence } from "@thecaringplace/open-pantry-persistence";
import { createPantryAuth } from "./auth/auth.js";
import { ensureBootstrapAdministrator } from "./auth/bootstrap-admin.js";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import { SettingsStore } from "./settings/settings-store.js";

export async function initializeApplication(): Promise<void> {
  if (!config.databaseUrl) {
    throw new Error("DATABASE_URL is required for application initialization.");
  }
  const persistence = createPersistence(config.databaseUrl);
  const auth = createPantryAuth(persistence.betterAuthPool);
  const settings = new SettingsStore(config.settingsDirectory);
  try {
    await persistence.ensureSchema();
    const migrations = await getMigrations(auth.options);
    await migrations.runMigrations();
    await settings.initialize();
    await ensureBootstrapAdministrator(auth, persistence);
  } finally {
    settings.close();
    await persistence.close();
  }
}

try {
  await initializeApplication();
  process.stdout.write(`${JSON.stringify({ level: "info", event: "initialization_complete" })}\n`);
} catch (error) {
  process.stderr.write(
    `${JSON.stringify({ level: "error", event: "initialization_failed", error: String(error) })}\n`,
  );
  process.exitCode = 1;
}
