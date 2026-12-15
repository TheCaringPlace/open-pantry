import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { Kysely } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import type { Persistence, PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { registerFacilityRoutes } from "@thecaringplace/open-pantry-portal-api/facilities/routes.js";
import { registerServiceDefinitionRoutes } from "@thecaringplace/open-pantry-portal-api/services/routes.js";
import { registerCampaignRoutes } from "@thecaringplace/open-pantry-portal-api/campaigns/routes.js";
import { registerDonationRoutes } from "@thecaringplace/open-pantry-portal-api/donations/routes.js";
import { registerFieldDefinitionRoutes } from "@thecaringplace/open-pantry-portal-api/forms/routes.js";
import { connectTestPersistence } from "./support/persistence.js";

const now = "2026-12-01T10:00:00.000Z";
const facilityHours = {
  monday: { open: null, close: null },
  tuesday: { open: null, close: null },
  wednesday: { open: null, close: null },
  thursday: { open: null, close: null },
  friday: { open: null, close: null },
  saturday: { open: null, close: null },
  sunday: { open: null, close: null },
};
const facilityBody = {
  name: "New Pantry",
  address1: null,
  address2: null,
  city: null,
  region: null,
  postalCode: null,
  active: true,
  email: null,
  phone: null,
  timezone: "America/New_York",
  services: [],
  hours: facilityHours,
  customFields: {},
};
const serviceBody = {
  name: "New service",
  description: "",
  categoryId: "category-1",
  active: true,
  customFields: {},
};
const categoryBody = {
  name: "New category",
  times: 1,
  per: 2,
  periodUnit: "week" as const,
  requirements: {},
  customFields: {},
};
const campaignBody = {
  name: "Community food drive",
  description: "A seasonal campaign.",
  startDate: "2026-12-01",
  endDate: "2026-12-31",
  target: 250,
};

describe("operations API access", () => {
  let pglite: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settings: SettingsStore;
  let settingsDirectory: string;
  let currentRole = "viewer";
  let persistence: Persistence;
  let closePersistence: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    pglite = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(pglite) });
    await db.schema
      .createTable("facilities")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .addColumn("address1", "text")
      .addColumn("address2", "text")
      .addColumn("city", "text")
      .addColumn("region", "text")
      .addColumn("postalCode", "text")
      .addColumn("active", "boolean", (column) => column.notNull())
      .addColumn("email", "text")
      .addColumn("phone", "text")
      .addColumn("timezone", "text", (column) => column.notNull())
      .addColumn("services", "jsonb", (column) => column.notNull())
      .addColumn("hours", "jsonb", (column) => column.notNull())
      .addColumn("customFields", "jsonb", (column) => column.notNull())
      .addColumn("createdBy", "text")
      .addColumn("createdAt", "text", (column) => column.notNull())
      .addColumn("updatedBy", "text")
      .addColumn("updatedAt", "text", (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("serviceCategories")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .addColumn("times", "integer", (column) => column.notNull())
      .addColumn("per", "integer", (column) => column.notNull())
      .addColumn("periodUnit", "text", (column) => column.notNull())
      .addColumn("requirements", "jsonb", (column) => column.notNull())
      .addColumn("customFields", "jsonb", (column) => column.notNull())
      .addColumn("createdBy", "text")
      .addColumn("createdAt", "text", (column) => column.notNull())
      .addColumn("updatedBy", "text")
      .addColumn("updatedAt", "text", (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("serviceDefinitions")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .addColumn("description", "text", (column) => column.notNull())
      .addColumn("categoryId", "text", (column) => column.notNull())
      .addColumn("active", "boolean", (column) => column.notNull())
      .addColumn("customFields", "jsonb", (column) => column.notNull())
      .addColumn("createdBy", "text")
      .addColumn("createdAt", "text", (column) => column.notNull())
      .addColumn("updatedBy", "text")
      .addColumn("updatedAt", "text", (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("campaigns")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .addColumn("description", "text", (column) => column.notNull())
      .addColumn("startDate", "date", (column) => column.notNull())
      .addColumn("endDate", "date", (column) => column.notNull())
      .addColumn("target", "integer", (column) => column.notNull())
      .addColumn("createdBy", "text")
      .addColumn("createdAt", "timestamptz", (column) => column.notNull())
      .addColumn("updatedBy", "text")
      .addColumn("updatedAt", "timestamptz", (column) => column.notNull())
      .execute();
    await pglite.exec(`
      create table people (
        id text primary key,
        "firstName" text,
        "middleName" text,
        "lastName" text,
        roles text[] not null default '{}'
      );
      create table donations (
        id text primary key,
        "personId" text not null references people(id) on delete restrict,
        "campaignId" text references campaigns(id) on delete set null,
        date date not null,
        amount numeric not null check (amount >= 0),
        type text not null,
        "createdBy" text,
        "createdAt" timestamptz not null,
        "updatedBy" text,
        "updatedAt" timestamptz not null
      );
      insert into people (id, "firstName", "lastName", roles)
      values ('person-1', 'Avery', 'Donor', array['donor']::text[]);
    `);

    await db
      .insertInto("facilities")
      .values({
        id: "facility-1",
        ...facilityBody,
        createdBy: null,
        createdAt: now,
        updatedBy: null,
        updatedAt: now,
      })
      .execute();
    await db
      .insertInto("serviceCategories")
      .values({
        id: "category-1",
        ...categoryBody,
        createdBy: null,
        createdAt: now,
        updatedBy: null,
        updatedAt: now,
      })
      .execute();
    await db
      .insertInto("serviceDefinitions")
      .values({
        id: "service-1",
        ...serviceBody,
        createdBy: null,
        createdAt: now,
        updatedBy: null,
        updatedAt: now,
      })
      .execute();

    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: { id: "user-1", name: "Test User", email: "test@example.com" },
        }),
      },
    };
    // The test auth only implements the admin-session surface used by these routes.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const connected = await connectTestPersistence(pglite, async () => ({
      role: currentRole,
      colorMode: "system",
      emailVerified: true,
      status: "active",
    }));
    persistence = connected.persistence;
    closePersistence = connected.close;

    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-operations-access-test-"));
    settings = new SettingsStore(settingsDirectory);
    await settings.initialize();
    await settings.writeRoleAccess({
      roles: [
        { id: "volunteer", label: "Volunteer", permissions: [] },
        { id: "viewer", label: "Viewer", permissions: ["readContent"] },
        { id: "writer", label: "Writer", permissions: ["writeContent"] },
        { id: "operator", label: "Operator", permissions: ["manageOperations"] },
        { id: "fundraiser", label: "Fundraiser", permissions: ["manageFundraising"] },
      ],
    });

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerFacilityRoutes(app, auth, persistence, settings);
    registerServiceDefinitionRoutes(app, auth, persistence, settings);
    registerCampaignRoutes(app, auth, persistence, settings);
    registerDonationRoutes(app, auth, persistence, settings);
    registerFieldDefinitionRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await closePersistence?.();
    await db.destroy();
    await rm(settingsDirectory, { recursive: true, force: true });
  });

  it("allows readContent and manageOperations to read operations resources", async () => {
    const readRoutes = [
      "/facilities",
      "/facilities/facility-1",
      "/services",
      "/services/service-1",
      "/service-categories",
    ];
    for (const role of ["viewer", "writer", "operator"]) {
      currentRole = role;
      for (const url of readRoutes) {
        const response = await app.inject(url);
        assert.equal(response.statusCode, 200, `${role} GET ${url}: ${response.body}`);
      }
    }
    currentRole = "volunteer";
    assert.equal((await app.inject("/facilities")).statusCode, 403);
  });

  it("denies every facility, service, and category mutation without manageOperations", async () => {
    const mutations = [
      { method: "POST", url: "/facilities", payload: facilityBody },
      { method: "PATCH", url: "/facilities/facility-1", payload: { name: "Updated" } },
      { method: "DELETE", url: "/facilities/facility-1" },
      { method: "POST", url: "/facilities/facility-1/time-tracker-code" },
      { method: "POST", url: "/services", payload: serviceBody },
      { method: "PATCH", url: "/services/service-1", payload: { name: "Updated" } },
      { method: "DELETE", url: "/services/service-1" },
      { method: "POST", url: "/service-categories", payload: categoryBody },
      {
        method: "PATCH",
        url: "/service-categories/category-1",
        payload: { name: "Updated" },
      },
      { method: "DELETE", url: "/service-categories/category-1" },
    ] as const;

    for (const role of ["viewer", "writer", "volunteer"]) {
      currentRole = role;
      for (const mutation of mutations) {
        const response = await app.inject({ ...mutation });
        assert.equal(
          response.statusCode,
          403,
          `${role} ${mutation.method} ${mutation.url}: ${response.body}`,
        );
      }
    }
  });

  it("requires fundraising access for campaign and donation resources", async () => {
    const mutations = [
      { method: "POST", url: "/campaigns", payload: campaignBody },
      { method: "PATCH", url: "/campaigns/campaign-1", payload: { name: "Updated" } },
      { method: "DELETE", url: "/campaigns/campaign-1" },
      {
        method: "POST",
        url: "/donations",
        payload: {
          personId: "person-1",
          campaignId: null,
          date: "2026-12-02",
          amount: 0,
          type: "Car",
        },
      },
    ] as const;

    for (const role of ["viewer", "writer", "operator", "volunteer"]) {
      currentRole = role;
      for (const url of ["/campaigns", "/donations"]) {
        assert.equal((await app.inject({ url })).statusCode, 403, `${role} GET ${url}`);
      }
      for (const mutation of mutations) {
        const response = await app.inject({ ...mutation });
        assert.equal(
          response.statusCode,
          403,
          `${role} ${mutation.method} ${mutation.url}: ${response.body}`,
        );
      }
    }
  });

  it("allows fundraising users to manage campaigns and donations using standard field options", async () => {
    currentRole = "fundraiser";

    const forms = await app.inject({ url: "/forms" });
    assert.equal(forms.statusCode, 200, forms.body);
    assert.deepEqual(
      forms
        .json<{
          forms: {
            donation: { fields: { key: string; options: { label: string; value: string }[] }[] };
          };
        }>()
        .forms.donation.fields.find(({ key }) => key === "type")?.options,
      [
        { label: "Car", value: "Car" },
        { label: "Clothing", value: "Clothing" },
        { label: "Food", value: "Food" },
        { label: "Furniture", value: "Furniture" },
        { label: "Household", value: "Household" },
        { label: "Money", value: "Money" },
        { label: "Other", value: "Other" },
        { label: "School supplies", value: "School supplies" },
      ],
    );
    assert.equal(
      (
        await app.inject({
          method: "PUT",
          url: "/forms/configuration",
          payload: { forms: [] },
        })
      ).statusCode,
      403,
    );

    const campaign = await app.inject({ method: "POST", url: "/campaigns", payload: campaignBody });
    assert.equal(campaign.statusCode, 201, campaign.body);
    const campaignId = campaign.json<{ id: string }>().id;

    const donationBody = {
      personId: "person-1",
      campaignId,
      date: "2026-12-02",
      amount: 0,
      type: "Car",
    };
    const donation = await app.inject({ method: "POST", url: "/donations", payload: donationBody });
    assert.equal(donation.statusCode, 201, donation.body);
    const donationId = donation.json<{ id: string }>().id;
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/donations",
          payload: { ...donationBody, campaignId: null },
        })
      ).statusCode,
      201,
    );
    const list = await app.inject({ url: "/donations" });
    assert.equal(list.statusCode, 200, list.body);
    assert.equal(list.json<{ items: unknown[] }>().items.length, 2);
    const campaignDonations = await app.inject({ url: `/donations?campaignId=${campaignId}` });
    assert.equal(campaignDonations.statusCode, 200, campaignDonations.body);
    const linkedDonations = campaignDonations.json<{
      items: { id: string; campaignName: string | null }[];
    }>().items;
    assert.equal(linkedDonations.length, 1);
    assert.equal(linkedDonations[0]?.id, donationId);
    assert.equal(linkedDonations[0]?.campaignName, campaignBody.name);
    const personDonations = await app.inject({ url: "/donations?personId=person-1" });
    assert.equal(personDonations.statusCode, 200, personDonations.body);
    assert.equal(personDonations.json<{ items: unknown[] }>().items.length, 2);
    assert.equal(
      list.json<{ items: { personName: string; campaignName: string | null }[] }>().items[0]
        ?.personName,
      "Avery Donor",
    );

    const updated = await app.inject({
      method: "PATCH",
      url: `/donations/${donationId}`,
      payload: { amount: 25.5 },
    });
    assert.equal(updated.statusCode, 200, updated.body);
    assert.equal(updated.json<{ amount: number }>().amount, 25.5);
    const amountFilters = encodeURIComponent(
      JSON.stringify([
        { field: "amount", operator: "greaterThan", value: "1", valueType: "number" },
      ]),
    );
    const amountFilteredDonations = await app.inject({
      url: `/donations?filters=${amountFilters}`,
    });
    assert.equal(amountFilteredDonations.statusCode, 200, amountFilteredDonations.body);
    assert.deepEqual(
      amountFilteredDonations.json<{ items: { id: string }[] }>().items.map(({ id }) => id),
      [donationId],
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/donations",
          payload: { ...donationBody, type: "Inactive" },
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/donations",
          payload: { ...donationBody, personId: "missing-person" },
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/donations",
          payload: { ...donationBody, personId: "facility-1" },
        })
      ).statusCode,
      400,
    );
    currentRole = "admin";
    assert.equal((await app.inject({ url: "/forms/configuration" })).statusCode, 200);
    const emptyTypeOptions = await app.inject({
      method: "PUT",
      url: "/forms/configuration",
      payload: {
        forms: [
          {
            entityType: "donation",
            overrides: [{ key: "type", options: [] }],
            customFields: [],
          },
        ],
      },
    });
    assert.equal(emptyTypeOptions.statusCode, 400, emptyTypeOptions.body);
    assert.equal(
      (
        await app.inject({
          method: "PUT",
          url: "/forms/configuration",
          payload: {
            forms: [
              {
                entityType: "donation",
                overrides: [
                  { key: "type", options: [{ label: "Monthly gift", value: "monthly_gift" }] },
                ],
                customFields: [],
              },
            ],
          },
        })
      ).statusCode,
      200,
    );
    currentRole = "fundraiser";
    const configuredForms = await app.inject({ url: "/forms" });
    assert.equal(configuredForms.statusCode, 200, configuredForms.body);
    assert.deepEqual(
      configuredForms
        .json<{
          forms: {
            donation: { fields: { key: string; options: { label: string; value: string }[] }[] };
          };
        }>()
        .forms.donation.fields.find(({ key }) => key === "type")?.options,
      [{ label: "Monthly gift", value: "monthly_gift" }],
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/donations",
          payload: { ...donationBody, type: "monthly_gift" },
        })
      ).statusCode,
      201,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/donations",
          payload: donationBody,
        })
      ).statusCode,
      400,
    );
    const historicalDonationUpdate = await app.inject({
      method: "PATCH",
      url: `/donations/${donationId}`,
      payload: { amount: 30 },
    });
    assert.equal(historicalDonationUpdate.statusCode, 200, historicalDonationUpdate.body);
    assert.equal(historicalDonationUpdate.json<{ type: string }>().type, "Car");
    assert.equal(
      (await app.inject({ method: "DELETE", url: `/donations/${donationId}` })).statusCode,
      204,
    );
  });

  it.each(["23503", "23001"])(
    "returns a conflict when facility deletion fails with %s",
    async (code) => {
      currentRole = "operator";
      const deleteFacility = vi.spyOn(persistence.facilityRepository, "delete");
      deleteFacility.mockRejectedValueOnce(
        Object.assign(new Error("Facility is referenced"), { code }),
      );

      try {
        const response = await app.inject({ method: "DELETE", url: "/facilities/facility-1" });
        assert.equal(response.statusCode, 409, response.body);
        assert.equal(
          response.json<{ detail: string }>().detail,
          "The facility is still referenced by existing records.",
        );
      } finally {
        deleteFacility.mockRestore();
      }
    },
  );

  it("allows manageOperations to create, update, delete, and generate setup codes", async () => {
    currentRole = "operator";

    const facility = await app.inject({
      method: "POST",
      url: "/facilities",
      payload: facilityBody,
    });
    assert.equal(facility.statusCode, 201, facility.body);
    const facilityId = facility.json<{ id: string }>().id;
    assert.equal(
      (
        await app.inject({
          method: "PATCH",
          url: `/facilities/${facilityId}`,
          payload: { name: "Updated Pantry" },
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: `/facilities/${facilityId}/time-tracker-code`,
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await app.inject({ method: "DELETE", url: `/facilities/${facilityId}` })).statusCode,
      204,
    );

    const category = await app.inject({
      method: "POST",
      url: "/service-categories",
      payload: categoryBody,
    });
    assert.equal(category.statusCode, 201, category.body);
    const categoryId = category.json<{ id: string }>().id;
    assert.equal(
      (
        await app.inject({
          method: "PATCH",
          url: `/service-categories/${categoryId}`,
          payload: { name: "Updated category" },
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await app.inject({ method: "DELETE", url: `/service-categories/${categoryId}` })).statusCode,
      204,
    );

    const service = await app.inject({
      method: "POST",
      url: "/services",
      payload: serviceBody,
    });
    assert.equal(service.statusCode, 201, service.body);
    const serviceId = service.json<{ id: string }>().id;
    assert.equal(
      (
        await app.inject({
          method: "PATCH",
          url: `/services/${serviceId}`,
          payload: { name: "Updated service" },
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await app.inject({ method: "DELETE", url: `/services/${serviceId}` })).statusCode,
      204,
    );
  });
});
