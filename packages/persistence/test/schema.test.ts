import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { applicationSchemaSql, createPersistence } from "../src/index.js";

describe("PostgreSQL persistence schema", () => {
  it("maps PostgreSQL DATE and numeric values to API contract types", async () => {
    const persistence = createPersistence("postgres://localhost:5432/pantry");

    try {
      expect(pg.types.getTypeParser(1082)("2026-12-01")).toBe("2026-12-01");
      expect(pg.types.getTypeParser(1700)("2.5")).toBe(2.5);
    } finally {
      await persistence.close();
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
        "clients",
        "facilities",
        "financialSummaries",
        "households",
        "personalAccessTokens",
        "serviceCategories",
        "serviceDefinitions",
        "timeEntries",
        "user",
        "visits",
        "volunteers",
      ]);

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
        "status",
        "updatedBy",
      ]);

      await database.exec(`
        insert into "user" (id, status) values ('user-1', 'active');
        insert into facilities (id, name, services, hours)
        values ('facility-1', 'Pantry', '[]'::jsonb, '{}'::jsonb);
        insert into households (id, "displayName") values ('household-1', 'Sample household');
        insert into clients (id, "householdId", "primaryLanguage")
        values ('client-1', 'household-1', 'en');
      `);

      const foreignKeys = await database.query<{ table_name: string; column_name: string }>(
        `select source.relname as table_name, source_column.attname as column_name
         from pg_constraint constraint_row
         join pg_class source on source.oid = constraint_row.conrelid
         join pg_namespace source_schema on source_schema.oid = source.relnamespace
         join unnest(constraint_row.conkey) with ordinality source_key(attnum, position) on true
         join pg_attribute source_column
           on source_column.attrelid = source.oid and source_column.attnum = source_key.attnum
         where constraint_row.contype = 'f' and source_schema.nspname = 'public'
         order by table_name, column_name`,
      );
      expect(
        foreignKeys.rows.some(
          ({ table_name, column_name }) =>
            table_name === "clients" && column_name === "householdId",
        ),
      ).toBe(true);
    } finally {
      await database.close();
    }
  });
});
