import type { Persistence } from "@thecaringplace/open-pantry-persistence";

export function getCampaignById(db: Persistence["db"], id: string) {
  return db.selectFrom("campaigns").select(["id", "name"]).where("id", "=", id).executeTakeFirst();
}

export function getDonationByIdWithDonor(db: Persistence["db"], id: string) {
  return db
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
