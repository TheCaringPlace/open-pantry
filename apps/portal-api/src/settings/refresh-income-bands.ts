import { findIncomeBand, type IncomeBandSettings } from "@thecaringplace/open-pantry-contracts";
import { jsonb, type Persistence } from "@thecaringplace/open-pantry-persistence";
import { sql } from "kysely";

export async function refreshIncomeBands(
  db: Persistence["db"],
  actorId: string,
  settings: IncomeBandSettings,
): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction().execute(async (transaction) => {
    const people = await transaction
      .selectFrom("people")
      .select([
        "id",
        "incomeTotal",
        sql<number>`1 + (select count(*) filter (where hm.active)::int from "householdMembers" hm where hm."personId" = people.id)`.as(
          "householdSize",
        ),
      ])
      .execute();
    for (const person of people) {
      await transaction
        .updateTable("people")
        .set({
          incomeBand: jsonb(findIncomeBand(person.incomeTotal, person.householdSize, settings)),
          updatedBy: actorId,
          updatedAt: now,
        })
        .where("id", "=", person.id)
        .execute();
    }
  });
}
