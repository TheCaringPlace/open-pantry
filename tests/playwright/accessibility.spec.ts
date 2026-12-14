import axe from "axe-core";
import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    axe: typeof axe;
  }
}

const portalPages = [
  "/portal/",
  "/portal/admin",
  "/portal/reports",
  "/portal/reports/service-summary",
  "/portal/reports/services",
  "/portal/reports/visit-household",
  "/portal/reports/volunteer-operations",
  "/portal/financials",
  "/portal/financials/settings",
  "/portal/financials/budget",
  "/portal/financials/summaries",
  "/portal/settings/reports",
  "/portal/branding",
  "/portal/configuration",
  "/portal/income-bands",
  "/portal/role-access",
  "/portal/fields",
  "/portal/users",
  "/portal/users/new",
  "/portal/users/a11y-user",
  "/portal/profile",
  "/portal/access-tokens",
  "/portal/my-time-entries",
  "/portal/my-time-entries/new",
  "/portal/my-time-entries/a11y-entry",
  "/portal/my-volunteer",
  "/portal/facilities",
  "/portal/facilities/new",
  "/portal/facilities/a11y-facility",
  "/portal/services",
  "/portal/services/new",
  "/portal/services/a11y-service",
  "/portal/service-categories",
  "/portal/service-categories/new",
  "/portal/service-categories/a11y-category",
  "/portal/clients",
  "/portal/clients/new",
  "/portal/clients/a11y-client",
  "/portal/visits",
  "/portal/visits/new",
  "/portal/visits/a11y-visit",
  "/portal/time-entries",
  "/portal/time-entries/new",
  "/portal/time-entries/a11y-entry",
  "/portal/set-password?token=a11y-test-token",
  "/portal/__a11y-not-found",
];

const permissions = [
  "readContent",
  "writeContent",
  "manageUsers",
  "manageSettings",
  "viewReports",
  "manageFinancials",
];

test.describe("Portal accessibility", () => {
  for (const path of portalPages) {
    for (const colorMode of ["light", "dark"] as const) {
      test(`${path} (${colorMode} mode)`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: colorMode });
        await mockApi(page, true, colorMode);
        await page.goto(path);

        const standalonePath =
          path === "/portal/profile" ||
          path === "/portal/my-volunteer" ||
          path.startsWith("/portal/my-time-entries");
        if (path.startsWith("/portal/") && !path.startsWith("/portal/set-password")) {
          await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
        } else {
          await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
        }
        if (standalonePath) {
          await expect(page.getByRole("navigation", { name: /section navigation/ })).toHaveCount(0);
        }

        const main = page.getByRole("main");
        await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(main.getByRole("heading", { level: 1 })).not.toHaveText("Open Pantry");
        await expectNoAxeViolations(page);
      });
    }
  }

  for (const colorMode of ["light", "dark"] as const) {
    test(`sign-in page (${colorMode} system mode)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: colorMode });
      await mockApi(page, false);
      await page.goto("/portal/");
      await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
      await expectNoAxeViolations(page);
    });
  }
});

test("Time Tracker setup page", async ({ page }) => {
  await mockApi(page);
  await page.goto(`http://127.0.0.1:${process.env.TIME_TRACKER_TEST_PORT}/time-tracker/`);
  await expect(page.getByRole("heading", { name: "Time Tracker", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: /set up this time tracker/i })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("users can be created with a volunteer and the association can be edited", async ({
  page,
}) => {
  const userId = "new-user";
  const volunteer = {
    id: "volunteer-off-first-page",
    firstName: "Sam",
    lastName: "Example",
    email: "sam@example.test",
    roles: ["volunteer"],
  };
  const associationPath = `**/api/users/${userId}/person`;
  let created = 0;
  let associationAttempts = 0;
  let linkedPerson: typeof volunteer | null = null;

  await mockApi(page, true, "light", [...permissions, "manageOperations"]);
  await page.route("**/api/forms", (route) =>
    route.fulfill({ json: { forms: { user: { fields: [] } } } }),
  );
  await page.route("**/api/role-access", (route) => route.fulfill({ json: { roles: [] } }));
  await page.route(/\/api\/people\?/, (route) => {
    const query = new URL(route.request().url()).searchParams;
    const items = query.get("role") === "volunteer" && query.get("search") ? [volunteer] : [];
    return route.fulfill({ json: { items } });
  });
  await page.route(`**/api/people/${volunteer.id}`, (route) => route.fulfill({ json: volunteer }));
  await page.route("**/api/users", (route) => {
    expect(route.request().method()).toBe("POST");
    created += 1;
    return route.fulfill({ status: 201, json: { user: { id: userId } } });
  });
  await page.route(associationPath, (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({ json: { person: linkedPerson } });
    }
    expect(route.request().method()).toBe("PUT");
    const { personId } = route.request().postDataJSON();
    associationAttempts += 1;
    if (associationAttempts === 1) {
      return route.fulfill({ status: 503, json: { title: "Association temporarily unavailable" } });
    }
    expect(personId).toBe(associationAttempts === 2 ? volunteer.id : null);
    linkedPerson = personId ? volunteer : null;
    return route.fulfill({ json: { person: linkedPerson } });
  });

  await page.goto("/portal/users/new");
  await page.getByRole("combobox", { name: /Role/ }).selectOption("admin");
  await page.getByRole("button", { name: "Search volunteer" }).click();
  const dialog = page.getByRole("dialog", { name: "Search volunteer" });
  const search = dialog.getByRole("searchbox", { name: /Search volunteer/i });
  await search.fill("Sam");
  await search.press("Enter");
  await expectNoAxeViolations(page);
  await dialog.getByRole("button", { name: "Choose Sam Example" }).click();
  const picker = page.getByRole("combobox", { name: "Volunteer", exact: true });
  await expect(picker).toHaveValue(volunteer.id);
  expect(created).toBe(0);

  await page.getByRole("button", { name: "Create user" }).click();
  await expect(page.getByRole("heading", { name: "Link a volunteer record" })).toBeVisible();
  await page.getByRole("button", { name: "Save association" }).click();
  await expect(page.getByText("User created. A password setup email has been sent.")).toBeVisible();
  expect(created).toBe(1);

  await page.goto(`/portal/users/${userId}`);
  await expect(picker.locator("option:checked")).toHaveText("Sam Example");
  await expect(page.getByRole("button", { name: "Search volunteer" })).toBeEnabled();
  await picker.selectOption("");
  await page.getByRole("button", { name: "Save association" }).click();
  await expect(page.getByText("Volunteer association updated.")).toBeVisible();
  expect(linkedPerson).toBeNull();
});

test("person tabs and the selected visit follow browser history", async ({ page }) => {
  const personId = "history-client";
  const visitId = "history-visit";
  const personPath = `/portal/people/${personId}`;
  const visitsPath = `${personPath}/visits`;
  const occurredAt = "2025-01-15T12:00:00.000Z";
  const visit = {
    id: visitId,
    clientId: personId,
    clientName: "Taylor Person",
    occurredAt,
    status: "in_progress",
    performedByVolunteerId: null,
    performedByName: null,
    legacyId: "",
    administrations: [],
    customFields: {},
  };

  await mockApi(page);
  await page.route(`**/api/people/${personId}`, (route) =>
    route.fulfill({
      json: {
        id: personId,
        firstName: "Taylor",
        lastName: "Person",
        roles: ["client"],
        income: [],
        expense: [],
        documentation: [],
        householdMembers: [],
        customFields: {},
      },
    }),
  );
  await page.route("**/api/forms", (route) =>
    route.fulfill({
      json: {
        forms: { person: { fields: [] }, household_member: { fields: [] }, visit: { fields: [] } },
      },
    }),
  );
  await page.route(/\/api\/visits(?:\?.*)?$/, (route) =>
    route.fulfill({ json: { items: [visit] } }),
  );
  await page.route(`**/api/visits/${visitId}`, (route) => route.fulfill({ json: visit }));

  await page.goto(personPath);
  const visitDate = await page.evaluate((date) => new Date(date).toLocaleDateString(), occurredAt);
  const visitButton = page.getByRole("button", { name: visitDate, exact: true });
  const visitSections = page.getByRole("tablist", { name: "Visit sections" });
  const visitsTab = page.getByRole("tab", { name: "Visits", exact: true });
  await visitsTab.click();
  await visitButton.click();
  await expect(visitSections).toBeVisible();
  await page.getByRole("tab", { name: "Visit history" }).click();
  await expect(page.getByRole("tabpanel", { name: "Visit history" })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(`${visitsPath}/${visitId}`);
  await expect(visitsTab).toHaveAttribute("aria-selected", "true");
  await expect(visitButton).toHaveAttribute("aria-pressed", "true");
  await expect(visitSections).toBeVisible();

  await page.goBack();
  await expect(visitButton).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Select a visit date or add a visit.")).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("tab", { name: "Basic demographics", selected: true })).toBeVisible();

  await page.goForward();
  await expect(page).toHaveURL(visitsPath);
  await expect(visitsTab).toHaveAttribute("aria-selected", "true");
  await expect(visitButton).toHaveAttribute("aria-pressed", "false");
});

for (const { name, pageUrl, endpoint } of [
  { name: "Portal", pageUrl: "/portal/users", endpoint: "/api/users" },
  {
    name: "Time Tracker",
    pageUrl: `http://127.0.0.1:${process.env.TIME_TRACKER_TEST_PORT}/time-tracker/`,
    endpoint: "/api/time-tracking/facilities",
  },
]) {
  test(`${name} shows the API error summary, details, and request ID`, async ({ page }) => {
    const requestId = "b07ed747-a1f9-41b8-a3d5-f92060c49730";
    await mockApi(page);
    await page.route(
      (url) => url.pathname === endpoint,
      (route) =>
        route.fulfill({
          status: 400,
          contentType: "application/problem+json",
          headers: { "x-request-id": requestId },
          json: {
            status: 400,
            title: "Bad Request",
            detail: "One or more request fields are invalid.",
            errors: [{ field: "query.cursor", message: "Invalid cursor." }],
          },
        }),
    );
    await page.goto(pageUrl);

    const alert = page.getByRole("alert").filter({ hasText: requestId });
    const summary = alert.getByText("Bad Request", { exact: true });
    const detail = alert.getByText("One or more request fields are invalid.");
    await expect(summary).toBeVisible();
    await expect(detail).toBeVisible();
    await expect(alert.getByText("Invalid cursor.", { exact: false })).toBeVisible();
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(detail).toBeHidden();
    await expect(alert.getByText(requestId)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(detail).toBeVisible();
    await expectNoAxeViolations(page);
  });
}

test("staff can reprint either badge on a profile without replacing it", async ({ page }) => {
  const personId = "badge-person";
  const createdAt = "2026-01-15T12:00:00.000Z";
  await mockApi(page, true, "light", [...permissions, "manageOperations"]);
  await page.route(`**/api/people/${personId}`, (route) =>
    route.fulfill({
      json: {
        id: personId,
        firstName: "Taylor",
        lastName: "Person",
        roles: ["client", "volunteer"],
        status: "active",
        income: [],
        expense: [],
        documentation: [],
        householdMembers: [],
        customFields: {},
      },
    }),
  );

  const apiPaths = ["client-badge", "badge"];
  const badgeRequests: string[] = [];
  for (const [index, apiPath] of apiPaths.entries()) {
    const url = `**/api/people/${personId}/${apiPath}`;
    await page.route(url, (route) => {
      badgeRequests.push(`${route.request().method()} ${apiPath}`);
      return route.fulfill({ json: { active: true, createdAt } });
    });
    await page.route(`${url}/print`, (route) => {
      badgeRequests.push(`${route.request().method()} ${apiPath}/print`);
      return route.fulfill({ json: { token: String(index + 1).repeat(24), createdAt } });
    });
  }

  await page.goto(`/portal/people/${personId}/badges`);
  await page.reload();
  const badges = page.getByRole("tabpanel", { name: "Badges" });
  const client = badges
    .locator(":scope > section")
    .filter({ has: page.getByRole("heading", { name: "Client badge", exact: true }) });
  const volunteer = badges
    .locator(":scope > section")
    .filter({ has: page.getByRole("heading", { name: "Volunteer badge", exact: true }) });
  await expect(badges.getByRole("button", { name: "Print badge", exact: true })).toHaveCount(0);
  await client.getByRole("button", { name: "Reprint badge" }).click();
  await expect(client.getByRole("button", { name: "Print badge", exact: true })).toBeEnabled();
  await volunteer.getByRole("button", { name: "Reprint badge" }).click();
  await expect(volunteer.getByRole("button", { name: "Print badge", exact: true })).toBeEnabled();
  await expect(client.getByRole("button", { name: "Print badge", exact: true })).toHaveCount(0);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByAltText("Barcode badge for Taylor Person", { exact: true })).toBeVisible();
  await expect(
    page.getByAltText("Client barcode badge for Taylor Person", { exact: true }),
  ).toHaveCount(0);
  expect(badgeRequests.filter((request) => request.endsWith("/print"))).toEqual([
    "GET client-badge/print",
    "GET badge/print",
  ]);
  expect(badgeRequests.every((request) => request.startsWith("GET "))).toBe(true);
});

async function mockApi(
  page: Page,
  authenticated = true,
  colorMode: "system" | "light" | "dark" = "system",
  access = permissions,
) {
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());

    if (pathname === "/api/me") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          authenticated
            ? {
                authenticated: true,
                user: {
                  id: "a11y-user",
                  name: "Accessibility Tester",
                  email: "a11y@example.test",
                  emailVerified: true,
                  role: "admin",
                  colorMode,
                  access,
                },
              }
            : { authenticated: false },
        ),
      });
      return;
    }

    if (pathname === "/api/time-tracking/facilities") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ facilities: [{ id: "a11y-facility", name: "Test location" }] }),
      });
      return;
    }

    if (pathname === "/api/financials/budgets") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          currentYear: 2026,
          fiscalYearStartMonth: 1,
          budgets: [{ year: 2026, items: [] }],
        }),
      });
      return;
    }

    if (pathname === "/api/financials/overview") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          currentYear: 2026,
          fiscalYearStartMonth: 1,
          periodStart: "2026-01",
          periodEnd: "2026-12",
          asOf: "2026-12",
          items: [],
        }),
      });
      return;
    }

    if (pathname === "/api/financials/categories") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ categories: [] }),
      });
      return;
    }

    if (pathname === "/api/financials/summaries") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ summaries: [] }),
      });
      return;
    }

    if (pathname.startsWith("/api/users/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: {
            id: pathname.split("/").at(-1),
            name: "Accessibility Tester",
            email: "a11y@example.test",
            emailVerified: true,
            status: "active",
            role: "admin",
            banned: false,
            banReason: null,
            banExpires: null,
            colorMode,
            customFields: {},
            createdBy: null,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedBy: null,
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 503,
      contentType: "application/problem+json",
      body: JSON.stringify({
        title: "Unavailable",
        detail: "The API is unavailable in this accessibility test.",
      }),
    });
  });
}

async function expectNoAxeViolations(page: Page) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const results = await window.axe.run(document);
    return results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => ({
        target: node.target,
        summary: node.failureSummary,
      })),
    }));
  });

  expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
}
