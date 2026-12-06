import { sql, type RawBuilder } from "kysely";

/** Encode a value as JSONB in SQL instead of letting node-postgres treat arrays as PG arrays. */
export function jsonb<T>(value: T): RawBuilder<T> {
  return sql`${JSON.stringify(value)}::jsonb`;
}
