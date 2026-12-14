import type { Kysely } from "kysely";
import type { PersistenceDatabase } from "../index.js";

type Database = Kysely<PersistenceDatabase>;

export class VolunteerBadgeRepository {
  constructor(private readonly db: Database) {}

  getVolunteer(personId: string) {
    return this.db
      .selectFrom("people")
      .select(["id", "roles"])
      .where("id", "=", personId)
      .executeTakeFirst();
  }
  getActive(personId: string) {
    return this.db
      .selectFrom("volunteerBadges")
      .select(["createdAt", "tokenCiphertext"])
      .where("personId", "=", personId)
      .where("revokedAt", "is", null)
      .executeTakeFirst();
  }
  findActiveByTokenHash(tokenHash: string) {
    return this.db
      .selectFrom("volunteerBadges")
      .innerJoin("people", "people.id", "volunteerBadges.personId")
      .select(["people.id", "people.firstName", "people.lastName", "people.status", "people.roles"])
      .where("volunteerBadges.tokenHash", "=", tokenHash)
      .where("volunteerBadges.revokedAt", "is", null)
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
        .select(["id", "roles", "status"])
        .where("id", "=", personId)
        .forUpdate()
        .executeTakeFirst();
      if (!person?.roles.includes("volunteer") || person.status !== "active") {
        return false;
      }
      await transaction
        .updateTable("volunteerBadges")
        .set({ revokedAt: now })
        .where("personId", "=", person.id)
        .where("revokedAt", "is", null)
        .execute();
      await transaction
        .insertInto("volunteerBadges")
        .values({ ...badge, personId: person.id, createdAt: now, revokedAt: null })
        .execute();
      return true;
    });
  }
  revoke(personId: string, now: string) {
    return this.db
      .updateTable("volunteerBadges")
      .set({ revokedAt: now })
      .where("personId", "=", personId)
      .where("revokedAt", "is", null)
      .execute();
  }
}
