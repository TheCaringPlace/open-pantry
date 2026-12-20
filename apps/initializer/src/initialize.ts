import { getMigrations } from "better-auth/db/migration";
import { userSchema } from "@thecaringplace/open-pantry-contracts";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import { createPantryAuth } from "@thecaringplace/open-pantry-auth";
import { createPersistence } from "@thecaringplace/open-pantry-persistence";

export async function initializeApplication(): Promise<void> {
  if (!config.databaseUrl) {
    throw new Error("DATABASE_URL is required for application initialization.");
  }
  const persistence = createPersistence(config.databaseUrl);
  const auth = createPantryAuth(persistence.betterAuthPool);
  try {
    await persistence.migrate();
    const settingsDirectory =
      config.legacySettingsDirectory ?? config.defaultLegacySettingsDirectory;
    if (settingsDirectory) {
      const imported = await persistence.settingsRepository.importLegacyFiles(settingsDirectory, {
        allowMissingDirectory: !config.legacySettingsDirectory,
      });
      if (imported !== null) {
        process.stdout.write(
          `${JSON.stringify({ level: "info", event: "legacy_settings_imported", settings: imported })}\n`,
        );
      }
    }
    const migrations = await getMigrations(auth.options);
    await migrations.runMigrations();
    await ensureBootstrapAdministrator(auth, persistence);
  } finally {
    await persistence.close();
  }
}

async function ensureBootstrapAdministrator(
  auth: ReturnType<typeof createPantryAuth>,
  persistence: ReturnType<typeof createPersistence>,
): Promise<void> {
  if (await persistence.userRepository.hasAny()) {
    return;
  }

  if (!config.bootstrapAdminEmail || !config.bootstrapAdminPassword) {
    throw new Error(
      "Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD to initialize Pantry auth.",
    );
  }

  const { user } = await auth.api.createUser({
    body: {
      email: config.bootstrapAdminEmail,
      password: config.bootstrapAdminPassword,
      name: "Pantry administrator",
      role: "admin",
    },
  });
  const now = new Date().toISOString();
  const profile = userSchema.parse({
    id: user.id,
    name: "Pantry administrator",
    email: config.bootstrapAdminEmail,
    emailVerified: true,
    role: "admin",
    status: "active",
    createdBy: null,
    createdAt: now,
    updatedBy: null,
    updatedAt: now,
  });
  await persistence.userRepository.update(user.id, profile);
  process.stdout.write("Bootstrap administrator created; sign in to complete initial setup.\n");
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
