import type { Insertable, Kysely, Updateable } from "kysely";
import type { PersistenceDatabase } from "../index.js";
import { paginationConditions } from "../query-helpers.js";

type Database = Kysely<PersistenceDatabase>;

export class CampaignRepository {
  constructor(private readonly db: Database) {}

  async list(options: { cursor?: string | null; search?: string | null; pageSize: number }) {
    let query = this.db
      .selectFrom("campaigns")
      .selectAll()
      .orderBy("id")
      .limit(options.pageSize + 1);
    for (const condition of paginationConditions(options)) {
      query = query.where(condition);
    }
    return query.execute();
  }

  getById(id: string) {
    return this.db.selectFrom("campaigns").selectAll().where("id", "=", id).executeTakeFirst();
  }

  getNameById(id: string) {
    return this.db
      .selectFrom("campaigns")
      .select(["id", "name"])
      .where("id", "=", id)
      .executeTakeFirst();
  }

  exists(id: string) {
    return this.db.selectFrom("campaigns").select("id").where("id", "=", id).executeTakeFirst();
  }

  create(row: Insertable<PersistenceDatabase["campaigns"]>) {
    return this.db.insertInto("campaigns").values(row).execute();
  }

  update(id: string, patch: Updateable<PersistenceDatabase["campaigns"]>) {
    return this.db
      .updateTable("campaigns")
      .set(patch)
      .where("id", "=", id)
      .returningAll()
      .executeTakeFirst();
  }

  delete(id: string) {
    return this.db.deleteFrom("campaigns").where("id", "=", id).executeTakeFirst();
  }
}
