import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import {
  applicationSchemaSql,
  type Persistence,
  type PersistenceDatabase,
} from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { registerUserRoutes } from "@thecaringplace/open-pantry-portal-api/users/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import Fastify from "fastify";
import { Kysely } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import { afterAll, beforeAll, describe, it } from "vitest";

describe("recent items API", () => {
  let database: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settingsDirectory: string;

  beforeAll(async () => {
    database = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(database) });
    await database.exec(applicationSchemaSql);
    await database.query('INSERT INTO "user" (id, "recentItems") VALUES ($1, $2)', [
      "user-1",
      "[]",
    ]);
    await database.query(
      'INSERT INTO people (id, "firstName", "lastName", roles) VALUES ($1, $2, $3, $4)',
      ["person-1", "Riley", "Example", ["client"]],
    );
    for (let index = 2; index <= 11; index += 1) {
      await database.query(
        'INSERT INTO people (id, "firstName", "lastName", roles) VALUES ($1, $2, $3, $4)',
        [`person-${index}`, `Person ${index}`, "Example", ["client"]],
      );
    }
    await database.query(
      'INSERT INTO visits (id, "occurredAt", status, "legacyId", "clientId", administrations) VALUES ($1, $2, $3, $4, $5, $6)',
      ["visit-1", "2025-08-03T00:00:00.000Z", "completed", "legacy-visit-1", "person-1", "[]"],
    );
    await database.query(
      'INSERT INTO campaigns (id, name, "startDate", "endDate", target) VALUES ($1, $2, $3, $4, $5)',
      ["campaign-1", "Fall Food Drive", "2025-09-01", "2025-09-30", 5000],
    );
    await database.query(
      'INSERT INTO donations (id, "personId", "campaignId", date, amount, type) VALUES ($1, $2, $3, $4, $5, $6)',
      ["donation-1", "person-1", "campaign-1", "2025-09-12", 25, "General"],
    );

    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: {
            id: "user-1",
            name: "User Example",
            email: "user@example.test",
            emailVerified: true,
          },
        }),
      },
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const fakePool = {
      query: async () => ({
        rows: [{ role: "admin", colorMode: "system", emailVerified: true, status: "active" }],
      }),
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const pool = fakePool as unknown as Persistence["pool"];
    const persistence: Persistence = {
      db,
      pool,
      checkConnection: async () => undefined,
      ensureSchema: async () => undefined,
      close: async () => undefined,
    };

    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-recent-items-test-"));
    const settings = new SettingsStore(settingsDirectory);
    await settings.initialize();
    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerUserRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    await db?.destroy();
    if (settingsDirectory) {
      await rm(settingsDirectory, { recursive: true, force: true });
    }
  });

  it("keeps at most 10 recent references, moves revisited items to the top, and resolves links", async () => {
    const personIds = Array.from({ length: 11 }, (_, index) => `person-${index + 1}`);
    for (const id of personIds) {
      const response = await app.inject({
        method: "POST",
        url: "/me/recent-items",
        payload: {
          item: {
            type: "person",
            id,
            link: `/portal/people/${id}`,
          },
        },
      });
      assert.equal(response.statusCode, 200, response.body);
    }

    const capped = await app.inject("/me/recent-items");
    assert.equal(capped.statusCode, 200, capped.body);
    assert.equal(capped.json().items.length, 10);
    assert.deepEqual(
      capped.json().items.map((item: { id: string }) => item.id),
      personIds.slice(1).toReversed(),
    );

    const revisit = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "person",
          id: "person-5",
          link: "/portal/people/person-5",
        },
      },
    });
    assert.equal(revisit.statusCode, 200, revisit.body);
    assert.equal(revisit.json().items.length, 10);
    assert.equal(revisit.json().items[0].id, "person-5");
    assert.equal(
      revisit.json().items.filter((item: { id: string }) => item.id === "person-5").length,
      1,
    );

    const person = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "person",
          id: "person-1",
          link: "/portal/people/person-1",
        },
      },
    });
    assert.equal(person.statusCode, 200, person.body);
    assert.deepEqual(person.json().items[0], {
      type: "person",
      id: "person-1",
      link: "/portal/people/person-1",
      label: "Riley Example",
    });
    const resolved = await app.inject("/me/recent-items");
    assert.equal(resolved.statusCode, 200, resolved.body);
    assert.equal(resolved.json().items[0].label, "Riley Example");

    const campaign = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "campaign",
          id: "campaign-1",
          link: "/portal/campaigns/campaign-1",
        },
      },
    });
    assert.equal(campaign.statusCode, 200, campaign.body);
    assert.deepEqual(campaign.json().items[0], {
      type: "campaign",
      id: "campaign-1",
      link: "/portal/campaigns/campaign-1",
      label: "Fall Food Drive",
    });

    const wrongCampaignLink = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "campaign",
          id: "campaign-1",
          link: "/portal/campaigns/not-campaign-1",
        },
      },
    });
    assert.equal(wrongCampaignLink.statusCode, 404);
    const campaignsPage = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: { item: { type: "page", link: "/portal/campaigns" } },
    });
    assert.equal(campaignsPage.statusCode, 200, campaignsPage.body);
    assert.equal(campaignsPage.json().items[0].label, "Campaigns");

    const donation = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "donation",
          id: "donation-1",
          link: "/portal/donations/donation-1",
        },
      },
    });
    assert.equal(donation.statusCode, 200, donation.body);
    assert.deepEqual(donation.json().items[0], {
      type: "donation",
      id: "donation-1",
      link: "/portal/donations/donation-1",
      label: "Riley Example · Donation · $25.00 · 2025-09-12",
    });

    const wrongDonationLink = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "donation",
          id: "donation-1",
          link: "/portal/donations/not-donation-1",
        },
      },
    });
    assert.equal(wrongDonationLink.statusCode, 404);
    const donationsPage = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: { item: { type: "page", link: "/portal/donations" } },
    });
    assert.equal(donationsPage.statusCode, 200, donationsPage.body);
    assert.equal(donationsPage.json().items[0].label, "Donations");

    const personVisits = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "person",
          id: "person-1",
          link: "/portal/people/person-1/visits",
        },
      },
    });
    assert.equal(personVisits.statusCode, 200, personVisits.body);
    assert.equal(personVisits.json().items[0].label, "Riley Example");
    assert.equal(
      personVisits.json().items.filter((item: { id: string }) => item.id === "person-1").length,
      1,
    );

    const visit = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "visit",
          id: "visit-1",
          link: "/portal/visits/visit-1",
        },
      },
    });
    assert.equal(visit.statusCode, 200, visit.body);
    assert.deepEqual(visit.json().items[0], {
      type: "visit",
      id: "visit-1",
      link: "/portal/visits/visit-1",
      label: "Riley Example · Visit · 2025-08-03",
    });

    const nestedVisit = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "visit",
          id: "visit-1",
          link: "/portal/people/person-1/visits/visit-1",
        },
      },
    });
    assert.equal(nestedVisit.statusCode, 404);

    const page = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: { item: { type: "page", link: "/portal/branding" } },
    });
    assert.equal(page.statusCode, 200, page.body);
    assert.deepEqual(page.json().items[0], {
      type: "page",
      link: "/portal/branding",
      label: "Branding settings",
    });

    const report = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "report",
          id: "service-summary",
          link: "/portal/reports/service-summary",
        },
      },
    });
    assert.equal(report.statusCode, 200, report.body);
    assert.deepEqual(report.json().items[0], {
      type: "report",
      id: "service-summary",
      link: "/portal/reports/service-summary",
      label: "Service summary",
    });

    const unknownReport = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "report",
          id: "unknown-report",
          link: "/portal/reports/unknown-report",
        },
      },
    });
    assert.equal(unknownReport.statusCode, 404);

    const invalidLink = await app.inject({
      method: "POST",
      url: "/me/recent-items",
      payload: {
        item: {
          type: "person",
          id: "person-1",
          link: "https://example.test/portal/people/person-1",
        },
      },
    });
    assert.equal(invalidLink.statusCode, 404);
  });
});
