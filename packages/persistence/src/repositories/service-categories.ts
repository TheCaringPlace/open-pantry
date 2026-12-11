import type { AdvancedFilter, PaginationCursor } from "@thecaringplace/open-pantry-contracts";
import { sql, type Insertable, type Kysely, type Updateable } from "kysely";
import type { PersistenceDatabase } from "../index.js";
import {
  advancedFilterCondition,
  searchPattern,
  sortableCursorCondition,
  sortableFieldExpression,
} from "../query-helpers.js";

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
const categoryJsonFields = new Set(["requirements", "customFields"]);

export class ServiceCategoryRepository {
  constructor(private readonly db: Database) {}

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
      "serviceCategories",
      sortBy,
      sortType,
      categoryFields,
      categoryJsonFields,
    );
    let query = this.db
      .selectFrom("serviceCategories")
      .selectAll()
      .select(sortValue.as("sortValue"))
      .orderBy(sql<boolean>`(${sortValue} is null)`, "asc")
      .orderBy(sortValue, sortDirection)
      .orderBy("serviceCategories.id", "asc")
      .limit(options.pageSize + 1);
    if (options.search) {
      query = query.where("serviceCategories.name", "ilike", searchPattern(options.search));
    }
    if (options.cursor) {
      query = query.where(
        sortableCursorCondition(
          "serviceCategories",
          sortValue,
          options.cursor,
          sortDirection,
          sortType,
        ),
      );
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
