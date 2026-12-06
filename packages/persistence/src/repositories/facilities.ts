import type { AdvancedFilter } from "@thecaringplace/open-pantry-contracts";
import type { Insertable, Kysely, Updateable } from "kysely";
import type { PersistenceDatabase } from "../index.js";
import { advancedFilterCondition, paginationConditions } from "../query-helpers.js";
import { jsonb } from "../sql.js";

type Database = Kysely<PersistenceDatabase>;
const facilityFields = new Set([
  "id",
  "name",
  "active",
  "timezone",
  "hours",
  "services",
  "createdBy",
  "createdAt",
  "updatedBy",
  "updatedAt",
]);

export class FacilityRepository {
  constructor(private readonly db: Database) {}

  getById(id: string) {
    return this.db.selectFrom("facilities").selectAll().where("id", "=", id).executeTakeFirst();
  }

  getActiveById(id: string) {
    return this.db
      .selectFrom("facilities")
      .select(["id", "name", "timezone", "hours"])
      .where("id", "=", id)
      .where("active", "=", true)
      .executeTakeFirst();
  }

  listActive() {
    return this.db
      .selectFrom("facilities")
      .select(["id", "name"])
      .where("active", "=", true)
      .orderBy("name")
      .execute();
  }

  async list(options: {
    cursor?: string | null | undefined;
    search?: string | null | undefined;
    pageSize: number;
    filters?: AdvancedFilter[] | undefined;
  }) {
    let query = this.db
      .selectFrom("facilities")
      .selectAll()
      .orderBy("id")
      .limit(options.pageSize + 1);
    for (const condition of paginationConditions(options)) {
      query = query.where(condition);
    }
    for (const filter of options.filters ?? []) {
      query = query.where(advancedFilterCondition("facilities", filter, facilityFields));
    }
    return query.execute();
  }

  create(row: Insertable<PersistenceDatabase["facilities"]>) {
    const stored = {
      ...row,
      ...(row.services === undefined ? {} : { services: jsonb(row.services) }),
    };
    return this.db.insertInto("facilities").values(stored).execute();
  }

  update(id: string, patch: Updateable<PersistenceDatabase["facilities"]>) {
    const stored = {
      ...patch,
      ...(patch.services === undefined ? {} : { services: jsonb(patch.services) }),
    };
    return this.db
      .updateTable("facilities")
      .set(stored)
      .where("id", "=", id)
      .returningAll()
      .executeTakeFirst();
  }

  delete(id: string) {
    return this.db.deleteFrom("facilities").where("id", "=", id).executeTakeFirst();
  }

  getActive(id: string) {
    return this.db
      .selectFrom("facilities")
      .selectAll()
      .where("id", "=", id)
      .where("active", "=", true)
      .executeTakeFirst();
  }

  getActiveDetails(id: string) {
    return this.db
      .selectFrom("facilities")
      .select(["id", "name", "timezone", "hours"])
      .where("id", "=", id)
      .where("active", "=", true)
      .executeTakeFirst();
  }
}
