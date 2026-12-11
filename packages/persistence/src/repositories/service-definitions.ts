import type { AdvancedFilter, PaginationCursor } from "@thecaringplace/open-pantry-contracts";
import { sql, type Insertable, type Kysely, type Updateable } from "kysely";
import type { PersistenceDatabase } from "../index.js";
import {
  advancedFilterCondition,
  searchPattern,
  sortableCursorCondition,
  sortableFieldExpression,
  sortableValueExpression,
} from "../query-helpers.js";

type Database = Kysely<PersistenceDatabase>;
const serviceFields = new Set([
  "id",
  "name",
  "categoryId",
  "active",
  "createdBy",
  "createdAt",
  "updatedBy",
  "updatedAt",
]);
const serviceSortFields = new Set(["name", "active"]);

export class ServiceDefinitionRepository {
  constructor(private readonly db: Database) {}

  listActive() {
    return this.db
      .selectFrom("serviceDefinitions")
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
    const sortValue =
      sortBy === "categoryName"
        ? sortableValueExpression(sql<string | null>`${sql.ref("category.name")}`, sortType)
        : sortableFieldExpression(
            "serviceDefinitions",
            sortBy,
            sortType,
            serviceSortFields,
            new Set(),
          );
    let query = this.db
      .selectFrom("serviceDefinitions")
      .leftJoin("serviceCategories as category", "category.id", "serviceDefinitions.categoryId")
      .selectAll("serviceDefinitions")
      .select(sortValue.as("sortValue"))
      .orderBy(sql<boolean>`(${sortValue} is null)`, "asc")
      .orderBy(sortValue, sortDirection)
      .orderBy("serviceDefinitions.id", "asc")
      .limit(options.pageSize + 1);
    if (options.search) {
      query = query.where("serviceDefinitions.name", "ilike", searchPattern(options.search));
    }
    if (options.cursor) {
      query = query.where(
        sortableCursorCondition(
          "serviceDefinitions",
          sortValue,
          options.cursor,
          sortDirection,
          sortType,
        ),
      );
    }
    for (const filter of options.filters ?? []) {
      query = query.where(advancedFilterCondition("serviceDefinitions", filter, serviceFields));
    }
    return query.execute();
  }

  getById(id: string) {
    return this.db
      .selectFrom("serviceDefinitions")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirst();
  }

  create(row: Insertable<PersistenceDatabase["serviceDefinitions"]>) {
    return this.db.insertInto("serviceDefinitions").values(row).execute();
  }

  update(id: string, patch: Updateable<PersistenceDatabase["serviceDefinitions"]>) {
    return this.db
      .updateTable("serviceDefinitions")
      .set(patch)
      .where("id", "=", id)
      .returningAll()
      .executeTakeFirst();
  }

  delete(id: string) {
    return this.db.deleteFrom("serviceDefinitions").where("id", "=", id).executeTakeFirst();
  }

  listNames(ids: string[]) {
    if (!ids.length) {
      return Promise.resolve([]);
    }
    return this.db
      .selectFrom("serviceDefinitions")
      .select(["id", "name"])
      .where("id", "in", ids)
      .execute();
  }

  listForCategories(categoryIds: string[]) {
    return this.db
      .selectFrom("serviceDefinitions")
      .select(["id", "categoryId"])
      .where("categoryId", "in", categoryIds)
      .execute();
  }

  listWithCategories(serviceIds: string[]) {
    return this.db
      .selectFrom("serviceDefinitions as service")
      .innerJoin("serviceCategories as category", "category.id", "service.categoryId")
      .select([
        "service.id as serviceId",
        "service.name as serviceName",
        "category.id as categoryId",
        "category.name as categoryName",
        "category.times",
        "category.per",
        "category.periodUnit",
      ])
      .where("service.id", "in", serviceIds)
      .execute();
  }
}
