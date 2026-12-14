import { PGlite } from "@electric-sql/pglite";
import { types } from "pg";
import { describe, expect, it } from "vitest";
import { applicationSchemaSql, createPersistence } from "../src/index.js";

describe("PostgreSQL persistence schema", () => {
  it("maps PostgreSQL DATE and numeric values to API contract types", async () => {
    const persistence = createPersistence("postgres://localhost:5432/pantry");

    try {
      expect(types.getTypeParser(types.builtins.DATE)("2026-12-01")).toBe("2026-12-01");
      expect(types.getTypeParser(types.builtins.NUMERIC)("2.5")).toBe(2.5);
    } finally {
      await persistence.close();
    }
  });

  it("removes hash-only test badges during upgrade and preserves encrypted badges on rerun", async () => {
    const database = new PGlite();

    try {
      await database.exec(applicationSchemaSql);
      await database.exec(`
        alter table "volunteerBadges" drop column "tokenCiphertext";
        alter table "clientBadges" drop column "tokenCiphertext";
        insert into people (id, roles) values ('person-1', array['client', 'volunteer']);
        insert into "volunteerBadges" (id, "personId", "tokenHash")
          values ('old-volunteer', 'person-1', 'old-volunteer-hash');
        insert into "clientBadges" (id, "personId", "tokenHash")
          values ('old-client', 'person-1', 'old-client-hash');
      `);

      await database.exec(applicationSchemaSql);
      await database.exec(`
        insert into "volunteerBadges" (id, "personId", "tokenHash", "tokenCiphertext")
          values ('new-volunteer', 'person-1', 'new-volunteer-hash', 'volunteer-ciphertext');
        insert into "clientBadges" (id, "personId", "tokenHash", "tokenCiphertext")
          values ('new-client', 'person-1', 'new-client-hash', 'client-ciphertext');
      `);
      await database.exec(applicationSchemaSql);

      const { rows } = await database.query(`
        select id, "tokenCiphertext" from "clientBadges"
        union all
        select id, "tokenCiphertext" from "volunteerBadges"
        order by id
      `);
      expect(rows).toEqual([
        { id: "new-client", tokenCiphertext: "client-ciphertext" },
        { id: "new-volunteer", tokenCiphertext: "volunteer-ciphertext" },
      ]);
    } finally {
      await database.close();
    }
  });

  it("creates the application schema idempotently on a fresh database", async () => {
    const database = new PGlite();

    try {
      await database.exec(applicationSchemaSql);
      await database.exec(applicationSchemaSql);

      const tables = await database.query<{ table_name: string }>(
        `select table_name
         from information_schema.tables
         where table_schema = 'public' and table_type = 'BASE TABLE'
         order by table_name`,
      );
      expect(tables.rows.map(({ table_name }) => table_name)).toEqual([
        "attachments",
        "campaigns",
        "clientBadges",
        "donations",
        "facilities",
        "financialSummaries",
        "householdMembers",
        "notes",
        "people",
        "personalAccessTokens",
        "serviceCategories",
        "serviceDefinitions",
        "timeEntries",
        "user",
        "visits",
        "volunteerBadges",
      ]);

      const performanceIndexes = await database.query<{ indexname: string }>(`
        select indexname
        from pg_indexes
        where schemaname = 'public'
          and indexname in (
            'timeEntries_personId_idx',
            'timeEntries_clockedOutAt_id_idx',
            'timeEntries_completed_clockedInAt_idx',
            'timeEntries_due_autoClockOutAt_idx',
            'timeEntries_open_personId_clockedInAt_idx',
            'timeEntries_personId_clockedOutAt_id_idx',
            'people_lastname_asc_id_idx',
            'people_lastname_desc_id_idx',
            'people_lastname_firstname_id_idx',
            'people_roles_gin_idx',
            'people_updatedat_asc_id_idx',
            'people_updatedat_desc_id_idx',
            'visits_clientid_idx',
            'visits_createdat_asc_id_idx',
            'visits_createdat_id_idx',
            'visits_occurredat_asc_id_idx',
            'visits_occurredat_id_idx',
            'visits_status_desc_id_idx',
            'visits_status_id_idx'
          )
        order by indexname
      `);
      expect(performanceIndexes.rows.map(({ indexname }) => indexname)).toEqual([
        "people_lastname_asc_id_idx",
        "people_lastname_desc_id_idx",
        "people_lastname_firstname_id_idx",
        "people_roles_gin_idx",
        "people_updatedat_asc_id_idx",
        "people_updatedat_desc_id_idx",
        "timeEntries_clockedOutAt_id_idx",
        "timeEntries_completed_clockedInAt_idx",
        "timeEntries_due_autoClockOutAt_idx",
        "timeEntries_open_personId_clockedInAt_idx",
        "timeEntries_personId_clockedOutAt_id_idx",
        "timeEntries_personId_idx",
        "visits_clientid_idx",
        "visits_createdat_asc_id_idx",
        "visits_createdat_id_idx",
        "visits_occurredat_asc_id_idx",
        "visits_occurredat_id_idx",
        "visits_status_desc_id_idx",
        "visits_status_id_idx",
      ]);

      const campaignColumns = await database.query<{ column_name: string }>(
        `select column_name
         from information_schema.columns
         where table_schema = 'public' and table_name = 'campaigns'`,
      );
      expect(campaignColumns.rows.map(({ column_name }) => column_name)).not.toContain("ownerId");
      expect(campaignColumns.rows.map(({ column_name }) => column_name)).not.toContain("channels");
      expect(campaignColumns.rows.map(({ column_name }) => column_name)).not.toContain("audience");

      const views = await database.query<{ table_name: string }>(
        `select table_name
         from information_schema.views
         where table_schema = 'public'
         order by table_name`,
      );
      expect(views.rows).toEqual([]);

      const userColumns = await database.query<{ column_name: string }>(
        `select column_name
         from information_schema.columns
         where table_schema = 'public' and table_name = 'user'
         order by column_name`,
      );
      expect(userColumns.rows.map(({ column_name }) => column_name)).toEqual([
        "colorMode",
        "createdBy",
        "customFields",
        "id",
        "recentItems",
        "status",
        "updatedBy",
      ]);

      await database.exec(`
        insert into "user" (id, status) values ('user-1', 'active');
        insert into facilities (id, name, services, hours)
        values ('facility-1', 'Pantry', '[]'::jsonb, '{}'::jsonb);
        insert into people (id, roles) values ('client-1', array['client']);
        insert into "householdMembers" (id, "personId", name)
          values ('member-1', 'client-1', 'Sample household member');
        insert into people (id, roles, status)
          values ('volunteer-1', array['volunteer'], 'active');
        insert into campaigns (id, name, "startDate", "endDate", target)
          values ('campaign-1', 'Holiday drive', '2026-12-01', '2026-12-31', 100);
        insert into donations (id, "personId", "campaignId", date, amount, type)
          values ('donation-1', 'client-1', 'campaign-1', '2026-12-01', 25, 'cash');
        insert into campaigns (id, name, target)
          values ('campaign-2', 'Ongoing drive', 0);
        insert into "timeEntries" (id, "personId", "clockedInAt", "facilityId", "loggedTime")
          values ('time-entry-1', 'volunteer-1', now(), 'facility-1', 1.5);
        insert into visits (
          id, "occurredAt", "performedByVolunteerId", status, "legacyId", "clientId", administrations
        ) values (
          'visit-1', now(), 'volunteer-1', 'complete', 'legacy-1', 'client-1', '[]'::jsonb
        );
        insert into notes (id, note, "personId") values ('person-note-1', 'Person note', 'client-1');
        insert into notes (id, note, "visitId") values ('visit-note-1', 'Visit note', 'visit-1');
        insert into notes (id, note, "campaignId") values ('campaign-note-1', 'Campaign note', 'campaign-1');
        insert into notes (id, note, "donationId") values ('donation-note-1', 'Donation note', 'donation-1');
      `);

      const person = await database.query<{ roles: string[] }>(
        `select roles from people where id = 'client-1'`,
      );
      expect(person.rows[0]?.roles).toEqual(["client"]);

      const foreignKeys = await database.query<{
        table_name: string;
        column_name: string;
        referenced_table: string;
      }>(
        `select source.relname as table_name, source_column.attname as column_name
                , target.relname as referenced_table
         from pg_constraint constraint_row
         join pg_class source on source.oid = constraint_row.conrelid
         join pg_class target on target.oid = constraint_row.confrelid
         join pg_namespace source_schema on source_schema.oid = source.relnamespace
         join unnest(constraint_row.conkey) with ordinality source_key(attnum, position) on true
         join pg_attribute source_column
           on source_column.attrelid = source.oid and source_column.attnum = source_key.attnum
         where constraint_row.contype = 'f' and source_schema.nspname = 'public'
         order by table_name, column_name`,
      );
      expect(
        foreignKeys.rows.some(
          ({ table_name, column_name, referenced_table }) =>
            table_name === "householdMembers" &&
            column_name === "personId" &&
            referenced_table === "people",
        ),
      ).toBe(true);
      const historyForeignKeys = foreignKeys.rows.filter(
        ({ table_name, column_name }) =>
          (table_name === "timeEntries" && column_name === "personId") ||
          (table_name === "visits" && ["clientId", "performedByVolunteerId"].includes(column_name)),
      );
      expect(historyForeignKeys).toHaveLength(3);
      expect(
        historyForeignKeys.every(({ referenced_table }) => referenced_table === "people"),
      ).toBe(true);
      const historyRows = await database.query<{ visits: number; timeEntries: number }>(`
        select
          (select count(*)::int from visits where "clientId" = 'client-1') as visits,
          (select count(*)::int from "timeEntries" where "personId" = 'volunteer-1') as "timeEntries"
      `);
      expect(historyRows.rows).toEqual([{ visits: 1, timeEntries: 1 }]);
      const notes = await database.query<{ id: string; note: string }>(
        `select id, note from notes order by id`,
      );
      expect(notes.rows).toEqual([
        { id: "campaign-note-1", note: "Campaign note" },
        { id: "donation-note-1", note: "Donation note" },
        { id: "person-note-1", note: "Person note" },
        { id: "visit-note-1", note: "Visit note" },
      ]);
      await expect(
        database.exec(`insert into notes (id, note) values ('unattached-note', 'Invalid')`),
      ).rejects.toThrow();
      await database.exec(`delete from visits where id = 'visit-1'`);
      const visitNotes = await database.query<{ count: number }>(
        `select count(*)::int as count from notes where "visitId" = 'visit-1'`,
      );
      expect(visitNotes.rows[0]?.count).toBe(0);
      await database.exec(`delete from campaigns where id = 'campaign-1'`);
      const campaignNotes = await database.query<{ count: number }>(
        `select count(*)::int as count from notes where "campaignId" = 'campaign-1'`,
      );
      expect(campaignNotes.rows[0]?.count).toBe(0);
      await database.exec(`delete from donations where id = 'donation-1'`);
      const donationNotes = await database.query<{ count: number }>(
        `select count(*)::int as count from notes where "donationId" = 'donation-1'`,
      );
      expect(donationNotes.rows[0]?.count).toBe(0);
    } finally {
      await database.close();
    }
  });
});
