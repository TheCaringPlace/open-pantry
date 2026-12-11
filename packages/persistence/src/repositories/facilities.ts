import type { AdvancedFilter, PaginationCursor } from "@thecaringplace/open-pantry-contracts";
import type { Insertable, Kysely, Updateable } from "kysely";
import type { PersistenceDatabase } from "../index.js";
import {
  advancedFilterCondition,
  searchPattern,
  sortableCursorCondition,
  sortableFieldExpression,
} from "../query-helpers.js";
import { sql } from "kysely";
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
const facilityJsonFields = new Set(["services", "hours", "customFields"]);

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
    cursor?: PaginationCursor | null | undefined;
    search?: string | null | undefined;
    pageSize: number;
    filters?: AdvancedFilter[] | undefined;
    sortBy?: string | undefined;
    sortDirection?: "asc" | "desc" | undefined;
    sortType?: "text" | "number" | undefined;
  }) {
    const sortBy = options.sortBy ?? "name";
    const sortDirection = options.sortDirection ?? "asc";
    const sortType = options.sortType ?? "text";
    const sortValue = sortableFieldExpression(
      "facilities",
      sortBy,
      sortType,
      facilityFields,
      facilityJsonFields,
    );
    let query = this.db
      .selectFrom("facilities")
      .selectAll()
      .select(sortValue.as("sortValue"))
      .orderBy(sql<boolean>`(${sortValue} is null)`, "asc")
      .orderBy(sortValue, sortDirection)
      .orderBy("facilities.id", "asc")
      .limit(options.pageSize + 1);
    if (options.search) {
      query = query.where("facilities.name", "ilike", searchPattern(options.search));
    }
    if (options.cursor) {
      query = query.where(
        sortableCursorCondition("facilities", sortValue, options.cursor, sortDirection, sortType),
      );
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
}
