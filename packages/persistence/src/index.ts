import type {
  Campaign,
  CompleteOrder,
  Donation,
  Facility,
  FinancialSummaryRow,
  HouseholdMember,
  ManagedProduct,
  Person,
  ServiceCategory,
  ServiceDefinition,
  TimeEntry,
  User,
  Visit,
  VisitAdministration,
  VisitOrder,
} from "@thecaringplace/open-pantry-contracts";
import {
  Kysely,
  PostgresDialect,
  type ColumnType,
  type InsertObject,
  type SelectType,
} from "kysely";
import { Pool, types } from "pg";
import type { MigratedDatabase } from "./generated-schema.js";
import { migrateDatabase } from "./migrations/run.js";
import { AttachmentRepository } from "./repositories/attachments.js";
import { CampaignRepository } from "./repositories/campaigns.js";
import { ClientBadgeRepository } from "./repositories/client-badges.js";
import { DonationRepository } from "./repositories/donations.js";
import { FacilityRepository } from "./repositories/facilities.js";
import { FinancialSummaryRepository } from "./repositories/financial-summaries.js";
import { NoteRepository } from "./repositories/notes.js";
import { OrderRepository } from "./repositories/orders.js";
import { PeopleRepository } from "./repositories/people.js";
import { PersonalAccessTokenRepository } from "./repositories/personal-access-tokens.js";
import { ServiceCategoryRepository } from "./repositories/service-categories.js";
import { ServiceDefinitionRepository } from "./repositories/service-definitions.js";
import { SettingsRepository } from "./repositories/settings.js";
import { TimeEntryRepository } from "./repositories/time-entries.js";
import { UserRepository } from "./repositories/users.js";
import { VisitRepository } from "./repositories/visits.js";
import { VolunteerBadgeRepository } from "./repositories/volunteer-badges.js";
import { executeReportQueries } from "./report-queries.js";

export { advancedFilterCondition, searchPattern } from "./query-helpers.js";
export { jsonb } from "./sql.js";

// Use generated rows directly unless a contract gives a column a more precise type.
type DomainRows = {
  campaigns: Campaign;
  donations: Donation;
  facilities: Facility;
  financialSummaries: Omit<FinancialSummaryRow, "month"> & { month: number };
  householdMembers: HouseholdMember;
  people: Omit<Person, "householdMembers">;
  products: Omit<ManagedProduct, "quantity"> & {
    facilityId: Facility["id"];
    quantity: Extract<ManagedProduct, { status: "on_hand" }>["quantity"] | null;
  };
  serviceCategories: ServiceCategory;
  serviceDefinitions: ServiceDefinition;
  timeEntries: TimeEntry;
  user: Omit<User, keyof AuthUserFields>;
  visitAdministrations: Omit<VisitAdministration, "comments"> & {
    visitId: string;
    position: number;
    comments: string | null;
    order: VisitOrder | null;
  };
  visits: Omit<Visit, "administrations" | "order"> & {
    orderDraft: { actorId: string; input: CompleteOrder } | null;
  };
};

type AuthUserFields = Pick<
  User,
  | "name"
  | "email"
  | "emailVerified"
  | "role"
  | "createdAt"
  | "updatedAt"
  | "banned"
  | "banReason"
  | "banExpires"
>;

// A refinement must cover the same columns and keep their values assignable to the SQL types.
// Generated columns carry the optional-insert marker for SQL defaults and nullable columns.
type RefineRow<Physical, Domain> = keyof Domain extends keyof Physical
  ? keyof Physical extends keyof Domain
    ? {
        [Column in keyof Physical]: Column extends keyof Domain
          ? Physical[Column] extends ColumnType<unknown, unknown, unknown>
            ? ColumnType<Domain[Column], Domain[Column] | undefined, Domain[Column]>
            : Domain[Column]
          : never;
      }
    : never
  : never;

type RefinedDatabase<
  Rows extends {
    [Table in keyof DomainRows]: Table extends keyof MigratedDatabase
      ? Record<Exclude<keyof Rows[Table], keyof MigratedDatabase[Table]>, never> & {
          [Column in keyof MigratedDatabase[Table]]: SelectType<MigratedDatabase[Table][Column]>;
        }
      : never;
  },
> = {
  [Table in keyof MigratedDatabase]: Table extends keyof Rows
    ? RefineRow<MigratedDatabase[Table], Rows[Table]>
    : MigratedDatabase[Table];
};

type ApplicationDatabase = RefinedDatabase<DomainRows>;
export type PersistenceDatabase = Omit<ApplicationDatabase, "user"> & {
  // Better Auth adds these identity columns after the application migrations finish.
  user: ApplicationDatabase["user"] & {
    [Column in keyof AuthUserFields]: ColumnType<
      AuthUserFields[Column],
      AuthUserFields[Column] | undefined,
      AuthUserFields[Column]
    >;
  };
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
  readonly orderRepository: OrderRepository;
  readonly peopleRepository: PeopleRepository;
  readonly personalAccessTokenRepository: PersonalAccessTokenRepository;
  readonly serviceCategoryRepository: ServiceCategoryRepository;
  readonly serviceDefinitionRepository: ServiceDefinitionRepository;
  readonly settingsRepository: SettingsRepository;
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
  migrate(): Promise<void>;
  close(): Promise<void>;
}

export function createPersistence(databaseUrl: string, reportDatabaseUrl?: string): Persistence {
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
  // Reports run under the dedicated read-only account when a separate URL is configured;
  // otherwise they share the application pool.
  const reportPool =
    reportDatabaseUrl && reportDatabaseUrl !== databaseUrl
      ? new Pool({
          connectionString: reportDatabaseUrl,
          max: 5,
          idleTimeoutMillis: 30_000,
        })
      : pool;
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
    orderRepository: new OrderRepository(db),
    peopleRepository: new PeopleRepository(db),
    personalAccessTokenRepository: new PersonalAccessTokenRepository(pool),
    serviceCategoryRepository: new ServiceCategoryRepository(db),
    serviceDefinitionRepository: new ServiceDefinitionRepository(db),
    settingsRepository: new SettingsRepository(db),
    timeEntryRepository: new TimeEntryRepository(db, pool),
    userRepository: new UserRepository(db, pool),
    visitRepository: new VisitRepository(db),
    volunteerBadgeRepository: new VolunteerBadgeRepository(db),
    executeReportQueries: (queries, filters) => executeReportQueries(reportPool, queries, filters),
    async insertBatches(table, rows, batchSize) {
      for (let start = 0; start < rows.length; start += batchSize) {
        await db
          .insertInto(table)
          .values(rows.slice(start, start + batchSize))
          .execute();
      }
    },
    checkConnection: () => pool.query("select 1").then(() => undefined),
    migrate: () => migrateDatabase(db),
    async close() {
      await db.destroy();
      if (reportPool !== pool) {
        await reportPool.end();
      }
    },
  };
}
