import { getMigrations } from "better-auth/db/migration";
import { createPersistence } from "@thecaringplace/open-pantry-persistence";
import { createPantryAuth } from "@thecaringplace/open-pantry-auth";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";

if (config.isProduction) {
  throw new Error("The development database rebuild command cannot run in production.");
}
if (!config.databaseUrl) {
  throw new Error("Set DEV_DATABASE_URL or DATABASE_URL before rebuilding the database.");
}

const target = new URL(config.databaseUrl);
if (
  !["localhost", "127.0.0.1", "::1"].includes(target.hostname) ||
  target.port !== "5433" ||
  target.pathname !== "/pantry"
) {
  throw new Error(
    "Refusing to initialize a database outside local pantry development at port 5433.",
  );
}

const persistence = createPersistence(config.databaseUrl);
try {
  const auth = createPantryAuth(persistence.betterAuthPool);
  await persistence.ensureSchema();
  const migrations = await getMigrations(auth.options);
  await migrations.runMigrations();
  console.log("Local development database schema rebuilt.");
} finally {
  await persistence.close();
}
