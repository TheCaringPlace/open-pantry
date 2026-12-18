import { sql, type Kysely } from "kysely";

export const baselineSql = `
create table if not exists "user" (
  id text primary key,
  status text,
  "colorMode" text not null default 'system',
  "recentItems" jsonb not null default '[]'::jsonb,
  "customFields" jsonb not null default '{}'::jsonb,
  "createdBy" text,
  "updatedBy" text
);

alter table "user" add column if not exists "recentItems" jsonb not null default '[]'::jsonb;

create table if not exists facilities (
  id text primary key,
  name text not null,
  address1 text,
  address2 text,
  city text,
  region text,
  "postalCode" text,
  active boolean not null default true,
  email text,
  phone text,
  timezone text not null default 'America/New_York',
  services jsonb not null,
  hours jsonb not null,
  "customFields" jsonb not null default '{}'::jsonb,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key,
  "categoryId" uuid not null,
  name text not null,
  status text not null check (status in ('available', 'low_stock', 'on_hand', 'unavailable')),
  quantity integer check (quantity between 0 and 100000),
  revision uuid not null,
  check ((status = 'on_hand') = (quantity is not null))
);

create index if not exists products_category_idx on products ("categoryId");
create unique index if not exists products_name_idx on products (lower(name));

create table if not exists "serviceCategories" (
  id text primary key,
  name text not null,
  times integer not null default 1,
  per integer not null default 2,
  "periodUnit" text not null default 'week',
  requirements jsonb not null,
  "customFields" jsonb not null default '{}'::jsonb,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now()
);

create table if not exists "serviceDefinitions" (
  id text primary key,
  name text not null,
  description text not null default '',
  "categoryId" text not null references "serviceCategories" (id) on delete restrict,
  active boolean not null,
  "customFields" jsonb not null default '{}'::jsonb,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now()
);

create table if not exists people (
  id text primary key,
  "firstName" text,
  "middleName" text default '',
  "lastName" text,
  birthday date,
  address1 text,
  address2 text,
  city text,
  region text,
  "postalCode" text,
  email text,
  phone text,
  "alternatePhone" text,
  roles text[] not null default '{}',
  gender text,
  "raceEthnicity" text,
  "maritalStatus" text,
  "facilityId" text references facilities (id) on delete set null,
  "legacyId" text,
  "idType" text,
  "idJurisdiction" text,
  "idNumber" text,
  income jsonb not null default '[]'::jsonb,
  expense jsonb not null default '[]'::jsonb,
  "incomeTotal" numeric not null default 0,
  "incomeBand" jsonb,
  "expenseTotal" numeric not null default 0,
  "referralSource" text,
  "presentingNeed" text,
  "intakeDate" date,
  "foodStampStatus" text,
  documentation jsonb not null default '[]'::jsonb,
  status text,
  "userId" text references "user" (id) on delete set null,
  "customFields" jsonb not null default '{}'::jsonb,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now(),
  "birthdayMonth" integer,
  "birthdayDay" integer,
  check (roles <@ array['client', 'volunteer', 'donor']::text[])
);

alter table people drop constraint if exists people_roles_check;
alter table people add constraint people_roles_check
  check (roles <@ array['client', 'volunteer', 'donor']::text[]);

create table if not exists campaigns (
  id text primary key,
  name text not null,
  description text not null default '',
  "startDate" date,
  "endDate" date,
  target integer not null check (target >= 0),
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now(),
  constraint campaigns_date_range_check
    check ("startDate" is null or "endDate" is null or "endDate" >= "startDate")
);

create table if not exists donations (
  id text primary key,
  "personId" text not null references people (id) on delete restrict,
  "campaignId" text references campaigns (id) on delete set null,
  date date not null,
  amount numeric not null check (amount >= 0),
  type text not null,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now()
);

create index if not exists donations_personId_idx on donations ("personId");
create index if not exists donations_campaignId_idx on donations ("campaignId");
create index if not exists donations_date_idx on donations (date);

update people
set roles = array_append(roles, 'donor')
where exists (select 1 from donations where donations."personId" = people.id)
  and not ('donor' = any(roles));

create table if not exists "householdMembers" (
  id text primary key,
  "personId" text not null references people (id) on delete cascade,
  name text not null,
  "dateOfBirth" date,
  gender text,
  "raceEthnicity" text,
  relation text,
  active boolean not null default true,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now()
);

create table if not exists "volunteerBadges" (
  id text primary key,
  "personId" text not null references people (id) on delete cascade,
  "tokenHash" text not null unique,
  "createdAt" timestamptz not null default now(),
  "revokedAt" timestamptz
);

-- Pre-encryption badges were test data and have no recoverable barcode.
alter table "volunteerBadges" add column if not exists "tokenCiphertext" text;
delete from "volunteerBadges" where "tokenCiphertext" is null;
alter table "volunteerBadges" alter column "tokenCiphertext" set not null;

create unique index if not exists "volunteerBadges_active_person_unique"
  on "volunteerBadges" ("personId") where "revokedAt" is null;

create index if not exists "volunteerBadges_personId_idx"
  on "volunteerBadges" ("personId");

create table if not exists "clientBadges" (
  id text primary key,
  "personId" text not null references people (id) on delete cascade,
  "tokenHash" text not null unique,
  "createdAt" timestamptz not null default now(),
  "revokedAt" timestamptz
);

alter table "clientBadges" add column if not exists "tokenCiphertext" text;
delete from "clientBadges" where "tokenCiphertext" is null;
alter table "clientBadges" alter column "tokenCiphertext" set not null;

create unique index if not exists "clientBadges_active_person_unique"
  on "clientBadges" ("personId") where "revokedAt" is null;

create index if not exists "clientBadges_personId_idx"
  on "clientBadges" ("personId");

create index if not exists "householdMembers_personId_idx"
  on "householdMembers" ("personId");

create unique index if not exists people_userId_unique
  on people ("userId") where "userId" is not null;

create index if not exists people_updatedAt_asc_id_idx
  on people ("updatedAt", id);
create index if not exists people_updatedAt_desc_id_idx
  on people ("updatedAt" desc, id);
create index if not exists people_lastName_asc_id_idx
  on people ("lastName" asc nulls last, id);
create index if not exists people_lastName_desc_id_idx
  on people ("lastName" desc nulls first, id);
create index if not exists people_lastName_firstName_id_idx
  on people ("lastName" asc nulls last, "firstName" asc nulls last, id);
create index if not exists people_roles_gin_idx on people using gin (roles);

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_trgm') then
    execute 'create extension if not exists pg_trgm';
    execute 'create index if not exists people_search_trigram_idx on people using gin (
      "firstName" gin_trgm_ops,
      "middleName" gin_trgm_ops,
      "lastName" gin_trgm_ops,
      "legacyId" gin_trgm_ops,
      email gin_trgm_ops,
      phone gin_trgm_ops
    )';
  end if;
end $$;

create table if not exists "timeEntries" (
  id text primary key,
  "personId" text not null references people (id) on delete restrict,
  "clockedInAt" timestamptz not null,
  "clockedOutAt" timestamptz,
  "autoClockOutAt" timestamptz,
  "facilityId" text not null references facilities (id) on delete restrict,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now(),
  "loggedTime" numeric not null
);

create index if not exists "timeEntries_personId_idx"
  on "timeEntries" ("personId");
create index if not exists "timeEntries_clockedOutAt_id_idx"
  on "timeEntries" ("clockedOutAt" desc, id desc);
create index if not exists "timeEntries_personId_clockedOutAt_id_idx"
  on "timeEntries" ("personId", "clockedOutAt" desc, id desc);
create index if not exists "timeEntries_open_personId_clockedInAt_idx"
  on "timeEntries" ("personId", "clockedInAt" desc)
  where "clockedOutAt" is null;
create index if not exists "timeEntries_completed_clockedInAt_idx"
  on "timeEntries" ("clockedInAt") where "clockedOutAt" is not null;
create index if not exists "timeEntries_due_autoClockOutAt_idx"
  on "timeEntries" ("autoClockOutAt")
  where "clockedOutAt" is null and "autoClockOutAt" is not null;

create table if not exists visits (
  id text primary key,
  "occurredAt" timestamptz not null,
  "performedByVolunteerId" text references people (id) on delete set null,
  status text not null,
  "legacyId" text not null,
  "clientId" text not null references people (id) on delete restrict,
  administrations jsonb not null,
  "order" jsonb,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now(),
  "customFields" jsonb not null default '{}'::jsonb,
  "clientSnapshot" jsonb
);

alter table visits add column if not exists "orderDraft" jsonb;

create index if not exists visits_order_draft_actor_idx on visits (("orderDraft"->>'actorId'), "createdAt" desc, id)
  where "orderDraft" is not null and status = 'in_progress';

create index if not exists visits_clientId_idx on visits ("clientId");
create index if not exists visits_occurredAt_id_idx on visits ("occurredAt" desc, id);
create index if not exists visits_occurredAt_asc_id_idx on visits ("occurredAt", id);
create index if not exists visits_createdAt_id_idx on visits ("createdAt" desc, id);
create index if not exists visits_createdAt_asc_id_idx on visits ("createdAt", id);
create index if not exists visits_status_id_idx on visits (status, id);
create index if not exists visits_status_desc_id_idx on visits (status desc, id);

create table if not exists notes (
  id text primary key,
  note text not null,
  "personId" text references people (id) on delete cascade,
  "visitId" text references visits (id) on delete cascade,
  "campaignId" text references campaigns (id) on delete cascade,
  "donationId" text references donations (id) on delete cascade,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now(),
  constraint notes_entity_association_check check (
    ("personId" is not null)::int +
    ("visitId" is not null)::int +
    ("campaignId" is not null)::int +
    ("donationId" is not null)::int = 1
  )
);

create index if not exists notes_personId_createdAt_idx
  on notes ("personId", "createdAt" desc);
create index if not exists notes_visitId_createdAt_idx
  on notes ("visitId", "createdAt" desc);
create index if not exists notes_campaignId_createdAt_idx
  on notes ("campaignId", "createdAt" desc);
create index if not exists notes_donationId_createdAt_idx
  on notes ("donationId", "createdAt" desc);

create table if not exists attachments (
  id text primary key,
  "originalName" text not null,
  "storageName" text not null unique,
  "contentType" text not null,
  "sizeBytes" integer not null check ("sizeBytes" > 0),
  description text not null default '',
  tags text[] not null default '{}',
  "personId" text references people (id) on delete cascade,
  "visitId" text references visits (id) on delete cascade,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now(),
  constraint attachments_entity_association_check check (
    ("personId" is not null)::int + ("visitId" is not null)::int = 1
  )
);

create index if not exists attachments_personId_createdAt_idx
  on attachments ("personId", "createdAt" desc);
create index if not exists attachments_visitId_createdAt_idx
  on attachments ("visitId", "createdAt" desc);

create table if not exists "personalAccessTokens" (
  id text primary key,
  "userId" text not null references "user" (id) on delete cascade,
  name text not null,
  "tokenHash" text not null unique,
  "createdAt" timestamptz not null default now(),
  "expiresAt" timestamptz not null,
  "lastUsedAt" timestamptz,
  "revokedAt" timestamptz
);

create index if not exists "personalAccessTokens_userId_idx"
  on "personalAccessTokens" ("userId");

drop view if exists clients;
drop view if exists volunteers;

create table if not exists "financialSummaries" (
  year integer not null check (year between 1900 and 9999),
  month integer not null check (month between 0 and 12),
  type text not null check (type in ('income', 'expense')),
  category text not null,
  name text not null,
  value numeric not null check (value >= 0),
  primary key (year, month, type, category, name)
);

`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql.raw(baselineSql).execute(db);
}
