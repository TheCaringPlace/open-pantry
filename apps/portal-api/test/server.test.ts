import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, vi } from "vitest";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import { defaultIncomeBandSettings, hudPreviewSchema } from "@thecaringplace/open-pantry-contracts";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { createPortalServer } from "@thecaringplace/open-pantry-portal-api/portal-server.js";
import { getOpenApiDocument } from "@thecaringplace/open-pantry-api-common/server/common.js";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { connectTestPersistence } from "./support/persistence.js";

function hudLimits(prefix: string, base: number) {
  return Object.fromEntries(
    Array.from({ length: 8 }, (_, index) => [
      `${prefix}_p${index + 1}`,
      String(base + index * 1000),
    ]),
  );
}

void describe("API server", () => {
  const database = new PGlite();
  let settings: Persistence["settingsRepository"];
  let closePersistence: (() => Promise<void>) | undefined;
  let app: ReturnType<typeof createPortalServer>;
  let validPersonalAccessToken = false;
  let tokenRole = "user";
  let tokenBanned = false;
  let tokenBanExpires: string | null = null;
  let expiredBanCleared = false;
  let sessionAuthenticated = false;
  let sessionStatus: string | null = "active";
  const refreshIncomeBands = vi.fn<Persistence["peopleRepository"]["refreshIncomeBands"]>();
  const originalHudToken = config.hudApiToken;

  beforeAll(async () => {
    const { persistence, close } = await connectTestPersistence(database);
    closePersistence = close;
    await persistence.migrate();
    settings = persistence.settingsRepository;
  });

  afterAll(async () => {
    await closePersistence?.();
    await database.close();
  });

  beforeEach(async () => {
    await database.exec('truncate "applicationSettings"');
    validPersonalAccessToken = false;
    tokenRole = "user";
    tokenBanned = false;
    tokenBanExpires = null;
    expiredBanCleared = false;
    sessionAuthenticated = false;
    sessionStatus = "active";
    refreshIncomeBands.mockReset();

    // Database-backed handlers are not reached by these HTTP validation and documentation tests.
    const persistenceFacade = {
      settingsRepository: settings,
      peopleRepository: { refreshIncomeBands },
      personalAccessTokenRepository: {
        findAccountByTokenHash: async () => {
          const expiredBan =
            tokenBanned && tokenBanExpires !== null && Date.parse(tokenBanExpires) <= Date.now();
          if (!validPersonalAccessToken || (tokenBanned && !expiredBan)) {
            return undefined;
          }
          return {
            tokenId: "6b9841b2-c291-4910-ae48-790790070aa3",
            id: "user-1",
            name: "Pat Example",
            email: "pat@example.test",
            emailVerified: true,
            colorMode: "system" as const,
            banned: tokenBanned,
            banExpires: tokenBanExpires,
            role: tokenRole,
          };
        },
        touch: async () => undefined,
      },
      userRepository: {
        clearExpiredBan: async () => {
          expiredBanCleared = true;
          tokenBanned = false;
          tokenBanExpires = null;
        },
        getAccount: async () =>
          sessionAuthenticated
            ? {
                role: "admin",
                colorMode: "system" as const,
                emailVerified: true,
                status: sessionStatus,
              }
            : undefined,
      },
      checkConnection: async () => undefined,
      migrate: async () => undefined,
      close: async () => undefined,
    };
    // This test only exercises validation and documentation handlers.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const persistence = persistenceFacade as unknown as Persistence;
    const fakeAuth = {
      api: {
        getSession: async () =>
          sessionAuthenticated
            ? {
                user: {
                  id: "user-1",
                  name: "Session Example",
                  email: "session@example.test",
                  emailVerified: true,
                },
              }
            : null,
      },
      handler: async () => new Response(null, { status: 404 }),
      options: {},
    };
    // The test auth only implements the anonymous-session surface exercised here.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    app = createPortalServer(persistence, auth);
    await app.ready();
  });

  afterEach(async () => {
    config.hudApiToken = originalHudToken;
    vi.unstubAllGlobals();
    await app.close();
  });

  it("serves live and ready health checks", async () => {
    const live = await app.inject("/api/health/live");
    const ready = await app.inject("/api/health/ready");

    assert.equal(live.statusCode, 200);
    assert.deepEqual(live.json(), { status: "ok", checks: { process: "ok" } });
    assert.equal(ready.statusCode, 200);
    assert.deepEqual(ready.json(), { status: "ok", checks: { database: "ok" } });
  });

  it("keeps kiosk operations out of the Portal route composition", async () => {
    assert.equal((await app.inject("/api/tracker/facilities")).statusCode, 404);
    assert.equal(
      (await app.inject({ method: "POST", url: "/api/tracker/setup", payload: {} })).statusCode,
      404,
    );
    const paths = Object.keys(app.swagger().paths ?? {});
    assert.ok(paths.includes("/api/facilities/{facilityId}/time-tracker-code"));
    assert.equal(
      paths.some((path) => path.startsWith("/api/tracker/")),
      false,
    );
  });

  it("returns an anonymous session and requires sign-in for the profile", async () => {
    const session = await app.inject("/api/me");
    const profile = await app.inject("/api/me/profile");
    const branding = await app.inject("/api/branding");

    assert.equal(session.statusCode, 200);
    assert.deepEqual(session.json(), { authenticated: false });
    assert.equal(profile.statusCode, 401);
    assert.equal(branding.statusCode, 200);
    assert.equal(branding.json().pantryName, "The Caring Place");
  });

  it("rejects inactive and suspended users from authenticated sessions", async () => {
    sessionAuthenticated = true;

    for (const status of ["inactive", "suspended", "pending_invitation"]) {
      sessionStatus = status;
      const session = await app.inject("/api/me");
      const profile = await app.inject("/api/me/profile");

      assert.equal(session.statusCode, 200);
      assert.deepEqual(session.json(), { authenticated: false });
      assert.equal(profile.statusCode, 401);
    }

    sessionStatus = "active";
    const activeSession = await app.inject("/api/me");
    assert.equal(activeSession.statusCode, 200);
    assert.equal(activeSession.json().authenticated, true);
  });

  it("authenticates API requests with a user's personal access token", async () => {
    tokenRole = "admin";
    const invalid = await app.inject({
      url: "/api/roles",
      headers: { authorization: "Bearer pat_invalid" },
    });
    assert.equal(invalid.statusCode, 401);

    validPersonalAccessToken = true;
    const roleAccess = await app.inject({
      url: "/api/roles",
      headers: { authorization: "Bearer pat_valid" },
    });

    assert.equal(roleAccess.statusCode, 200);

    const tokenManagement = await app.inject({
      url: "/api/me/access-tokens",
      headers: { authorization: "Bearer pat_valid" },
    });
    assert.equal(tokenManagement.statusCode, 401);
  });

  it("blocks active and permanent PAT bans and clears expired bans", async () => {
    validPersonalAccessToken = true;
    tokenRole = "admin";
    tokenBanned = true;
    tokenBanExpires = new Date(Date.now() + 60_000).toISOString();

    const activeBan = await app.inject({
      url: "/api/roles",
      headers: { authorization: "Bearer pat_valid" },
    });
    assert.equal(activeBan.statusCode, 401);

    tokenBanExpires = null;
    const permanentBan = await app.inject({
      url: "/api/roles",
      headers: { authorization: "Bearer pat_valid" },
    });
    assert.equal(permanentBan.statusCode, 401);

    tokenBanExpires = new Date(Date.now() - 60_000).toISOString();
    expiredBanCleared = false;
    const expiredBan = await app.inject({
      url: "/api/roles",
      headers: { authorization: "Bearer pat_valid" },
    });
    assert.equal(expiredBan.statusCode, 200);
    assert.equal(expiredBanCleared, true);
    assert.equal(tokenBanned, false);
    assert.equal(tokenBanExpires, null);
  });

  it("controls role permissions with user-management access, not settings access", async () => {
    await settings.writeRoleAccess({
      roles: [
        { id: "settings-manager", label: "Settings manager", permissions: ["manageSettings"] },
        { id: "users-manager", label: "Users manager", permissions: ["manageUsers"] },
        {
          id: "configuration-manager",
          label: "Configuration manager",
          permissions: ["manageSettings", "manageUsers"],
        },
      ],
    });
    validPersonalAccessToken = true;
    const headers = { authorization: "Bearer pat_valid" };

    tokenRole = "settings-manager";
    assert.equal((await app.inject({ url: "/api/roles", headers })).statusCode, 403);
    assert.equal(
      (
        await app.inject({
          method: "PUT",
          url: "/api/roles",
          headers,
          payload: { roles: [] },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: "PUT",
          url: "/api/settings",
          headers,
          payload: await settings.readConfiguration(),
        })
      ).statusCode,
      403,
    );

    tokenRole = "users-manager";
    assert.equal((await app.inject({ url: "/api/roles", headers })).statusCode, 200);
    assert.equal(
      (
        await app.inject({
          method: "PUT",
          url: "/api/roles",
          headers,
          payload: { roles: [] },
        })
      ).statusCode,
      200,
    );

    tokenRole = "configuration-manager";
    const configuration = await settings.readConfiguration();
    assert.ok(configuration.financialBudgets);
    const firstBudgetYear =
      configuration.financialBudgets.budgets[0]?.year ?? new Date().getFullYear();
    const newYearBudget = {
      year: firstBudgetYear + 1,
      items: [],
    };
    const budgetChange = await app.inject({
      method: "PUT",
      url: "/api/settings",
      headers,
      payload: {
        ...configuration,
        financialBudgets: {
          currentYear: configuration.financialBudgets.currentYear,
          fiscalYearStartMonth: configuration.financialBudgets.fiscalYearStartMonth,
          budgets: [...configuration.financialBudgets.budgets, newYearBudget],
        },
      },
    });
    assert.equal(budgetChange.statusCode, 403);
  });

  it("rejects malformed person and facility requests and excludes kiosk operations", async () => {
    const requestId = "7961563c-3eea-4f60-b2ec-6790366fdbea";
    const person = await app.inject({
      method: "POST",
      url: "/api/people",
      headers: { "x-request-id": requestId },
      payload: {},
    });
    const facility = await app.inject({
      method: "POST",
      url: "/api/facilities",
      payload: {},
    });
    const setup = await app.inject({
      method: "POST",
      url: "/api/tracker/setup",
      payload: {},
    });
    const recentItems = await app.inject({
      method: "POST",
      url: "/api/me/recent-items",
      payload: { item: { type: "screen", id: "https://example.test" } },
    });

    assert.equal(person.statusCode, 400);
    assert.equal(person.headers["x-request-id"], requestId);
    assert.equal(facility.statusCode, 400);
    assert.equal(setup.statusCode, 404);
    assert.equal(recentItems.statusCode, 400);
    assert.equal(facility.headers["content-type"], "application/problem+json; charset=utf-8");
    assert.equal(facility.json().status, 400);
    assert.ok(
      facility.json().errors.some((error: { field: string }) => error.field.startsWith("body.")),
    );
  });

  it("requires sign-in for private form and people routes", async () => {
    const currentProfile = await app.inject("/api/me/profile");
    const people = await app.inject("/api/people?role=client");
    const peopleSearch = await app.inject("/api/people/search?search=Alex");
    const forms = await app.inject("/api/forms");
    const incomeBands = await app.inject("/api/income-bands");
    const configuration = await app.inject("/api/settings");
    const personalAccessTokens = await app.inject("/api/me/access-tokens");
    const reports = await app.inject("/api/reports?from=2026-01-01&to=2026-01-31");
    const dailyActivity = await app.inject(
      "/api/reports/daily-activity?from=2026-01-01&to=2026-01-30",
    );

    assert.equal(people.statusCode, 401);
    assert.equal(peopleSearch.statusCode, 401);
    assert.equal(currentProfile.statusCode, 401);
    assert.equal(forms.statusCode, 401);
    assert.equal(incomeBands.statusCode, 401);
    assert.equal(configuration.statusCode, 401);
    assert.equal(personalAccessTokens.statusCode, 401);
    assert.equal(reports.statusCode, 401);
    assert.equal(dailyActivity.statusCode, 401);
  });

  it("restricts HUD sync to administrators and leaves saved bands available without a token", async () => {
    config.hudApiToken = undefined;
    const url = "/api/income-bands/hud";
    assert.equal((await app.inject(url)).statusCode, 401);
    validPersonalAccessToken = true;
    const headers = { authorization: "Bearer pat_valid" };
    const denied = await app.inject({ url, headers });
    assert.equal(denied.statusCode, 403);

    sessionAuthenticated = true;
    assert.deepEqual((await app.inject(url)).json(), { enabled: false });
    assert.equal((await app.inject(`${url}/regions?scope=metro`)).statusCode, 503);
    assert.deepEqual((await app.inject("/api/income-bands")).json(), defaultIncomeBandSettings);
  });

  it("previews HUD data without writing it, then saves the region and refreshes bands on apply", async () => {
    config.hudApiToken = "test-hud-token";
    sessionAuthenticated = true;
    const region = { id: "3906199999", name: "Hamilton County", state: "OH" };
    const hud = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          data: [{ fips_code: region.id, county_name: region.name, town_name: "" }],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          data: {
            year: "2026",
            extremely_low: hudLimits("il30", 20_000),
            very_low: hudLimits("il50", 20_000),
            low: hudLimits("il80", 50_000),
          },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    vi.stubGlobal("fetch", hud);
    const url = "/api/income-bands/hud";
    assert.deepEqual((await app.inject(url)).json(), { enabled: true });
    const regions = await app.inject(`${url}/regions?scope=OH`);
    assert.equal(regions.statusCode, 200);
    assert.deepEqual(regions.json(), [{ id: region.id, name: region.name }]);
    const regionsUrl = hud.mock.calls[0]?.[0];
    assert.ok(regionsUrl instanceof URL);
    assert.equal(regionsUrl.href, "https://www.huduser.gov/hudapi/public/fmr/listCounties/OH");
    assert.equal((await app.inject(`${url}/regions?scope=Ohio`)).statusCode, 400);
    const previewRequest = { method: "POST", url: `${url}/preview`, payload: { region } } as const;
    const invalidRegion = await app.inject({
      ...previewRequest,
      payload: { region: { ...region, id: ` ${region.id}` } },
    });
    assert.equal(invalidRegion.statusCode, 400);
    assert.equal(hud.mock.calls.length, 1);
    const preview = await app.inject(previewRequest);
    assert.equal(preview.statusCode, 200);
    const { year, settings: imported } = hudPreviewSchema.parse(preview.json());
    assert.equal(year, 2026);
    assert.deepEqual(
      imported.bands.map(({ annualIncomeLimits }) => annualIncomeLimits[3]),
      [23_000, 23_000, 53_000],
    );
    const previewUrl = hud.mock.calls[1]?.[0];
    assert.ok(previewUrl instanceof URL);
    assert.equal(previewUrl.href, `https://www.huduser.gov/hudapi/public/il/data/${region.id}`);
    assert.equal(hud.mock.calls[1]?.[1]?.redirect, "error");
    assert.equal(
      new Headers(hud.mock.calls[1]?.[1]?.headers).get("authorization"),
      "Bearer test-hud-token",
    );
    assert.deepEqual(await settings.readIncomeBands(), defaultIncomeBandSettings);
    assert.equal(refreshIncomeBands.mock.calls.length, 0);

    const applied = await app.inject({
      method: "PUT",
      url: "/api/income-bands",
      payload: imported,
    });
    assert.equal(applied.statusCode, 200);
    assert.deepEqual(await settings.readIncomeBands(), imported);
    assert.deepEqual(refreshIncomeBands.mock.calls[0]?.[1], imported);
    assert.equal((await app.inject(previewRequest)).statusCode, 502);
    config.hudApiToken = undefined;
    assert.deepEqual((await app.inject("/api/income-bands")).json(), imported);
  });

  it("documents the current API routes and preserves field-required metadata", async () => {
    const document = getOpenApiDocument(app);
    const paths = Object.keys(document.paths ?? {});

    assert.equal(document.info.title, "Open Pantry API");
    const securitySchemes =
      "components" in document ? document.components?.securitySchemes : undefined;
    assert.deepEqual(securitySchemes, {
      pantrySessionCookie: {
        type: "apiKey",
        in: "cookie",
        name: "pantry.session_token",
        description: "Better Auth session cookie for local or non-secure deployments.",
      },
      securePantrySessionCookie: {
        type: "apiKey",
        in: "cookie",
        name: "__Secure-pantry.session_token",
        description: "Better Auth session cookie for secure deployments.",
      },
      personalAccessToken: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "PAT",
        description: "Personal access token supplied as a Bearer token.",
      },
    });
    assert.deepEqual(document.paths?.["/api/people"]?.get?.security, [
      { pantrySessionCookie: [] },
      { securePantrySessionCookie: [] },
      { personalAccessToken: [] },
    ]);
    assert.deepEqual(document.paths?.["/api/me/access-tokens"]?.get?.security, [
      { pantrySessionCookie: [] },
      { securePantrySessionCookie: [] },
      { personalAccessToken: [] },
    ]);
    const peopleListResponses = document.paths?.["/api/people"]?.get?.responses;
    assert.ok(peopleListResponses?.["401"]);
    assert.ok(peopleListResponses?.["403"]);
    assert.ok(peopleListResponses?.["500"]);
    assert.ok(peopleListResponses?.default);
    assert.deepEqual(responseContentTypes(peopleListResponses?.["401"]), [
      "application/problem+json",
    ]);
    assert.deepEqual(responseContentTypes(peopleListResponses?.["500"]), [
      "application/problem+json",
    ]);
    assert.ok(!paths.includes("/api/clients"));
    assert.ok(!paths.includes("/api/volunteers"));
    const personCreateResponses = document.paths?.["/api/people"]?.post?.responses;
    assert.ok(personCreateResponses?.["400"]);
    assert.ok(personCreateResponses?.["500"]);
    assert.deepEqual(responseContentTypes(personCreateResponses?.["400"]), [
      "application/problem+json",
    ]);
    assert.ok(paths.includes("/api/people/search"));
    assert.equal(document.paths?.["/api/health/live"]?.get?.security, undefined);
    assert.equal(document.paths?.["/api/me"]?.get?.security, undefined);
    assert.ok(paths.includes("/api/health/live"));
    assert.ok(paths.includes("/api/health/ready"));
    assert.ok(paths.includes("/api/me"));
    assert.ok(paths.includes("/api/me/profile"));
    assert.ok(!paths.includes("/api/auth/{*}"));
    assert.ok(paths.includes("/api/me/person"));
    assert.ok(
      paths.every((path) => !path.includes("/api/admin/") && !path.includes("/api/auth/admin/")),
    );
    assert.ok(paths.includes("/api/users"));
    assert.ok(paths.includes("/api/forms"));
    assert.ok(paths.includes("/api/forms/settings"));
    assert.ok(paths.includes("/api/income-bands"));
    assert.ok(paths.includes("/api/settings"));
    assert.ok(paths.includes("/api/me/access-tokens"));
    assert.ok(paths.includes("/api/visits"));
    assert.ok(paths.includes("/api/reports"));
    assert.ok(paths.includes("/api/reports/daily-activity"));
    assert.ok(!paths.includes("/api/directory-search"));
    assert.ok(paths.includes("/api/facilities/{facilityId}/time-tracker-code"));
    assert.ok(!paths.some((path) => path.startsWith("/api/tracker/")));
    assert.ok(!paths.includes("/api/volunteers/kiosk/setup"));
    assert.ok(hasRequiredFieldMetadata(document));
  });
});

function responseContentTypes(response: unknown): string[] {
  if (
    !response ||
    typeof response !== "object" ||
    !("content" in response) ||
    !response.content ||
    typeof response.content !== "object"
  ) {
    return [];
  }
  return Object.keys(response.content);
}

function hasRequiredFieldMetadata(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(hasRequiredFieldMetadata);
  }
  if (!value || typeof value !== "object") {
    return false;
  }
  return (
    ("x-field-required" in value && typeof value["x-field-required"] === "boolean") ||
    Object.values(value).some(hasRequiredFieldMetadata)
  );
}
