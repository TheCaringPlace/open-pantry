import { sql, type Kysely } from "kysely";
import type { PersistenceDatabase } from "../index.js";

type Database = Kysely<PersistenceDatabase>;

export class ClientBadgeRepository {
  constructor(private readonly db: Database) {}

  getClient(personId: string) {
    return this.db
      .selectFrom("people")
      .select("id")
      .where("id", "=", personId)
      .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
      .executeTakeFirst();
  }

  getActive(personId: string) {
    return this.db
      .selectFrom("clientBadges")
      .select(["createdAt", "tokenCiphertext"])
      .where("personId", "=", personId)
      .where("revokedAt", "is", null)
      .executeTakeFirst();
  }

  findActiveByTokenHash(tokenHash: string) {
    return this.db
      .selectFrom("clientBadges")
      .innerJoin("people", "people.id", "clientBadges.personId")
      .select([
        "people.id",
        "people.firstName",
        "people.middleName",
        "people.lastName",
        "people.roles",
      ])
      .where("clientBadges.tokenHash", "=", tokenHash)
      .where("clientBadges.revokedAt", "is", null)
      .executeTakeFirst();
  }

  issue(
    personId: string,
    badge: { id: string; tokenHash: string; tokenCiphertext: string },
    now: string,
  ) {
    return this.db.transaction().execute(async (transaction) => {
      const person = await transaction
        .selectFrom("people")
        .select(["id", "roles"])
        .where("id", "=", personId)
        .forUpdate()
        .executeTakeFirst();
      if (!person?.roles.includes("client")) {
        return false;
      }

      await transaction
        .updateTable("clientBadges")
        .set({ revokedAt: now })
        .where("personId", "=", person.id)
        .where("revokedAt", "is", null)
        .execute();
      await transaction
        .insertInto("clientBadges")
        .values({ ...badge, personId: person.id, createdAt: now, revokedAt: null })
        .execute();
      return true;
    });
  }

  revoke(personId: string, now: string) {
    return this.db.transaction().execute(async (transaction) => {
      const person = await transaction
        .selectFrom("people")
        .select(["id", "roles"])
        .where("id", "=", personId)
        .forUpdate()
        .executeTakeFirst();
      if (!person?.roles.includes("client")) {
        return false;
      }
      await transaction
        .updateTable("clientBadges")
        .set({ revokedAt: now })
        .where("personId", "=", person.id)
        .where("revokedAt", "is", null)
        .execute();
      return true;
    });
  }
}
