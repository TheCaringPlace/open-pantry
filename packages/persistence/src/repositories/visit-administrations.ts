import type { Visit, VisitOrder } from "@thecaringplace/open-pantry-contracts";
import { sql, type Transaction } from "kysely";
import type { PersistenceDatabase } from "../index.js";
import { jsonb } from "../sql.js";

type Administration = Visit["administrations"][number];

export function visitAdministrations(visitId: string) {
  return sql<Administration[]>`coalesce((
    select jsonb_agg(
      (to_jsonb(a) - array['visitId', 'position', 'order'])
        - case when a.comments is null then array['comments'] else array[]::text[] end
      order by a.position
    )
    from "visitAdministrations" a where a."visitId" = ${sql.ref(visitId)}
  ), '[]'::jsonb)`;
}

export function completedVisitOrder(visitId: string) {
  return sql<VisitOrder | null>`(
    select a."order" from "visitAdministrations" a
    where a."visitId" = ${sql.ref(visitId)} and a."order" is not null
  )`;
}

export async function insertVisitAdministrations(
  transaction: Transaction<PersistenceDatabase>,
  visitId: string,
  administrations: Administration[],
  startPosition = 0,
  completedOrder?: { index: number; order: VisitOrder },
) {
  if (!administrations.length) {
    return;
  }
  await transaction
    .insertInto("visitAdministrations")
    .values(
      administrations.map((item, index) => ({
        ...item,
        visitId,
        position: startPosition + index,
        comments: item.comments ?? null,
        order: completedOrder?.index === index ? jsonb(completedOrder.order) : null,
      })),
    )
    .execute();
}
