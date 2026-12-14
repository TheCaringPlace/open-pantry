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
import { Kysely, PostgresDialect, type ColumnType } from "kysely";
import { Pool, types } from "pg";
import type { z } from "zod";
import { applicationSchemaSql } from "./application-schema.js";
import type { InsertObject } from "kysely";
import { AttachmentRepository } from "./repositories/attachments.js";
import { CampaignRepository } from "./repositories/campaigns.js";
import { ClientBadgeRepository } from "./repositories/client-badges.js";
import { DonationRepository } from "./repositories/donations.js";
import { FacilityRepository } from "./repositories/facilities.js";
import { FinancialSummaryRepository } from "./repositories/financial-summaries.js";
import { NoteRepository } from "./repositories/notes.js";
import { PeopleRepository } from "./repositories/people.js";
import { PersonalAccessTokenRepository } from "./repositories/personal-access-tokens.js";
import { ServiceCategoryRepository } from "./repositories/service-categories.js";
import { ServiceDefinitionRepository } from "./repositories/service-definitions.js";
import { TimeEntryRepository } from "./repositories/time-entries.js";
import { UserRepository } from "./repositories/users.js";
import { VisitRepository } from "./repositories/visits.js";
import { VolunteerBadgeRepository } from "./repositories/volunteer-badges.js";
import { executeReportQueries } from "./report-queries.js";

export { applicationSchemaSql } from "./application-schema.js";
export { advancedFilterCondition, searchPattern } from "./query-helpers.js";
export { jsonb } from "./sql.js";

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
    tokenCiphertext: string;
    createdAt: ColumnType<string, string | undefined, string>;
    revokedAt: ColumnType<string | null, string | null | undefined, string | null>;
  };
  clientBadges: {
    id: string;
    personId: string;
    tokenHash: string;
    tokenCiphertext: string;
    createdAt: ColumnType<string, string | undefined, string>;
    revokedAt: ColumnType<string | null, string | null | undefined, string | null>;
  };
  visits: DatabaseRow<z.output<typeof visitSchema>>;
};

export interface Persistence {
  readonly betterAuthPool: Pool;
  readonly attachmentRepository: AttachmentRepository;
  readonly campaignRepository: CampaignRepository;
  readonly clientBadgeRepository: ClientBadgeRepository;
  readonly donationRepository: DonationRepository;
  readonly facilityRepository: FacilityRepository;
  readonly financialSummaryRepository: FinancialSummaryRepository;
  readonly noteRepository: NoteRepository;
  readonly peopleRepository: PeopleRepository;
  readonly personalAccessTokenRepository: PersonalAccessTokenRepository;
  readonly serviceCategoryRepository: ServiceCategoryRepository;
  readonly serviceDefinitionRepository: ServiceDefinitionRepository;
  readonly timeEntryRepository: TimeEntryRepository;
  readonly userRepository: UserRepository;
  readonly visitRepository: VisitRepository;
  readonly volunteerBadgeRepository: VolunteerBadgeRepository;
  executeReportQueries(
    queries: { id: string; sql: string }[],
    filters: { from: string; to: string; facilityId?: string | undefined },
  ): ReturnType<typeof executeReportQueries>;
  insertBatches<Table extends keyof PersistenceDatabase>(
    table: Table,
    rows: InsertObject<PersistenceDatabase, Table>[],
    batchSize: number,
  ): Promise<void>;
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
    betterAuthPool: pool,
    attachmentRepository: new AttachmentRepository(db),
    campaignRepository: new CampaignRepository(db),
    clientBadgeRepository: new ClientBadgeRepository(db),
    donationRepository: new DonationRepository(db),
    facilityRepository: new FacilityRepository(db),
    financialSummaryRepository: new FinancialSummaryRepository(pool),
    noteRepository: new NoteRepository(db),
    peopleRepository: new PeopleRepository(db),
    personalAccessTokenRepository: new PersonalAccessTokenRepository(pool),
    serviceCategoryRepository: new ServiceCategoryRepository(db),
    serviceDefinitionRepository: new ServiceDefinitionRepository(db),
    timeEntryRepository: new TimeEntryRepository(db, pool),
    userRepository: new UserRepository(db, pool),
    visitRepository: new VisitRepository(db),
    volunteerBadgeRepository: new VolunteerBadgeRepository(db),
    executeReportQueries: (queries, filters) => executeReportQueries(pool, queries, filters),
    async insertBatches(table, rows, batchSize) {
      for (let start = 0; start < rows.length; start += batchSize) {
        await db
          .insertInto(table)
          .values(rows.slice(start, start + batchSize))
          .execute();
      }
    },
    checkConnection: () => pool.query("select 1").then(() => undefined),
    async ensureSchema() {
      await pool.query(applicationSchemaSql);
    },
    async close() {
      await db.destroy();
    },
  };
}
