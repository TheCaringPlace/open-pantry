import { sql, type Kysely } from "kysely";

export async function up<Database>(db: Kysely<Database>): Promise<void> {
  // There is no existing product inventory to assign to facilities.
  await sql`
    alter table products add column "facilityId" text not null references facilities (id);
    drop index products_name_idx;
    create unique index products_facility_name_idx on products ("facilityId", lower(name));
  `.execute(db);
}
