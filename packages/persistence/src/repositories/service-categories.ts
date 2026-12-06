import type { AdvancedFilter } from "@thecaringplace/open-pantry-contracts";
import type { Insertable, Kysely, Updateable } from "kysely";
import type { PersistenceDatabase } from "../index.js";
import { advancedFilterCondition, paginationConditions } from "../query-helpers.js";

type Database = Kysely<PersistenceDatabase>;
const categoryFields = new Set([
  "id",
  "name",
  "times",
  "per",
  "periodUnit",
  "createdBy",
  "createdAt",
  "updatedBy",
  "updatedAt",
]);

export class ServiceCategoryRepository {
  constructor(private readonly db: Database) {}

  async list(options: {
    cursor?: string | null | undefined;
    search?: string | null | undefined;
    pageSize: number;
    filters?: AdvancedFilter[] | undefined;
  }) {
    let query = this.db
      .selectFrom("serviceCategories")
      .selectAll()
      .orderBy("id")
      .limit(options.pageSize + 1);
    for (const condition of paginationConditions(options)) {
      query = query.where(condition);
    }
    for (const filter of options.filters ?? []) {
      query = query.where(advancedFilterCondition("serviceCategories", filter, categoryFields));
    }
    return query.execute();
  }

  getById(id: string) {
    return this.db
      .selectFrom("serviceCategories")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirst();
  }

  create(row: Insertable<PersistenceDatabase["serviceCategories"]>) {
    return this.db.insertInto("serviceCategories").values(row).execute();
  }

  update(id: string, patch: Updateable<PersistenceDatabase["serviceCategories"]>) {
    return this.db
      .updateTable("serviceCategories")
      .set(patch)
      .where("id", "=", id)
      .returningAll()
      .executeTakeFirst();
  }

  delete(id: string) {
    return this.db.deleteFrom("serviceCategories").where("id", "=", id).executeTakeFirst();
  }
}
