import { sql, type Kysely } from "kysely";

export const visitAdministrationsSql = `
lock table visits in access exclusive mode;

do $$
begin
  if to_regclass('"visitAdministrations"') is null and not exists (
    select 1 from pg_attribute
    where attrelid = 'visits'::regclass and attname = 'administrations'
      and atttypid = 'jsonb'::regtype and not attisdropped
  ) then
    raise exception 'Cannot migrate visits: neither legacy administrations nor visitAdministrations exists';
  end if;
end $$;

create table if not exists "visitAdministrations" (
  "visitId" text not null references visits (id) on delete cascade,
  position integer not null check (position >= 0),
  "serviceId" text not null,
  "serviceName" text not null,
  quantity double precision not null,
  comments text,
  "customFields" jsonb not null default '{}'::jsonb,
  "order" jsonb,
  primary key ("visitId", position)
);
create unique index if not exists visit_administrations_one_order_idx
  on "visitAdministrations" ("visitId") where "order" is not null;
create index if not exists visit_administrations_order_actor_idx
  on "visitAdministrations" (("order"->>'createdBy')) where "order" is not null;

do $$
begin
  -- Also validate the expected columns when adopting an already upgraded database.
  perform "visitId", position, "serviceId", "serviceName", quantity, comments, "customFields", "order"
  from "visitAdministrations" where false;
  if exists (
    select 1 from pg_attribute
    where attrelid = 'visits'::regclass and attname = 'administrations' and not attisdropped
  ) then
    insert into "visitAdministrations"
      ("visitId", position, "serviceId", "serviceName", quantity, comments, "customFields")
    select v.id, entry.ordinality - 1, entry.value->>'serviceId', entry.value->>'serviceName',
      (entry.value->>'quantity')::double precision, entry.value->>'comments',
      coalesce(nullif(entry.value->'customFields', 'null'::jsonb), '{}'::jsonb)
    from visits v
    cross join lateral jsonb_array_elements(v.administrations) with ordinality as entry(value, ordinality);
    alter table visits drop column administrations;
  end if;
end $$;

-- Historical order payloads are not backfilled. Drafts are still visit-level workflow state.
alter table visits drop column if exists "order";
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql.raw(visitAdministrationsSql).execute(db);
}
