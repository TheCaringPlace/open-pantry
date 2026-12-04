import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { Kysely, sql } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import type { AdvancedFilter } from "@thecaringplace/open-pantry-contracts";
import type { PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import { advancedFilterCondition } from "@thecaringplace/open-pantry-api-common/http/pagination.js";

describe("advanced filters", () => {
  let pglite: PGlite;
  let db: Kysely<PersistenceDatabase>;
  const allowedFields = new Set([
    "id",
    "firstName",
    "roles",
    "languages",
    "customFields",
    "requirements",
  ]);

  beforeAll(async () => {
    pglite = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(pglite) });
    await db.schema
      .createTable("people")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("firstName", "text", (column) => column.notNull())
      .addColumn("roles", "jsonb", (column) => column.notNull())
      .addColumn("languages", "jsonb", (column) => column.notNull())
      .addColumn("customFields", "jsonb", (column) => column.notNull())
      .addColumn("requirements", "jsonb", (column) => column.notNull())
      .execute();
    await sql`
      insert into people (id, "firstName", roles, languages, "customFields", requirements)
      values
        ('client-a', 'Alice', '["client", "volunteer"]'::jsonb, '["en", "es"]'::jsonb, '{"preferred_name":"Allie"}'::jsonb, '{"photoId":true}'::jsonb),
        ('client-b', 'Bob', '["client"]'::jsonb, '["fr"]'::jsonb, '{"preferred_name":"Robert"}'::jsonb, '{"photoId":false}'::jsonb)
    `.execute(db);
  });

  afterAll(async () => {
    await db.destroy();
  });

  it("filters scalar, array, custom, and nested fields safely", async () => {
    const scalar = await findIds({ field: "firstName", operator: "contains", value: "lic" });
    const array = await findIds({ field: "languages", operator: "equals", value: "es" });
    const role = await findIds({ field: "roles", operator: "equals", value: "volunteer" });
    const custom = await findIds({
      field: "customFields.preferred_name",
      operator: "equals",
      value: "Allie",
    });
    const nested = await findIds({
      field: "requirements.photoId",
      operator: "equals",
      value: "true",
    });
    const unknown = await findIds({ field: "notAField", operator: "contains", value: "Alice" });

    assert.deepEqual(scalar, ["client-a"]);
    assert.deepEqual(array, ["client-a"]);
    assert.deepEqual(role, ["client-a"]);
    assert.deepEqual(custom, ["client-a"]);
    assert.deepEqual(nested, ["client-a"]);
    assert.deepEqual(unknown, []);
  });

  async function findIds(filter: AdvancedFilter): Promise<string[]> {
    const rows = await db
      .selectFrom("people")
      .select("id")
      .where(advancedFilterCondition("people", filter, allowedFields))
      .orderBy("id")
      .execute();
    return rows.map(({ id }) => id);
  }
});
