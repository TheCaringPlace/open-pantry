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
        ('client-a', 'Alice', '["client", "volunteer"]'::jsonb, '["en", "es"]'::jsonb, '{"preferred_name":"Allie","score":12,"joined":"2022-01-15","createdAt":"2023-01-15T00:00:00.000Z"}'::jsonb, '{"photoId":true}'::jsonb),
        ('client-b', 'Bob', '["client"]'::jsonb, '["fr"]'::jsonb, '{"preferred_name":"Robert","score":4,"joined":"2024-06-30","createdAt":"2024-06-30T00:00:00.000Z"}'::jsonb, '{"photoId":false}'::jsonb),
        ('client-c', 'Mallory', '["client"]'::jsonb, '["en"]'::jsonb, '{"preferred_name":"Mal","score":"not-a-number","joined":"2025-01-01","createdAt":"2025-01-01T00:00:00.000Z"}'::jsonb, '{"photoId":false}'::jsonb)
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

  it("compares numeric and ISO date fields", async () => {
    const notTwelve = await findIds({
      field: "customFields.score",
      operator: "notEquals",
      value: "12",
      valueType: "number",
    });
    const higherScore = await findIds({
      field: "customFields.score",
      operator: "greaterThan",
      value: "10",
      valueType: "number",
    });
    const atMostFour = await findIds({
      field: "customFields.score",
      operator: "lessThanOrEqual",
      value: "4",
      valueType: "number",
    });
    const afterDate = await findIds({
      field: "customFields.joined",
      operator: "greaterThan",
      value: "2023-01-01",
      valueType: "date",
    });
    const onOrBeforeDate = await findIds({
      field: "customFields.joined",
      operator: "lessThanOrEqual",
      value: "2022-01-15",
      valueType: "date",
    });
    const afterDateTime = await findIds({
      field: "customFields.createdAt",
      operator: "greaterThan",
      value: "2023-12-31T23:59:59.999Z",
      valueType: "datetime",
    });

    assert.deepEqual(notTwelve, ["client-b"]);
    assert.deepEqual(higherScore, ["client-a"]);
    assert.deepEqual(atMostFour, ["client-b"]);
    assert.deepEqual(afterDate, ["client-b", "client-c"]);
    assert.deepEqual(onOrBeforeDate, ["client-a"]);
    assert.deepEqual(afterDateTime, ["client-b", "client-c"]);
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
