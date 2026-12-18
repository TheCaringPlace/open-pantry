import {
  findIncomeBand,
  personSchema,
  type AdvancedFilter,
  type HouseholdMemberDetails,
  type IncomeBandSettings,
  type PaginationCursor,
  type Person,
  type PersonRole,
  type VolunteerRegistrationRequest,
} from "@thecaringplace/open-pantry-contracts";
import { randomUUID } from "node:crypto";
import {
  sql,
  type Insertable,
  type Kysely,
  type RawBuilder,
  type Transaction,
  type Updateable,
} from "kysely";
import type { PersistenceDatabase } from "../index.js";
import { advancedFilterCondition, searchPattern } from "../query-helpers.js";
import { jsonb } from "../sql.js";

type Database = Kysely<PersistenceDatabase>;
type PersonTransaction = Transaction<PersistenceDatabase>;
const peopleDirectorySearchFields = [
  "firstName",
  "middleName",
  "lastName",
  "legacyId",
  "email",
  "phone",
] as const;
const peoplePickerSearchFields = ["firstName", "middleName", "lastName", "email", "phone"] as const;
const searchName = sql<string>`concat_ws(' ', "firstName", nullif("middleName", ''), "lastName")`;
const personFilterFields = new Set(
  Object.keys(personSchema.shape).filter((key) => key !== "householdMembers"),
);
const personSortFields = new Set(["lastName", "updatedAt"]);

function personSearchCondition(fields: readonly string[], term: string) {
  const pattern = searchPattern(term);
  return sql<boolean>`(${sql.join(
    fields.map((field) => sql`${sql.ref(`people.${field}`)} ilike ${pattern}`),
    sql` or `,
  )})`;
}

function personRoleCondition(roles: readonly Person["roles"][number][]) {
  return sql<boolean>`people.roles && ARRAY[${sql.join(roles.map((role) => sql`${role}`))}]::text[]`;
}

function volunteerBirthdayMatches(db: Database, month: number, day: number) {
  return db
    .selectFrom("people")
    .select(["id", "firstName", "lastName"])
    .where("birthdayMonth", "=", month)
    .where("birthdayDay", "=", day)
    .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`);
}

function matchesLastName(person: Pick<Person, "lastName">, lastName: string) {
  return person.lastName?.trim().toLocaleLowerCase() === lastName.toLocaleLowerCase();
}

export async function registerVolunteerPerson(
  transaction: PersonTransaction,
  {
    firstName,
    lastName,
    birthday,
  }: Pick<VolunteerRegistrationRequest, "firstName" | "lastName" | "birthday">,
  now: string,
) {
  const month = Number(birthday.slice(5, 7));
  const day = Number(birthday.slice(8, 10));
  // Serialize kiosk registrations that could collide in manual sign-in across facilities.
  await sql`select pg_advisory_xact_lock(hashtext('tracker-volunteer-registration'), ${month * 100 + day}::int)`.execute(
    transaction,
  );
  const candidates = await transaction
    .selectFrom("people")
    .select(["id", "firstName", "lastName", "roles", "status", "birthdayMonth", "birthdayDay"])
    .select(sql<boolean | null>`birthday = ${birthday}::date`.as("matchesBirthDate"))
    .where((eb) =>
      eb.or([
        eb("birthday", "=", birthday),
        eb.and([
          eb("birthdayMonth", "=", month),
          eb("birthdayDay", "=", day),
          personRoleCondition(["volunteer"]),
        ]),
        eb.and([
          eb("birthday", "is", null),
          sql<boolean>`lower(btrim("firstName")) = lower(${firstName}) and lower(btrim("lastName")) = lower(${lastName})`,
        ]),
      ]),
    )
    .orderBy("id")
    .forUpdate()
    .execute();
  const sameName = candidates.filter(
    (person) =>
      matchesLastName(person, lastName) &&
      person.firstName?.trim().toLocaleLowerCase() === firstName.toLocaleLowerCase(),
  );
  const [match, otherMatch] = sameName.filter((person) => person.matchesBirthDate);
  const unverifiedMatch = sameName.some(
    (person) =>
      person.matchesBirthDate === null &&
      (person.birthdayMonth === null || person.birthdayMonth === month) &&
      (person.birthdayDay === null || person.birthdayDay === day),
  );
  if (otherMatch || unverifiedMatch || (match && match.status !== "active")) {
    return undefined;
  }

  // Don't introduce a collision in last-name/month-day sign-in.
  const alreadyUsesSignIn =
    match?.roles.includes("volunteer") &&
    match.birthdayMonth === month &&
    match.birthdayDay === day;
  if (
    !alreadyUsesSignIn &&
    candidates.some(
      (person) =>
        person.roles.includes("volunteer") &&
        person.birthdayMonth === month &&
        person.birthdayDay === day &&
        matchesLastName(person, lastName),
    )
  ) {
    return undefined;
  }

  if (match) {
    if (!alreadyUsesSignIn) {
      await transaction
        .updateTable("people")
        .set({
          roles: match.roles.includes("volunteer") ? match.roles : [...match.roles, "volunteer"],
          birthdayMonth: month,
          birthdayDay: day,
          updatedBy: match.id,
          updatedAt: now,
        })
        .where("id", "=", match.id)
        .execute();
    }
    return { person: match, reused: true };
  }

  const id = randomUUID();
  const person = await transaction
    .insertInto("people")
    .values({
      id,
      firstName,
      lastName,
      birthday,
      birthdayMonth: month,
      birthdayDay: day,
      roles: ["volunteer"],
      status: "active",
      createdBy: id,
      createdAt: now,
      updatedBy: id,
      updatedAt: now,
    })
    .returning(["id", "firstName", "lastName"])
    .executeTakeFirstOrThrow();
  return { person, reused: false };
}

function personCursorCondition(
  sortValue: RawBuilder<string | null>,
  cursor: PaginationCursor,
  direction: "asc" | "desc",
) {
  const id = sql.ref("people.id");
  if (cursor.sortValue === null) {
    return direction === "desc"
      ? sql<boolean>`((${sortValue} is null and ${id} > ${cursor.id}) or ${sortValue} is not null)`
      : sql<boolean>`(${sortValue} is null and ${id} > ${cursor.id})`;
  }
  const comparison = direction === "asc" ? sql.raw(">") : sql.raw("<");
  return direction === "desc"
    ? sql<boolean>`((${sortValue} ${comparison} ${cursor.sortValue} and ${sortValue} is not null) or (${sortValue} = ${cursor.sortValue} and ${id} > ${cursor.id}))`
    : sql<boolean>`((${sortValue} ${comparison} ${cursor.sortValue}) or ${sortValue} is null or (${sortValue} = ${cursor.sortValue} and ${id} > ${cursor.id}))`;
}

function withPersonJsonbValues<
  T extends Insertable<PersistenceDatabase["people"]> | Updateable<PersistenceDatabase["people"]>,
>(values: T) {
  return {
    ...values,
    ...(values.income === undefined ? {} : { income: jsonb(values.income) }),
    ...(values.expense === undefined ? {} : { expense: jsonb(values.expense) }),
    ...(values.incomeBand === undefined ? {} : { incomeBand: jsonb(values.incomeBand) }),
    ...(values.documentation === undefined ? {} : { documentation: jsonb(values.documentation) }),
    ...(values.customFields === undefined ? {} : { customFields: jsonb(values.customFields) }),
  };
}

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
      const created = await transaction
        .insertInto("people")
        .values(withPersonJsonbValues(row))
        .returningAll()
        .executeTakeFirstOrThrow();
      await replaceHouseholdMembers(transaction, personId, members, actorId, now);
      return created;
    });
  }
  list(options: {
    cursor?: PaginationCursor | null | undefined;
    pageSize: number;
    role?: Person["roles"][number] | undefined;
    visibleRoles: Person["roles"][number][] | null;
    search?: string | null | undefined;
    filters?: AdvancedFilter[] | undefined;
    sortBy?: string | undefined;
    sortDirection?: "asc" | "desc" | undefined;
    sortType?: "text" | "number" | undefined;
  }) {
    const sortBy = options.sortBy ?? "updatedAt";
    const sortDirection = options.sortDirection ?? "desc";
    if (!personSortFields.has(sortBy)) {
      throw new Error(`Unsupported people sort field: ${sortBy}`);
    }
    if (options.sortType !== undefined && options.sortType !== "text") {
      throw new Error("People sorting only supports text values.");
    }
    const sortValue = sql<string | null>`${sql.ref(`people.${sortBy}`)}`;
    const cursorSortValue = sql<string | null>`${sortValue}::text`;
    let query = this.db
      .selectFrom("people")
      .selectAll("people")
      .select(cursorSortValue.as("sortValue"))
      .orderBy(sortValue, sortDirection)
      .orderBy("people.id", "asc")
      .limit(options.pageSize + 1);
    if (options.cursor) {
      query = query.where(personCursorCondition(sortValue, options.cursor, sortDirection));
    }
    if (options.visibleRoles) {
      const visibleRoles = options.visibleRoles;
      if (options.role && !options.visibleRoles.includes(options.role)) {
        query = query.where(sql<boolean>`false`);
      } else if (options.role) {
        query = query.where(personRoleCondition([options.role]));
      } else if (options.visibleRoles.length) {
        query = query.where(personRoleCondition(visibleRoles));
      } else {
        query = query.where(sql<boolean>`false`);
      }
    }
    if (options.search) {
      const terms = options.search.trim().split(/\s+/).filter(Boolean);
      for (const term of terms) {
        query = query.where(personSearchCondition(peopleDirectorySearchFields, term));
      }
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
  async findActiveVolunteersForLookup(lastName: string, birthday: string) {
    const month = Number(birthday.slice(0, 2));
    const day = Number(birthday.slice(3, 5));
    const candidates = await volunteerBirthdayMatches(this.db, month, day)
      .where("status", "=", "active")
      .execute();
    return candidates.filter((person) => matchesLastName(person, lastName));
  }
  getVolunteerBadgeEligible(personId: string) {
    return this.db
      .selectFrom("people")
      .select(["id", "roles", "status"])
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
  listSearch({
    terms,
    visibleRoles,
    type,
    cursor,
    limit,
  }: {
    terms: string[];
    visibleRoles: PersonRole[] | null;
    type: PersonRole | undefined;
    cursor: PaginationCursor | null;
    limit: number;
  }) {
    let query = this.db
      .selectFrom("people")
      .select(["id", "firstName", "middleName", "lastName", "roles"])
      .select(searchName.as("sortValue"))
      .limit(limit + 1);
    const searchFields = type === "client" ? peopleDirectorySearchFields : peoplePickerSearchFields;
    for (const term of terms) {
      query = query.where(personSearchCondition(searchFields, term));
    }
    if (visibleRoles !== null) {
      query = visibleRoles.length
        ? query.where(personRoleCondition(visibleRoles))
        : query.where(sql<boolean>`false`);
    }
    if (type !== undefined) {
      query = query.where(personRoleCondition([type]));
    }
    if (cursor) {
      query = query.where(personCursorCondition(searchName, cursor, "asc"));
    }
    const sorted = type
      ? query.orderBy(searchName)
      : query.orderBy("lastName").orderBy("firstName");
    return sorted.orderBy("id").execute();
  }
  update(
    id: string,
    patch: Updateable<PersistenceDatabase["people"]>,
    members: HouseholdMemberDetails[] | undefined,
    actorId: string,
    now: string,
  ) {
    return this.db.transaction().execute(async (transaction) => {
      const row = await transaction
        .updateTable("people")
        .set(withPersonJsonbValues(patch))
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
    return this.db
      .updateTable("people")
      .set(withPersonJsonbValues(patch))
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
