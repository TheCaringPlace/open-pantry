import type { AdvancedFilter } from "@thecaringplace/open-pantry-contracts";
import type { PersistenceDatabase } from "../index.js";
import { advancedFilterCondition, searchPattern } from "../query-helpers.js";
import { sql, type Kysely, type Insertable, type Updateable } from "kysely";

type Database = Kysely<PersistenceDatabase>;
const filterFields = new Set([
  "id",
  "personId",
  "campaignId",
  "date",
  "amount",
  "type",
  "customFields",
  "createdBy",
  "createdAt",
  "updatedBy",
  "updatedAt",
]);

export class DonationRepository {
  constructor(private readonly db: Database) {}

  async list(options: {
    campaignId?: string | undefined;
    personId?: string | undefined;
    cursor?: string | null | undefined;
    search?: string | null | undefined;
    pageSize: number;
    filters?: AdvancedFilter[] | undefined;
  }) {
    let query = this.db
      .selectFrom("donations")
      .innerJoin("people", "people.id", "donations.personId")
      .leftJoin("campaigns", "campaigns.id", "donations.campaignId")
      .selectAll("donations")
      .select([
        sql<string>`concat_ws(' ', people."firstName", people."middleName", people."lastName")`.as(
          "personName",
        ),
        sql<string | null>`campaigns.name`.as("campaignName"),
      ])
      .orderBy("donations.id")
      .limit(options.pageSize + 1);
    if (options.cursor) {
      query = query.where("donations.id", ">", options.cursor);
    }
    if (options.campaignId) {
      query = query.where("donations.campaignId", "=", options.campaignId);
    }
    if (options.personId) {
      query = query.where("donations.personId", "=", options.personId);
    }
    if (options.search) {
      const pattern = searchPattern(options.search);
      query = query.where((eb) =>
        eb.or([
          eb("people.firstName", "ilike", pattern),
          eb("people.lastName", "ilike", pattern),
          eb("campaigns.name", "ilike", pattern),
          eb("donations.type", "ilike", pattern),
        ]),
      );
    }
    for (const filter of options.filters ?? []) {
      query = query.where(advancedFilterCondition("donations", filter, filterFields));
    }
    return query.execute();
  }
  getById(id: string) {
    return this.db.selectFrom("donations").selectAll().where("id", "=", id).executeTakeFirst();
  }
  getByIdWithDonor(id: string) {
    return this.db
      .selectFrom("donations")
      .innerJoin("people", "people.id", "donations.personId")
      .select([
        "donations.date",
        "donations.amount",
        "people.firstName",
        "people.middleName",
        "people.lastName",
      ])
      .where("donations.id", "=", id)
      .executeTakeFirst();
  }
  existsForPerson(personId: string) {
    return this.db
      .selectFrom("donations")
      .select("id")
      .where("personId", "=", personId)
      .executeTakeFirst();
  }
  create(row: Insertable<PersistenceDatabase["donations"]>) {
    return this.db.insertInto("donations").values(row).execute();
  }
  update(id: string, patch: Updateable<PersistenceDatabase["donations"]>) {
    return this.db
      .updateTable("donations")
      .set(patch)
      .where("id", "=", id)
      .returningAll()
      .executeTakeFirst();
  }
  delete(id: string) {
    return this.db.deleteFrom("donations").where("id", "=", id).executeTakeFirst();
  }
}
