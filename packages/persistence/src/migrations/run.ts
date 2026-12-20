import type { Kysely } from "kysely";
import { Migrator } from "kysely/migration";
import { up as baseline } from "./baseline.js";
import { up as visitAdministrations } from "./visit-administrations.js";
import { up as facilityProducts } from "./facility-products.js";
import { up as applicationSettings } from "./application-settings.js";

export async function migrateDatabase<Database>(db: Kysely<Database>): Promise<void> {
  const migrator = new Migrator({
    db,
    provider: {
      getMigrations: async () => ({
        "001_baseline": { up: baseline },
        "002_visit_administrations": { up: visitAdministrations },
        "003_facility_products": { up: facilityProducts },
        "004_application_settings": { up: applicationSettings },
      }),
    },
  });
  const { error, results } = await migrator.migrateToLatest();
  if (error !== undefined) {
    const failed = results?.find(({ status }) => status === "Error");
    const message = failed
      ? `Database migration ${failed.migrationName} failed`
      : "Database migration failed";
    throw new Error(error instanceof Error ? `${message}: ${error.message}` : message, {
      cause: error,
    });
  }
}
