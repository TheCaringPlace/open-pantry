import type { NoteEntityType } from "@thecaringplace/open-pantry-contracts";
import type { PersistenceDatabase } from "../index.js";
import type { Kysely, Insertable } from "kysely";

type Database = Kysely<PersistenceDatabase>;
type NoteEntityColumn = "personId" | "visitId" | "campaignId" | "donationId";

const entityColumns: Record<NoteEntityType, NoteEntityColumn> = {
  person: "personId",
  visit: "visitId",
  campaign: "campaignId",
  donation: "donationId",
};

export class NoteRepository {
  constructor(private readonly db: Database) {}

  listByEntity(entityType: NoteEntityType, entityId: string) {
    return this.db
      .selectFrom("notes")
      .selectAll()
      .where(entityColumns[entityType], "=", entityId)
      .orderBy("createdAt", "desc")
      .orderBy("id", "desc")
      .execute();
  }
  getById(id: string) {
    return this.db.selectFrom("notes").selectAll().where("id", "=", id).executeTakeFirst();
  }
  create(row: Insertable<PersistenceDatabase["notes"]>) {
    return this.db.insertInto("notes").values(row).returningAll().executeTakeFirstOrThrow();
  }
  update(id: string, patch: { note: string; updatedBy: string; updatedAt: string }) {
    return this.db
      .updateTable("notes")
      .set(patch)
      .where("id", "=", id)
      .returningAll()
      .executeTakeFirstOrThrow();
  }
  delete(id: string) {
    return this.db.deleteFrom("notes").where("id", "=", id).execute();
  }
}
