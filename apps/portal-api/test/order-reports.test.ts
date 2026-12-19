import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { reportsConfigurationSchema } from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { afterAll, beforeAll, it } from "vitest";
import defaultReports from "../src/reports/default-reports.json" with { type: "json" };
import { connectTestPersistence } from "./support/persistence.js";

const database = new PGlite();
const configuration = reportsConfigurationSchema.parse(defaultReports);
let persistence: Persistence;
let closePersistence: (() => Promise<void>) | undefined;

beforeAll(async () => {
  const connection = await connectTestPersistence(database);
  persistence = connection.persistence;
  closePersistence = connection.close;
  await persistence.migrate();
  await database.exec(`
    INSERT INTO facilities (id, name, timezone, services, hours) VALUES
      ('north', 'Renamed north pantry', 'America/Los_Angeles', '[]', '{}'),
      ('south', 'South pantry', 'UTC', '[]', '{}');
    INSERT INTO people (id, "firstName", "lastName", "facilityId", roles) VALUES
      ('client-1', 'Test', 'Client', 'south', ARRAY['client']),
      ('client-2', 'Other', 'Client', 'south', ARRAY['client']);
    INSERT INTO visits (id, "occurredAt", status, "legacyId", "clientId", "orderDraft") VALUES
      ('open-visit', '2026-06-01T04:30:00Z', 'in_progress', '', 'client-1', NULL),
      ('second-visit', '2026-06-15T12:00:00Z', 'completed', '', 'client-1', NULL),
      ('south-visit', '2026-06-01T04:30:00Z', 'completed', '', 'client-2', NULL),
      ('draft-visit', '2026-06-15T12:00:00Z', 'in_progress', '', 'client-2', '{"input":{"facilityId":"north"}}');
    INSERT INTO "visitAdministrations" ("visitId", position, "serviceId", "serviceName", quantity, "order") VALUES
      ('open-visit', 0, 'food', 'Food', 1, '{
        "facilityId":"north", "facilityName":"North pantry", "form":{"id":"regular","name":"Regular"},
        "products":[{"name":"Apples","category":"Produce","quantity":2},{"name":"Milk","category":"Dairy","quantity":1}],
        "writeIns":[{"name":"Pears","category":"Produce","quantity":2},{"name":"Peaches","category":"Produce","quantity":3}]
      }'),
      ('open-visit', 1, 'referral', 'Referral', 1, NULL),
      ('second-visit', 0, 'food', 'Food', 1, '{
        "facilityId":"north", "facilityName":"North pantry", "form":{"id":"regular","name":"Regular"},
        "products":[{"name":"Apples","category":"Produce","quantity":4}]
      }'),
      ('south-visit', 0, 'food', 'Food', 1, '{
        "facilityId":"south", "facilityName":"South pantry", "products":[{"name":"Apples","category":"Produce","quantity":8}]
      }');
  `);
});

afterAll(async () => {
  await closePersistence?.();
  await database.close();
});

async function reportRows(id: string, filters: { from: string; to: string; facilityId?: string }) {
  const report = configuration.reports.find((definition) => definition.id === id);
  assert.ok(report);
  const { main } = await persistence.executeReportQueries(report.queries, filters);
  assert.ok(main);
  return main;
}

const dateRange = { from: "2026-05-01", to: "2026-07-31" };

it("counts recorded orders independently of visit status and groups by the order's local visit date", async () => {
  const rows = await reportRows("order-activity", dateRange);
  assert.deepEqual(
    rows
      .filter(({ rowType }) => rowType === "monthly")
      .map(({ period, orders, clients }) => [period, orders, clients]),
    [
      ["2026-05", 1, 1],
      ["2026-06", 2, 2],
      ["2026-07", 0, 0],
    ],
  );
  assert.deepEqual(
    rows
      .filter(({ rowType }) => rowType === "location_form")
      .map(({ facilityName, formName, orders, clients }) => [
        facilityName,
        formName,
        orders,
        clients,
      ]),
    [
      ["North pantry", "Regular", 2, 1],
      ["South pantry", "Unrecorded form", 1, 1],
    ],
  );
  const north = await reportRows("order-activity", { ...dateRange, facilityId: "north" });
  assert.deepEqual(
    north.filter(({ rowType }) => rowType === "total"),
    [{ rowType: "total", period: null, facilityName: null, formName: null, orders: 2, clients: 1 }],
  );
});

it("totals recorded products and groups write-ins separately without double-counting orders", async () => {
  const north = await reportRows("products-ordered", { ...dateRange, facilityId: "north" });
  assert.deepEqual(north, [
    { rowType: "product", category: "Dairy", product: "Milk", units: 1, entries: 1, orders: 1 },
    {
      rowType: "product",
      category: "Produce",
      product: "Apples",
      units: 6,
      entries: 2,
      orders: 2,
    },
    { rowType: "write_in", category: "Produce", product: null, units: 5, entries: 2, orders: 1 },
  ]);
  const june = await reportRows("products-ordered", { from: "2026-06-01", to: "2026-06-30" });
  assert.deepEqual(june, [
    {
      rowType: "product",
      category: "Produce",
      product: "Apples",
      units: 12,
      entries: 2,
      orders: 2,
    },
  ]);
});
