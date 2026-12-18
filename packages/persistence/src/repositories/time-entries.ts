import {
  roundTimeEntryDuration,
  type AdvancedFilter,
  type VolunteerRegistrationRequest,
} from "@thecaringplace/open-pantry-contracts";
import type { PersistenceDatabase } from "../index.js";
import {
  advancedFilterCondition,
  searchPattern,
  timestampDateWindowCondition,
} from "../query-helpers.js";
import {
  sql,
  type Kysely,
  type Insertable,
  type Selectable,
  type Transaction,
  type Updateable,
} from "kysely";
import type { Pool } from "pg";
import { registerVolunteerPerson } from "./people.js";

type Database = Kysely<PersistenceDatabase>;
type Facility = Selectable<PersistenceDatabase["facilities"]>;
type ClockInOptions = {
  id: string;
  facilityId: string;
  now: Date;
  getAutoClockOutAt: (facility: Pick<Facility, "hours" | "timezone">) => string | null;
};
type Cursor = { id: string; clockedOutAt: string | null };
const filterFields = new Set([
  "id",
  "personId",
  "clockedInAt",
  "clockedOutAt",
  "autoClockOutAt",
  "facilityId",
  "loggedTime",
  "createdBy",
  "createdAt",
  "updatedBy",
  "updatedAt",
]);

async function lockActiveVolunteer(
  transaction: Transaction<PersistenceDatabase>,
  personId: string,
) {
  const volunteer = await transaction
    .selectFrom("people")
    .selectAll()
    .where("id", "=", personId)
    .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
    .forUpdate()
    .executeTakeFirst();
  return volunteer?.status === "active" ? volunteer : null;
}

function openEntryQuery(db: Database, personId: string) {
  return db
    .selectFrom("timeEntries")
    .where("personId", "=", personId)
    .where("clockedOutAt", "is", null)
    .orderBy("clockedInAt", "desc");
}

function activeFacilityQuery(db: Database, facilityId: string) {
  return db
    .selectFrom("facilities")
    .selectAll()
    .where("id", "=", facilityId)
    .where("active", "=", true);
}

async function insertClockIn(
  transaction: Transaction<PersistenceDatabase>,
  input: ClockInOptions,
  personId: string,
  facility: Facility,
) {
  const nowIso = input.now.toISOString();
  const row = {
    id: input.id,
    personId,
    clockedInAt: nowIso,
    clockedOutAt: null,
    autoClockOutAt: input.getAutoClockOutAt(facility),
    facilityId: facility.id,
    loggedTime: 0,
    createdBy: personId,
    createdAt: nowIso,
    updatedBy: personId,
    updatedAt: nowIso,
  };
  await transaction.insertInto("timeEntries").values(row).execute();
  return row;
}

export class TimeEntryRepository {
  constructor(
    private readonly db: Database,
    private readonly pool: Pool,
  ) {}

  async linkedVolunteerId(userId: string): Promise<string | undefined> {
    const volunteer = await this.db
      .selectFrom("people")
      .select("id")
      .where("userId", "=", userId)
      .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
      .executeTakeFirst();
    return volunteer?.id;
  }
  totalHours(personId: string) {
    return this.db
      .selectFrom("timeEntries")
      .select((expression) => expression.fn.sum("loggedTime").as("totalHours"))
      .where("personId", "=", personId)
      .executeTakeFirst();
  }
  existsForPerson(personId: string) {
    return this.db
      .selectFrom("timeEntries")
      .select("id")
      .where("personId", "=", personId)
      .executeTakeFirst();
  }
  async list(options: {
    personId?: string | undefined;
    pageSize: number;
    cursor?: Cursor | undefined;
    search?: string | null | undefined;
    filters?: AdvancedFilter[] | undefined;
  }) {
    let query = this.db
      .selectFrom("timeEntries")
      .leftJoin("people as entryVolunteer", "entryVolunteer.id", "timeEntries.personId")
      .leftJoin("facilities as entryFacility", "entryFacility.id", "timeEntries.facilityId")
      .selectAll("timeEntries")
      .select([
        "entryVolunteer.firstName as volunteerFirstName",
        "entryVolunteer.middleName as volunteerMiddleName",
        "entryVolunteer.lastName as volunteerLastName",
        "entryFacility.name as facilityName",
      ])
      .orderBy("timeEntries.clockedOutAt", "desc")
      .orderBy("timeEntries.id", "desc")
      .limit(options.pageSize + 1);
    if (options.personId !== undefined) {
      query = query.where("timeEntries.personId", "=", options.personId);
    }
    if (options.cursor) {
      const after = options.cursor;
      query = query.where((eb) =>
        after.clockedOutAt === null
          ? eb.or([
              eb.and([
                eb("timeEntries.clockedOutAt", "is", null),
                eb("timeEntries.id", "<", after.id),
              ]),
              eb("timeEntries.clockedOutAt", "is not", null),
            ])
          : eb.or([
              eb("timeEntries.clockedOutAt", "<", after.clockedOutAt),
              eb.and([
                eb("timeEntries.clockedOutAt", "=", after.clockedOutAt),
                eb("timeEntries.id", "<", after.id),
              ]),
            ]),
      );
    }
    if (options.search) {
      const pattern = searchPattern(options.search);
      query = query.where((eb) =>
        eb.or([
          eb("timeEntries.id", "ilike", pattern),
          eb("timeEntries.personId", "ilike", pattern),
          eb("timeEntries.facilityId", "ilike", pattern),
        ]),
      );
    }
    for (const filter of options.filters ?? []) {
      query = query.where(advancedFilterCondition("timeEntries", filter, filterFields));
    }
    return query.execute();
  }
  getById(id: string, personId?: string) {
    let query = this.db.selectFrom("timeEntries").selectAll().where("id", "=", id);
    if (personId !== undefined) {
      query = query.where("personId", "=", personId);
    }
    return query.executeTakeFirst();
  }
  getForPerson(id: string, personId: string) {
    return this.db
      .selectFrom("timeEntries")
      .selectAll()
      .where("id", "=", id)
      .where("personId", "=", personId)
      .executeTakeFirst();
  }
  async create(row: Insertable<PersistenceDatabase["timeEntries"]>) {
    const personId = row.personId;
    if (!personId) {
      return { status: "invalid-volunteer" as const };
    }
    return this.db.transaction().execute(async (transaction) => {
      const volunteer = await transaction
        .selectFrom("people")
        .select("id")
        .where("id", "=", personId)
        .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
        .forUpdate()
        .executeTakeFirst();
      if (!volunteer) {
        return { status: "invalid-volunteer" as const };
      }
      await transaction.insertInto("timeEntries").values(row).execute();
      return { status: "created" as const };
    });
  }
  update(id: string, patch: Updateable<PersistenceDatabase["timeEntries"]>, personId?: string) {
    let query = this.db.updateTable("timeEntries").set(patch).where("id", "=", id);
    if (personId !== undefined) {
      query = query.where("personId", "=", personId);
    }
    return query.returningAll().executeTakeFirst();
  }
  delete(id: string, personId?: string) {
    let query = this.db.deleteFrom("timeEntries").where("id", "=", id);
    if (personId !== undefined) {
      query = query.where("personId", "=", personId);
    }
    return query.executeTakeFirst();
  }

  getOpenEntry(personId: string) {
    return openEntryQuery(this.db, personId).selectAll().executeTakeFirst();
  }

  registerVolunteer(
    input: ClockInOptions &
      Pick<VolunteerRegistrationRequest, "firstName" | "lastName" | "birthday">,
  ) {
    return this.db.transaction().execute(async (transaction) => {
      const facility = await activeFacilityQuery(transaction, input.facilityId)
        .forShare()
        .executeTakeFirst();
      if (!facility) {
        return { status: "invalid-facility" as const };
      }
      const registration = await registerVolunteerPerson(
        transaction,
        input,
        input.now.toISOString(),
      );
      if (!registration) {
        return { status: "conflict" as const };
      }
      const { person, reused } = registration;
      if (!reused) {
        return { status: "created" as const, person, currentEntry: null };
      }
      const openEntry = await openEntryQuery(transaction, person.id).selectAll().executeTakeFirst();
      const currentEntry =
        openEntry ?? (await insertClockIn(transaction, input, person.id, facility));
      return { status: "reused" as const, person, currentEntry };
    });
  }

  async clockIn(input: ClockInOptions & { personId: string }) {
    return this.db.transaction().execute(async (transaction) => {
      const volunteer = await lockActiveVolunteer(transaction, input.personId);
      const facility = await activeFacilityQuery(transaction, input.facilityId).executeTakeFirst();
      if (!volunteer || !facility) {
        return { status: "invalid" as const };
      }
      const openEntry = await openEntryQuery(transaction, volunteer.id)
        .select("id")
        .executeTakeFirst();
      if (openEntry) {
        return { status: "already-clocked-in" as const };
      }

      const row = await insertClockIn(transaction, input, volunteer.id, facility);
      return { status: "created" as const, row, facility, volunteer };
    });
  }

  async clockOut(input: { personId: string; facilityId: string; entryId: string; now: string }) {
    return this.db.transaction().execute(async (transaction) => {
      const volunteer = await lockActiveVolunteer(transaction, input.personId);
      const facility = await transaction
        .selectFrom("facilities")
        .select("id")
        .where("id", "=", input.facilityId)
        .where("active", "=", true)
        .executeTakeFirst();
      if (!volunteer || !facility) {
        return { status: "invalid" as const };
      }
      const entry = await transaction
        .selectFrom("timeEntries")
        .selectAll()
        .where("id", "=", input.entryId)
        .where("personId", "=", input.personId)
        .where("facilityId", "=", input.facilityId)
        .forUpdate()
        .executeTakeFirst();
      if (!entry) {
        return { status: "unavailable" as const };
      }

      const clockedOutAt = entry.clockedOutAt ?? input.now;
      if (!entry.clockedOutAt) {
        await transaction
          .updateTable("timeEntries")
          .set({
            clockedOutAt,
            autoClockOutAt: null,
            loggedTime: roundTimeEntryDuration(entry.clockedInAt, clockedOutAt),
            updatedBy: volunteer.id,
            updatedAt: input.now,
          })
          .where("id", "=", entry.id)
          .execute();
      }
      return { status: "clocked-out" as const, id: entry.id, clockedOutAt };
    });
  }

  async acquireWorkerLock(lockKey: number): Promise<{ release: () => Promise<void> } | null> {
    const client = await this.pool.connect();
    try {
      const result = await client.query<{ locked: boolean }>(
        "SELECT pg_try_advisory_lock($1) AS locked",
        [lockKey],
      );
      if (!result.rows[0]?.locked) {
        client.release();
        return null;
      }
      let released = false;
      return {
        async release() {
          if (released) {
            return;
          }
          released = true;
          try {
            await client.query("SELECT pg_advisory_unlock($1)", [lockKey]);
          } finally {
            client.release();
          }
        },
      };
    } catch (error) {
      client.release();
      throw error;
    }
  }

  processDueEntries(): Promise<void> {
    return this.pool
      .query(
        `UPDATE "timeEntries"
         SET "clockedOutAt" = "autoClockOutAt",
              "loggedTime" = (
                FLOOR(
                  GREATEST(0, EXTRACT(EPOCH FROM ("autoClockOutAt" - "clockedInAt")) / 60.0) / 15
                ) * 15
                + CASE
                    WHEN MOD(
                      GREATEST(0, EXTRACT(EPOCH FROM ("autoClockOutAt" - "clockedInAt")) / 60.0),
                      15
                    ) >= 5 THEN 15
                    ELSE 0
                  END
              ) / 60.0,
             "autoClockOutAt" = NULL,
             "updatedAt" = NOW(),
             "updatedBy" = NULL
         WHERE "clockedOutAt" IS NULL
           AND "autoClockOutAt" IS NOT NULL
           AND "autoClockOutAt" <= NOW()`,
      )
      .then(() => undefined);
  }

  dailyActivity(to: string, previousFrom: string) {
    const localDate = sql<string>`to_char(${sql.ref("entry.clockedInAt")} at time zone ${sql.ref("facility.timezone")}, 'YYYY-MM-DD')`;
    return this.db
      .selectFrom("timeEntries as entry")
      .innerJoin("facilities as facility", "facility.id", "entry.facilityId")
      .select("entry.loggedTime")
      .select(localDate.as("localDate"))
      .where("entry.clockedOutAt", "is not", null)
      .where(timestampDateWindowCondition("entry.clockedInAt", previousFrom, to))
      .where(sql<boolean>`${localDate} >= ${previousFrom}`)
      .where(sql<boolean>`${localDate} <= ${to}`)
      .execute()
      .then((rows) => rows.map((row) => ({ ...row, loggedTime: row.loggedTime || 0 })));
  }
}
