import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import { buildPortalServerForTests } from "@thecaringplace/open-pantry-portal-api/portal-server.js";
import { getOpenApiDocument } from "@thecaringplace/open-pantry-api-common/server/common.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";

void describe("API server", () => {
  let directory: string;
  let settings: SettingsStore;
  let app: ReturnType<typeof buildPortalServerForTests>;
  let validPersonalAccessToken = false;
  let tokenRole = "user";
  let tokenBanned = false;
  let tokenBanExpires: string | null = null;
  let expiredBanCleared = false;
  let sessionAuthenticated = false;
  let sessionStatus: string | null = "active";

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "pantry-api-test-"));
    settings = new SettingsStore(directory);
    await settings.initialize();
    validPersonalAccessToken = false;
    tokenRole = "user";
    tokenBanned = false;
    tokenBanExpires = null;
    expiredBanCleared = false;
    sessionAuthenticated = false;
    sessionStatus = "active";

    // Database-backed handlers are not reached by these HTTP validation and documentation tests.
    const persistence = {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unsafe-class-instance-assignment
      db: {} as Persistence["db"],
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      pool: {
        query: async (query: string) => {
          if (query.includes('from "personalAccessTokens" as token') && validPersonalAccessToken) {
            const expiredBan =
              tokenBanned && tokenBanExpires !== null && Date.parse(tokenBanExpires) <= Date.now();
            if (tokenBanned && !expiredBan) {
              return { rows: [] };
            }
            return {
              rows: [
                {
                  tokenId: "6b9841b2-c291-4910-ae48-790790070aa3",
                  id: "user-1",
                  name: "Pat Example",
                  email: "pat@example.test",
                  emailVerified: true,
                  banned: tokenBanned,
                  banExpires: tokenBanExpires,
                  role: tokenRole,
                },
              ],
            };
          }
          if (query.includes('update "user"')) {
            expiredBanCleared = true;
            tokenBanned = false;
            tokenBanExpires = null;
          }
          if (query.includes('SELECT role, "colorMode", "emailVerified", status')) {
            return {
              rows: sessionAuthenticated
                ? [
                    {
                      role: "admin",
                      colorMode: "system",
                      emailVerified: true,
                      status: sessionStatus,
                    },
                  ]
                : [],
            };
          }
          return { rows: [] };
        },
      } as unknown as Persistence["pool"],
      checkConnection: async () => undefined,
      ensureSchema: async () => undefined,
      close: async () => undefined,
    } satisfies Persistence;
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
    app = buildPortalServerForTests(persistence, auth, settings);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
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
    assert.equal((await app.inject("/api/time-tracking/facilities")).statusCode, 404);
    assert.equal(
      (await app.inject({ method: "POST", url: "/api/time-tracking/setup", payload: {} }))
        .statusCode,
      404,
    );
    const paths = Object.keys(app.swagger().paths ?? {});
    assert.ok(paths.includes("/api/facilities/{facilityId}/time-tracker-code"));
    assert.equal(
      paths.some((path) => path.startsWith("/api/time-tracking/")),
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

    for (const status of ["inactive", "suspended"]) {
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
      url: "/api/role-access",
      headers: { authorization: "Bearer pat_invalid" },
    });
    assert.equal(invalid.statusCode, 401);

    validPersonalAccessToken = true;
    const roleAccess = await app.inject({
      url: "/api/role-access",
      headers: { authorization: "Bearer pat_valid" },
    });

    assert.equal(roleAccess.statusCode, 200);

    const tokenManagement = await app.inject({
      url: "/api/personal-access-tokens",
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
      url: "/api/role-access",
      headers: { authorization: "Bearer pat_valid" },
    });
    assert.equal(activeBan.statusCode, 401);

    tokenBanExpires = null;
    const permanentBan = await app.inject({
      url: "/api/role-access",
      headers: { authorization: "Bearer pat_valid" },
    });
    assert.equal(permanentBan.statusCode, 401);

    tokenBanExpires = new Date(Date.now() - 60_000).toISOString();
    expiredBanCleared = false;
    const expiredBan = await app.inject({
      url: "/api/role-access",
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
    assert.equal((await app.inject({ url: "/api/role-access", headers })).statusCode, 403);
    assert.equal(
      (
        await app.inject({
          method: "PUT",
          url: "/api/role-access",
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
          url: "/api/configuration",
          headers,
          payload: await settings.readConfiguration(),
        })
      ).statusCode,
      403,
    );

    tokenRole = "users-manager";
    assert.equal((await app.inject({ url: "/api/role-access", headers })).statusCode, 200);
    assert.equal(
      (
        await app.inject({
          method: "PUT",
          url: "/api/role-access",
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
      url: "/api/configuration",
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
    const person = await app.inject({ method: "POST", url: "/api/people", payload: {} });
    const facility = await app.inject({
      method: "POST",
      url: "/api/facilities",
      payload: {},
    });
    const setup = await app.inject({
      method: "POST",
      url: "/api/time-tracking/setup",
      payload: {},
    });
    const recentItems = await app.inject({
      method: "POST",
      url: "/api/me/recent-items",
      payload: { item: { type: "screen", id: "https://example.test" } },
    });

    assert.equal(person.statusCode, 400);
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
    const configuration = await app.inject("/api/configuration");
    const personalAccessTokens = await app.inject("/api/personal-access-tokens");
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
    assert.deepEqual(document.paths?.["/api/personal-access-tokens"]?.get?.security, [
      { pantrySessionCookie: [] },
      { securePantrySessionCookie: [] },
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
    assert.ok(paths.includes("/api/forms/configuration"));
    assert.ok(paths.includes("/api/income-bands"));
    assert.ok(paths.includes("/api/configuration"));
    assert.ok(paths.includes("/api/personal-access-tokens"));
    assert.ok(paths.includes("/api/visits"));
    assert.ok(paths.includes("/api/reports"));
    assert.ok(paths.includes("/api/reports/daily-activity"));
    assert.ok(!paths.includes("/api/directory-search"));
    assert.ok(paths.includes("/api/facilities/{facilityId}/time-tracker-code"));
    assert.ok(!paths.some((path) => path.startsWith("/api/time-tracking/")));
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
