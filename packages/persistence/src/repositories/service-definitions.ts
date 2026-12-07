import type { AdvancedFilter } from "@thecaringplace/open-pantry-contracts";
import type { Insertable, Kysely, Updateable } from "kysely";
import type { PersistenceDatabase } from "../index.js";
import { advancedFilterCondition, paginationConditions } from "../query-helpers.js";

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
    cursor?: string | null | undefined;
    search?: string | null | undefined;
    pageSize: number;
    filters?: AdvancedFilter[] | undefined;
  }) {
    let query = this.db
      .selectFrom("serviceDefinitions")
      .selectAll()
      .orderBy("id")
      .limit(options.pageSize + 1);
    for (const condition of paginationConditions(options)) {
      query = query.where(condition);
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
