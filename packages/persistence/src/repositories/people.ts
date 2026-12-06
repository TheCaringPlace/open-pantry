import {
  findIncomeBand,
  personSchema,
  type AdvancedFilter,
  type HouseholdMemberDetails,
  type IncomeBandSettings,
  type Person,
} from "@thecaringplace/open-pantry-contracts";
import { randomUUID } from "node:crypto";
import { sql, type Insertable, type Kysely, type Transaction, type Updateable } from "kysely";
import type { PersistenceDatabase } from "../index.js";
import { advancedFilterCondition, searchPattern } from "../query-helpers.js";
import { jsonb } from "../sql.js";

type Database = Kysely<PersistenceDatabase>;
type PersonTransaction = Transaction<PersistenceDatabase>;
const personFilterFields = new Set(
  Object.keys(personSchema.shape).filter((key) => key !== "householdMembers"),
);

export class PeopleRepository {
  constructor(private readonly db: Database) {}

  create(
    row: Insertable<PersistenceDatabase["people"]>,
    personId: string,
    members: HouseholdMemberDetails[],
    actorId: string,
    now: string,
  ) {
    return this.db.transaction().execute(async (transaction) => {
      const values = {
        ...row,
        ...(row.income === undefined ? {} : { income: jsonb(row.income) }),
        ...(row.expense === undefined ? {} : { expense: jsonb(row.expense) }),
        ...(row.incomeBand === undefined ? {} : { incomeBand: jsonb(row.incomeBand) }),
        ...(row.documentation === undefined ? {} : { documentation: jsonb(row.documentation) }),
        ...(row.customFields === undefined ? {} : { customFields: jsonb(row.customFields) }),
      };
      const created = await transaction
        .insertInto("people")
        .values(values)
        .returningAll()
        .executeTakeFirstOrThrow();
      await replaceHouseholdMembers(transaction, personId, members, actorId, now);
      return created;
    });
  }
  list(options: {
    cursor?: string | null | undefined;
    pageSize: number;
    role?: Person["roles"][number] | undefined;
    visibleRoles: Person["roles"][number][] | null;
    search?: string | null | undefined;
    filters?: AdvancedFilter[] | undefined;
  }) {
    let query = this.db
      .selectFrom("people")
      .selectAll("people")
      .orderBy("people.id")
      .limit(options.pageSize + 1);
    if (options.cursor) {
      query = query.where("people.id", ">", options.cursor);
    }
    if (options.visibleRoles) {
      const visibleRoles = options.visibleRoles;
      if (options.role && !options.visibleRoles.includes(options.role)) {
        query = query.where(sql<boolean>`false`);
      } else if (options.role) {
        query = query.where(sql<boolean>`people.roles @> ARRAY[${options.role}]::text[]`);
      } else if (options.visibleRoles.length) {
        query = query.where((eb) =>
          eb.or(visibleRoles.map((role) => sql<boolean>`people.roles @> ARRAY[${role}]::text[]`)),
        );
      } else {
        query = query.where(sql<boolean>`false`);
      }
    }
    if (options.search) {
      const pattern = searchPattern(options.search);
      query = query.where((eb) =>
        eb.or([
          eb("people.firstName", "ilike", pattern),
          eb("people.middleName", "ilike", pattern),
          eb("people.lastName", "ilike", pattern),
          eb("people.legacyId", "ilike", pattern),
          eb("people.email", "ilike", pattern),
          eb("people.phone", "ilike", pattern),
        ]),
      );
    }
    for (const filter of options.filters ?? []) {
      query = query.where(advancedFilterCondition("people", filter, personFilterFields));
    }
    return query.execute();
  }
  getById(id: string, visibleRoles: Person["roles"][number][] | null = null) {
    let query = this.db.selectFrom("people").selectAll().where("id", "=", id);
    if (visibleRoles !== null) {
      query = visibleRoles.length
        ? query.where((eb) =>
            eb.or(visibleRoles.map((role) => sql<boolean>`people.roles @> ARRAY[${role}]::text[]`)),
          )
        : query.where(sql<boolean>`false`);
    }
    return query.executeTakeFirst();
  }
  getByUser(userId: string, volunteerOnly = false) {
    let query = this.db.selectFrom("people").selectAll().where("userId", "=", userId);
    if (volunteerOnly) {
      query = query.where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`);
    }
    return query.executeTakeFirst();
  }
  findVolunteersByBirthday(month: number, day: number) {
    return this.db
      .selectFrom("people")
      .selectAll()
      .where("birthdayMonth", "=", month)
      .where("birthdayDay", "=", day)
      .where("status", "=", "active")
      .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
      .execute();
  }
  getVolunteerBadgeEligible(personId: string) {
    return this.db
      .selectFrom("people")
      .select(["id", "roles"])
      .where("id", "=", personId)
      .executeTakeFirst();
  }
  isClient(personId: string) {
    return this.db
      .selectFrom("people")
      .select("id")
      .where("id", "=", personId)
      .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
      .executeTakeFirst();
  }
  exists(personId: string) {
    return this.db.selectFrom("people").select("id").where("id", "=", personId).executeTakeFirst();
  }
  hasDonorRole(personId: string) {
    return this.db
      .selectFrom("people")
      .select("id")
      .where("id", "=", personId)
      .where(sql<boolean>`roles @> ARRAY['donor']::text[]`)
      .executeTakeFirst();
  }
  getHouseholdMembers(personId: string) {
    return this.db
      .selectFrom("householdMembers")
      .selectAll()
      .where("personId", "=", personId)
      .orderBy("createdAt")
      .orderBy("id")
      .execute();
  }
  listSearch(terms: string[], visibleRoles: Person["roles"][number][] | null, limit: number) {
    let query = this.db
      .selectFrom("people")
      .select(["id", "firstName", "middleName", "lastName", "roles"])
      .orderBy("lastName")
      .orderBy("firstName")
      .orderBy("id")
      .limit(limit + 1);
    for (const term of terms) {
      const pattern = searchPattern(term);
      query = query.where((eb) =>
        eb.or([
          eb("firstName", "ilike", pattern),
          eb("middleName", "ilike", pattern),
          eb("lastName", "ilike", pattern),
          eb("email", "ilike", pattern),
          eb("phone", "ilike", pattern),
        ]),
      );
    }
    if (visibleRoles !== null) {
      query = visibleRoles.length
        ? query.where((eb) =>
            eb.or(visibleRoles.map((role) => sql<boolean>`roles @> ARRAY[${role}]::text[]`)),
          )
        : query.where(sql<boolean>`false`);
    }
    return query.execute();
  }
  update(
    id: string,
    patch: Updateable<PersistenceDatabase["people"]>,
    members: HouseholdMemberDetails[] | undefined,
    actorId: string,
    now: string,
  ) {
    return this.db.transaction().execute(async (transaction) => {
      const values = {
        ...patch,
        ...(patch.income === undefined ? {} : { income: jsonb(patch.income) }),
        ...(patch.expense === undefined ? {} : { expense: jsonb(patch.expense) }),
        ...(patch.incomeBand === undefined ? {} : { incomeBand: jsonb(patch.incomeBand) }),
        ...(patch.documentation === undefined ? {} : { documentation: jsonb(patch.documentation) }),
        ...(patch.customFields === undefined ? {} : { customFields: jsonb(patch.customFields) }),
      };
      const row = await transaction
        .updateTable("people")
        .set(values)
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirstOrThrow();
      if (members !== undefined) {
        await replaceHouseholdMembers(transaction, id, members, actorId, now);
      }
      if (row.status !== "active" || !row.roles.includes("volunteer")) {
        await transaction
          .updateTable("volunteerBadges")
          .set({ revokedAt: now })
          .where("personId", "=", row.id)
          .where("revokedAt", "is", null)
          .execute();
      }
      return row;
    });
  }
  delete(id: string) {
    return this.db.deleteFrom("people").where("id", "=", id).executeTakeFirst();
  }
  getClientById(id: string) {
    return this.db
      .selectFrom("people")
      .select("id")
      .where("id", "=", id)
      .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
      .executeTakeFirst();
  }
  updateSelfVolunteer(userId: string, patch: Updateable<PersistenceDatabase["people"]>) {
    const values = {
      ...patch,
      ...(patch.income === undefined ? {} : { income: jsonb(patch.income) }),
      ...(patch.expense === undefined ? {} : { expense: jsonb(patch.expense) }),
      ...(patch.incomeBand === undefined ? {} : { incomeBand: jsonb(patch.incomeBand) }),
      ...(patch.documentation === undefined ? {} : { documentation: jsonb(patch.documentation) }),
      ...(patch.customFields === undefined ? {} : { customFields: jsonb(patch.customFields) }),
    };
    return this.db
      .updateTable("people")
      .set(values)
      .where("userId", "=", userId)
      .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
      .returningAll()
      .executeTakeFirst();
  }
  associateUser(userId: string, personId: string | null, actorId: string, now: string) {
    return this.db.transaction().execute(async (transaction) => {
      const user = await transaction
        .selectFrom("user")
        .select("id")
        .where("id", "=", userId)
        .executeTakeFirst();
      if (!user) {
        return { error: "missing-user" as const };
      }
      if (personId) {
        const person = await transaction
          .selectFrom("people")
          .select(["id", "userId", "roles"])
          .where("id", "=", personId)
          .forUpdate()
          .executeTakeFirst();
        if (!person || !person.roles.includes("volunteer")) {
          return { error: "missing-person" as const };
        }
        if (person.userId && person.userId !== userId) {
          return { error: "linked" as const };
        }
      }
      await transaction
        .updateTable("people")
        .set({ userId: null, updatedBy: actorId, updatedAt: now })
        .where("userId", "=", userId)
        .execute();
      if (!personId) {
        return { person: null };
      }
      const person = await transaction
        .updateTable("people")
        .set({ userId, updatedBy: actorId, updatedAt: now })
        .where("id", "=", personId)
        .returningAll()
        .executeTakeFirstOrThrow();
      return { person };
    });
  }
  refreshIncomeBands(actorId: string, settings: IncomeBandSettings, now: string) {
    return this.db.transaction().execute(async (transaction) => {
      const people = await transaction
        .selectFrom("people")
        .select([
          "id",
          "incomeTotal",
          sql<number>`1 + (select count(*) filter (where hm.active)::int from "householdMembers" hm where hm."personId" = people.id)`.as(
            "householdSize",
          ),
        ])
        .execute();
      for (const person of people) {
        await transaction
          .updateTable("people")
          .set({
            incomeBand: jsonb(findIncomeBand(person.incomeTotal, person.householdSize, settings)),
            updatedBy: actorId,
            updatedAt: now,
          })
          .where("id", "=", person.id)
          .execute();
      }
    });
  }
}

async function replaceHouseholdMembers(
  transaction: PersonTransaction,
  personId: string,
  members: HouseholdMemberDetails[],
  actorId: string,
  now: string,
) {
  await transaction.deleteFrom("householdMembers").where("personId", "=", personId).execute();
  if (!members.length) {
    return;
  }
  await transaction
    .insertInto("householdMembers")
    .values(
      members.map((member) => ({
        ...member,
        id: randomUUID(),
        personId,
        createdBy: actorId,
        createdAt: now,
        updatedBy: actorId,
        updatedAt: now,
      })),
    )
    .execute();
}
