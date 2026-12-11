import {
  findIncomeBand,
  visitSchema,
  type AdvancedFilter,
  type ClientVisitSnapshot,
  type IncomeBandSettings,
  type PaginationCursor,
  type Visit,
} from "@thecaringplace/open-pantry-contracts";
import { randomUUID } from "node:crypto";
import { sql, type Kysely, type RawBuilder, type Transaction } from "kysely";
import type { PersistenceDatabase } from "../index.js";
import {
  advancedFilterCondition,
  searchPattern,
  sortableCursorCondition,
  sortableFieldExpression,
  sortableValueExpression,
  timestampDateWindowCondition,
} from "../query-helpers.js";
import { jsonb } from "../sql.js";

type Database = Kysely<PersistenceDatabase>;
type VisitTransaction = Transaction<PersistenceDatabase>;
export type VisitInput = Omit<Visit, "id" | "createdBy" | "createdAt" | "updatedBy" | "updatedAt">;
type ClientKioskStartInput = {
  clientId: string;
  facilityId: string;
  occurredAt: string;
  legacyId: string;
  customFields: Visit["customFields"];
  administrations: Array<
    Pick<Visit["administrations"][number], "serviceId" | "quantity" | "comments" | "customFields">
  >;
  now: string;
};
const visitFilterFields = new Set(Object.keys(visitSchema.shape));
const visitSortFields = new Set(["occurredAt", "status"]);

export class VisitRepository {
  constructor(private readonly db: Database) {}

  listIds(options: {
    cursor?: PaginationCursor | null | undefined;
    pageSize: number;
    search?: string | null | undefined;
    clientId?: string | null | undefined;
    filters?: AdvancedFilter[] | null | undefined;
    sortBy?: string | undefined;
    sortDirection?: "asc" | "desc" | undefined;
    sortType?: "text" | "number" | undefined;
  }) {
    const sortBy = options.sortBy ?? "occurredAt";
    const sortDirection = options.sortDirection ?? "desc";
    const sortType = options.sortType ?? "text";
    let sortValue: RawBuilder<string | number | null>;
    if (sortBy === "clientName") {
      sortValue = sortableValueExpression(
        sql<
          string | null
        >`concat_ws(' ', ${sql.ref("client.firstName")}, nullif(${sql.ref("client.middleName")}, ''), ${sql.ref("client.lastName")})`,
        sortType,
      );
    } else if (sortBy === "performedByName") {
      sortValue = sortableValueExpression(
        sql<
          string | null
        >`case when ${sql.ref("runner.id")} is null then '' else coalesce(nullif(concat_ws(' ', ${sql.ref("runner.firstName")}, ${sql.ref("runner.lastName")}), ''), ${sql.ref("runner.id")}) end`,
        sortType,
      );
    } else {
      sortValue = sortableFieldExpression("v", sortBy, sortType, visitSortFields, new Set());
    }
    const pattern = searchPattern(options.search ?? "");
    let query = this.db
      .selectFrom("visits as v")
      .innerJoin("people as client", "client.id", "v.clientId")
      .leftJoin("people as runner", "runner.id", "v.performedByVolunteerId")
      .where(sql<boolean>`client.roles @> ARRAY['client']::text[]`)
      .where(sql<boolean>`(runner.id is null or runner.roles @> ARRAY['volunteer']::text[])`);
    if (options.search) {
      query = query.where((expression) =>
        expression.or([
          sql<boolean>`${sql.ref("v.legacyId")} ilike ${pattern}`,
          sql<boolean>`${sql.ref("v.status")} ilike ${pattern}`,
          sql<boolean>`${sql.ref("v.occurredAt")}::text ilike ${pattern}`,
          sql<boolean>`${sql.ref("runner.firstName")} ilike ${pattern}`,
          sql<boolean>`${sql.ref("runner.lastName")} ilike ${pattern}`,
          sql<boolean>`concat_ws(' ', ${sql.ref("client.firstName")}, nullif(${sql.ref("client.middleName")}, ''), ${sql.ref("client.lastName")}) ilike ${pattern}`,
          sql<boolean>`${sql.ref("client.legacyId")} ilike ${pattern}`,
          sql<boolean>`${sql.ref("v.administrations")}::text ilike ${pattern}`,
        ]),
      );
    }
    if (options.clientId) {
      query = query.where("v.clientId", "=", options.clientId);
    }
    for (const filter of options.filters ?? []) {
      query = query.where(advancedFilterCondition("v", filter, visitFilterFields));
    }
    if (options.cursor) {
      query = query.where(
        sortableCursorCondition("v", sortValue, options.cursor, sortDirection, sortType),
      );
    }
    return query
      .select(["v.id", "v.occurredAt"])
      .select(sortValue.as("sortValue"))
      .orderBy(sql<boolean>`(${sortValue} is null)`, "asc")
      .orderBy(sortValue, sortDirection)
      .orderBy("v.id", "asc")
      .limit(options.pageSize + 1)
      .execute();
  }
  previousVisits(clientIds: string[], earliestPeriodStart: string, occurredAt: string) {
    return this.db
      .selectFrom("visits")
      .select(["clientId", "occurredAt", "administrations"])
      .where("clientId", "in", clientIds)
      .where("occurredAt", ">", earliestPeriodStart)
      .where("occurredAt", "<=", occurredAt)
      .where("status", "!=", "cancelled")
      .execute();
  }
  loadRows(visitIds: string[]) {
    if (!visitIds.length) {
      return Promise.resolve([]);
    }
    return this.db
      .selectFrom("visits as v")
      .innerJoin("people as client", "client.id", "v.clientId")
      .leftJoin("people as runner", "runner.id", "v.performedByVolunteerId")
      .where(sql<boolean>`client.roles @> ARRAY['client']::text[]`)
      .where(sql<boolean>`(runner.id is null or runner.roles @> ARRAY['volunteer']::text[])`)
      .select([
        "v.id",
        "v.occurredAt",
        "v.clientId",
        "v.status",
        "v.legacyId",
        "v.performedByVolunteerId",
        "runner.firstName as performedByFirstName",
        "runner.lastName as performedByLastName",
        "v.administrations",
        "v.clientSnapshot",
        "v.customFields",
        "v.createdBy",
        "v.createdAt",
        "v.updatedBy",
        "v.updatedAt",
      ])
      .select(
        sql<string>`concat_ws(' ', ${sql.ref("client.firstName")}, nullif(${sql.ref("client.middleName")}, ''), ${sql.ref("client.lastName")})`.as(
          "clientName",
        ),
      )
      .where("v.id", "in", visitIds)
      .orderBy("v.occurredAt", "desc")
      .orderBy("v.id")
      .execute();
  }
  save(
    visitId: string,
    input: VisitInput,
    actorId: string,
    mode: "create" | "update",
    incomeBands: IncomeBandSettings,
  ): Promise<boolean | "missing"> {
    return this.db.transaction().execute(async (transaction) => {
      const existing = await transaction
        .selectFrom("visits")
        .select(["id", "clientId"])
        .where("id", "=", visitId)
        .executeTakeFirst();
      if (mode === "update" && !existing) {
        return "missing";
      }
      if (!(await referencesExist(transaction, input))) {
        return false;
      }
      let clientSnapshot = input.clientSnapshot;
      if (clientSnapshot) {
        const saved = await updatePersonFromSnapshot(
          transaction,
          input.clientId,
          clientSnapshot,
          actorId,
          incomeBands,
        );
        if (!saved) {
          return false;
        }
        clientSnapshot = saved;
      }
      const updatedAt = new Date().toISOString();
      const values = {
        occurredAt: input.occurredAt,
        status: input.status,
        legacyId: input.legacyId,
        performedByVolunteerId: input.performedByVolunteerId,
        clientId: input.clientId,
        administrations: jsonb(input.administrations),
        clientSnapshot: clientSnapshot ? jsonb(clientSnapshot) : null,
        customFields: input.customFields,
      };
      if (existing) {
        await transaction
          .updateTable("visits")
          .set({ ...values, updatedAt, updatedBy: actorId })
          .where("id", "=", visitId)
          .execute();
      } else {
        await transaction
          .insertInto("visits")
          .values({ ...values, id: visitId, createdBy: actorId, updatedBy: actorId })
          .execute();
      }
      return true;
    });
  }
  delete(visitId: string) {
    return this.db.deleteFrom("visits").where("id", "=", visitId).executeTakeFirst();
  }

  existsForClient(clientId: string) {
    return this.db
      .selectFrom("visits")
      .select("id")
      .where("clientId", "=", clientId)
      .executeTakeFirst();
  }

  getInProgressForClient(clientId: string) {
    return this.db
      .selectFrom("visits")
      .selectAll()
      .where("clientId", "=", clientId)
      .where("status", "=", "in_progress")
      .orderBy("occurredAt", "desc")
      .executeTakeFirst();
  }

  startClientKioskVisit(input: ClientKioskStartInput) {
    return this.db.transaction().execute(async (transaction) => {
      const client = await transaction
        .selectFrom("people")
        .select("id")
        .where("id", "=", input.clientId)
        .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
        .forUpdate()
        .executeTakeFirst();
      const facility = await transaction
        .selectFrom("facilities")
        .select("id")
        .where("id", "=", input.facilityId)
        .where("active", "=", true)
        .executeTakeFirst();
      if (!client || !facility) {
        return { kind: "invalid-session" as const };
      }

      const existing = await transaction
        .selectFrom("visits")
        .select("id")
        .where("clientId", "=", client.id)
        .where("status", "=", "in_progress")
        .executeTakeFirst();
      if (existing) {
        return { kind: "already-in-progress" as const };
      }

      const serviceIds = [...new Set(input.administrations.map(({ serviceId }) => serviceId))];
      const services = serviceIds.length
        ? await transaction
            .selectFrom("serviceDefinitions")
            .select(["id", "name"])
            .where("id", "in", serviceIds)
            .where("active", "=", true)
            .execute()
        : [];
      if (services.length !== serviceIds.length) {
        return { kind: "invalid-services" as const };
      }
      const names = new Map(services.map(({ id, name }) => [id, name]));
      const administrations: Visit["administrations"] = [];
      for (const item of input.administrations) {
        const serviceName = names.get(item.serviceId);
        if (!serviceName) {
          return { kind: "invalid-services" as const };
        }
        administrations.push({ ...item, serviceName });
      }
      const visit: Visit = {
        id: randomUUID(),
        occurredAt: input.occurredAt,
        performedByVolunteerId: null,
        status: "in_progress",
        legacyId: input.legacyId,
        clientId: client.id,
        administrations,
        clientSnapshot: null,
        customFields: input.customFields,
        createdBy: client.id,
        createdAt: input.now,
        updatedBy: client.id,
        updatedAt: input.now,
      };
      await transaction
        .insertInto("visits")
        .values({ ...visit, administrations: jsonb(visit.administrations) })
        .execute();
      return { kind: "started" as const, visit };
    });
  }

  completeClientKioskVisit(input: {
    clientId: string;
    facilityId: string;
    visitId: string;
    completedAt: string;
  }) {
    return this.db.transaction().execute(async (transaction) => {
      const client = await transaction
        .selectFrom("people")
        .select("id")
        .where("id", "=", input.clientId)
        .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
        .forUpdate()
        .executeTakeFirst();
      const facility = await transaction
        .selectFrom("facilities")
        .select("id")
        .where("id", "=", input.facilityId)
        .where("active", "=", true)
        .executeTakeFirst();
      if (!client || !facility) {
        return { kind: "invalid-session" as const };
      }
      const visit = await transaction
        .selectFrom("visits")
        .select("id")
        .where("id", "=", input.visitId)
        .where("clientId", "=", client.id)
        .where("status", "=", "in_progress")
        .forUpdate()
        .executeTakeFirst();
      if (!visit) {
        return { kind: "not-in-progress" as const };
      }
      await transaction
        .updateTable("visits")
        .set({ status: "completed", updatedBy: client.id, updatedAt: input.completedAt })
        .where("id", "=", visit.id)
        .execute();
      return { kind: "completed" as const, visitId: visit.id };
    });
  }

  dailyActivity(from: string, to: string, previousFrom: string) {
    const localDate = sql<string>`to_char(${sql.ref("v.occurredAt")} at time zone coalesce(${sql.ref("facility.timezone")}, 'America/New_York'), 'YYYY-MM-DD')`;
    return this.db
      .selectFrom("visits as v")
      .innerJoin("people as client", "client.id", "v.clientId")
      .where(sql<boolean>`client.roles @> ARRAY['client']::text[]`)
      .leftJoin("facilities as facility", "facility.id", "client.facilityId")
      .select("client.id as clientId")
      .select(localDate.as("localDate"))
      .where("v.status", "=", "completed")
      .where(timestampDateWindowCondition("v.occurredAt", previousFrom, to))
      .where(sql<boolean>`${localDate} >= ${previousFrom}`)
      .where(sql<boolean>`${localDate} <= ${to}`)
      .execute();
  }
}

async function referencesExist(
  db: Database | VisitTransaction,
  input: VisitInput,
): Promise<boolean> {
  const serviceIds = [...new Set(input.administrations.map(({ serviceId }) => serviceId))];
  const [client, services, runner, facility] = await Promise.all([
    db
      .selectFrom("people")
      .select("id")
      .where("id", "=", input.clientId)
      .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
      .executeTakeFirst(),
    serviceIds.length
      ? db.selectFrom("serviceDefinitions").select("id").where("id", "in", serviceIds).execute()
      : Promise.resolve([]),
    input.performedByVolunteerId
      ? db
          .selectFrom("people")
          .select("id")
          .where("id", "=", input.performedByVolunteerId)
          .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
          .executeTakeFirst()
      : Promise.resolve(true),
    input.clientSnapshot?.facilityId
      ? db
          .selectFrom("facilities")
          .select("id")
          .where("id", "=", input.clientSnapshot.facilityId)
          .executeTakeFirst()
      : Promise.resolve(true),
  ]);
  return (
    Boolean(client) && services.length === serviceIds.length && Boolean(runner) && Boolean(facility)
  );
}

async function updatePersonFromSnapshot(
  transaction: VisitTransaction,
  clientId: string,
  snapshot: ClientVisitSnapshot,
  actorId: string,
  incomeBands: IncomeBandSettings,
): Promise<ClientVisitSnapshot | null> {
  const person = await transaction
    .selectFrom("people")
    .select("id")
    .where("id", "=", clientId)
    .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
    .forUpdate()
    .executeTakeFirst();
  if (!person) {
    return null;
  }
  const householdMembers = await updateHouseholdMembers(
    transaction,
    clientId,
    snapshot.householdMembers,
    actorId,
  );
  if (!householdMembers) {
    return null;
  }
  const incomeTotal = snapshot.income.reduce((total, entry) => total + entry.amount, 0);
  const expenseTotal = snapshot.expense.reduce((total, entry) => total + entry.amount, 0);
  const incomeBand = findIncomeBand(incomeTotal, householdMembers.length + 1, incomeBands);
  await transaction
    .updateTable("people")
    .set({
      facilityId: snapshot.facilityId,
      income: jsonb(snapshot.income),
      expense: jsonb(snapshot.expense),
      incomeTotal,
      expenseTotal,
      incomeBand: jsonb(incomeBand),
      referralSource: snapshot.referralSource,
      presentingNeed: snapshot.presentingNeed,
      intakeDate: snapshot.intakeDate,
      foodStampStatus: snapshot.foodStampStatus,
      documentation: jsonb(snapshot.documentation),
      updatedBy: actorId,
      updatedAt: new Date().toISOString(),
    })
    .where("id", "=", clientId)
    .execute();
  return { ...snapshot, incomeBand, householdMembers };
}

async function updateHouseholdMembers(
  transaction: VisitTransaction,
  personId: string,
  submitted: ClientVisitSnapshot["householdMembers"],
  actorId: string,
): Promise<ClientVisitSnapshot["householdMembers"] | null> {
  const existing = await transaction
    .selectFrom("householdMembers")
    .selectAll()
    .where("personId", "=", personId)
    .forUpdate()
    .execute();
  const existingById = new Map(existing.map((member) => [member.id, member]));
  const seenIds = new Set<string>();
  const now = new Date().toISOString();
  const normalized: ClientVisitSnapshot["householdMembers"] = [];
  for (const member of submitted) {
    const current = member.memberId ? existingById.get(member.memberId) : undefined;
    if (member.memberId && (!current || seenIds.has(member.memberId))) {
      return null;
    }
    const memberId = current?.id ?? randomUUID();
    if (current) {
      seenIds.add(current.id);
      await transaction
        .updateTable("householdMembers")
        .set({
          name: member.name,
          dateOfBirth: member.dateOfBirth,
          gender: member.gender,
          raceEthnicity: member.raceEthnicity,
          relation: member.relation,
          active: member.active,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where("id", "=", current.id)
        .execute();
    } else {
      await transaction
        .insertInto("householdMembers")
        .values({
          id: memberId,
          personId,
          name: member.name,
          dateOfBirth: member.dateOfBirth,
          gender: member.gender,
          raceEthnicity: member.raceEthnicity,
          relation: member.relation,
          active: member.active,
          createdBy: actorId,
          createdAt: now,
          updatedBy: actorId,
          updatedAt: now,
        })
        .execute();
    }
    if (member.active) {
      normalized.push({ ...member, memberId, active: true });
    }
  }
  for (const current of existing) {
    if (current.active && !seenIds.has(current.id)) {
      await transaction
        .updateTable("householdMembers")
        .set({ active: false, updatedBy: actorId, updatedAt: now })
        .where("id", "=", current.id)
        .execute();
    }
  }
  return normalized;
}
