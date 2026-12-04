/** Initial PostgreSQL schema for a new local Pantry database. */
export const applicationSchemaSql = `
create table if not exists "user" (
  id text primary key,
  status text,
  "colorMode" text not null default 'system',
  "customFields" jsonb not null default '{}'::jsonb,
  "createdBy" text,
  "updatedBy" text
);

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

create table if not exists households (
  id text primary key,
  "displayName" text not null,
  homeless boolean not null default false,
  address1 text,
  address2 text,
  city text,
  region text,
  "postalCode" text,
  "totalIndividuals" integer not null default 1,
  county text,
  phone text,
  income jsonb not null default '[]'::jsonb,
  expense jsonb not null default '[]'::jsonb,
  "customFields" jsonb not null default '{}'::jsonb,
  "incomeTotal" numeric not null default 0,
  "incomeBand" jsonb,
  "expenseTotal" numeric not null default 0,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now()
);

create table if not exists "serviceCategories" (
  id text primary key,
  name text not null,
  times integer not null default 1,
  per integer not null default 2,
  "periodUnit" text not null default 'week',
  "recordBy" text not null default 'household',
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
  roles text[] not null default '{}',
  gender text,
  "nationalityRace" text,
  "maritalStatus" text,
  veteran boolean not null default false,
  disabled boolean not null default false,
  "householdId" text references households (id) on delete restrict,
  "facilityId" text references facilities (id) on delete set null,
  "legacyId" text,
  "okToText" boolean not null default false,
  "primaryLanguage" text,
  "emergencyContactName" text,
  "emergencyContactPhone" text,
  status text,
  languages jsonb not null default '[]'::jsonb,
  "userId" text references "user" (id) on delete set null,
  "customFields" jsonb not null default '{}'::jsonb,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now(),
  "birthdayMonth" integer,
  "birthdayDay" integer,
  check (roles <@ array['client', 'volunteer']::text[])
);

create unique index if not exists people_userId_unique
  on people ("userId") where "userId" is not null;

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

create table if not exists visits (
  id text primary key,
  "occurredAt" timestamptz not null,
  "performedByVolunteerId" text references people (id) on delete set null,
  status text not null,
  "legacyId" text not null,
  "clientId" text not null references people (id) on delete restrict,
  administrations jsonb not null,
  "createdBy" text,
  "createdAt" timestamptz not null default now(),
  "updatedBy" text,
  "updatedAt" timestamptz not null default now(),
  "customFields" jsonb not null default '{}'::jsonb
);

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
