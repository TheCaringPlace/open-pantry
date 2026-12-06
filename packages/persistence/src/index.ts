import {
  facilitySchema,
  donationSchema,
  campaignSchema,
  householdMemberSchema,
  personSchema,
  visitSchema,
  serviceCategorySchema,
  serviceDefinitionSchema,
  timeEntrySchema,
  userSchema,
} from "@thecaringplace/open-pantry-contracts";
import { Kysely, PostgresDialect, sql, type ColumnType, type RawBuilder } from "kysely";
import { Pool, types } from "pg";
import type { z } from "zod";
import { applicationSchemaSql } from "./application-schema.js";

export { applicationSchemaSql } from "./application-schema.js";

type DatabaseRow<T extends object> = {
  [K in keyof T]: ColumnType<T[K], T[K] | undefined, T[K]>;
};

export type PersistenceDatabase = {
  campaigns: DatabaseRow<z.output<typeof campaignSchema>>;
  donations: DatabaseRow<z.output<typeof donationSchema>>;
  facilities: DatabaseRow<z.output<typeof facilitySchema>>;
  financialSummaries: {
    year: number;
    month: number;
    type: "income" | "expense";
    category: string;
    name: string;
    value: number;
  };
  householdMembers: DatabaseRow<z.output<typeof householdMemberSchema>>;
  notes: {
    id: string;
    note: string;
    personId: string | null;
    visitId: string | null;
    campaignId: string | null;
    donationId: string | null;
    createdBy: ColumnType<string | null, string | null | undefined, string | null>;
    createdAt: ColumnType<string, string | undefined, string>;
    updatedBy: ColumnType<string | null, string | null | undefined, string | null>;
    updatedAt: ColumnType<string, string | undefined, string>;
  };
  attachments: {
    id: string;
    originalName: string;
    storageName: string;
    contentType: string;
    sizeBytes: number;
    description: string;
    tags: string[];
    personId: string | null;
    visitId: string | null;
    createdBy: ColumnType<string | null, string | null | undefined, string | null>;
    createdAt: ColumnType<string, string | undefined, string>;
    updatedBy: ColumnType<string | null, string | null | undefined, string | null>;
    updatedAt: ColumnType<string, string | undefined, string>;
  };
  people: DatabaseRow<Omit<z.output<typeof personSchema>, "householdMembers">>;
  serviceCategories: DatabaseRow<z.output<typeof serviceCategorySchema>>;
  serviceDefinitions: DatabaseRow<z.output<typeof serviceDefinitionSchema>>;
  timeEntries: DatabaseRow<z.output<typeof timeEntrySchema>>;
  user: DatabaseRow<z.output<typeof userSchema>>;
  volunteerBadges: {
    id: string;
    personId: string;
    tokenHash: string;
    createdAt: ColumnType<string, string | undefined, string>;
    revokedAt: ColumnType<string | null, string | null | undefined, string | null>;
  };
  visits: DatabaseRow<z.output<typeof visitSchema>>;
};

/** Encode a value as JSONB in SQL instead of letting node-postgres treat arrays as PG arrays. */
export function jsonb<T>(value: T): RawBuilder<T> {
  return sql`${JSON.stringify(value)}::jsonb`;
}

export interface Persistence {
  db: Kysely<PersistenceDatabase>;
  pool: Pool;
  checkConnection(): Promise<void>;
  ensureSchema(): Promise<void>;
  close(): Promise<void>;
}

export function createPersistence(databaseUrl: string): Persistence {
  // PostgreSQL DATE values map directly to the API's ISO date strings, not JavaScript Dates.
  types.setTypeParser(types.builtins.DATE, (value) => value);
  types.setTypeParser(types.builtins.TIMESTAMPTZ, (value) => new Date(value).toISOString());
  // The API contracts model PostgreSQL numeric columns as JavaScript numbers.
  types.setTypeParser(types.builtins.NUMERIC, Number);
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
  });
  const db = new Kysely<PersistenceDatabase>({
    dialect: new PostgresDialect({ pool }),
  });
  return {
    db,
    pool,
    checkConnection: () => pool.query("select 1").then(() => undefined),
    async ensureSchema() {
      await pool.query(applicationSchemaSql);
    },
    async close() {
      await db.destroy();
    },
  };
}
