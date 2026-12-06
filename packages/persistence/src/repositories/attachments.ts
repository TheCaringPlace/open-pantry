import type { AttachmentEntityType } from "@thecaringplace/open-pantry-contracts";
import type { Insertable, Kysely, Selectable, Updateable } from "kysely";
import type { PersistenceDatabase } from "../index.js";

export type AttachmentRecord = Selectable<PersistenceDatabase["attachments"]>;

const entityColumns: Record<AttachmentEntityType, "personId" | "visitId"> = {
  person: "personId",
  visit: "visitId",
};

export class AttachmentRepository {
  constructor(private readonly db: Kysely<PersistenceDatabase>) {}

  listByEntity(entityType: AttachmentEntityType, entityId: string) {
    return this.db
      .selectFrom("attachments")
      .selectAll()
      .where(entityColumns[entityType], "=", entityId)
      .orderBy("createdAt", "desc")
      .orderBy("id", "desc")
      .execute();
  }

  getById(id: string) {
    return this.db.selectFrom("attachments").selectAll().where("id", "=", id).executeTakeFirst();
  }

  create(row: Insertable<PersistenceDatabase["attachments"]>) {
    return this.db.insertInto("attachments").values(row).returningAll().executeTakeFirstOrThrow();
  }

  updateMetadata(
    id: string,
    patch: Pick<
      Updateable<PersistenceDatabase["attachments"]>,
      "description" | "tags" | "updatedBy" | "updatedAt"
    >,
  ) {
    return this.db
      .updateTable("attachments")
      .set(patch)
      .where("id", "=", id)
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  delete(id: string) {
    return this.db.deleteFrom("attachments").where("id", "=", id).execute();
  }
}
