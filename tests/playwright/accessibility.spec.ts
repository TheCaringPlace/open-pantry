import { readFile } from "node:fs/promises";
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
  "/portal/people/seed-42-30d2130b-client-10000/visits/new",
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

for (const colorMode of ["light", "dark"] as const) {
  test(`pantry order quantities and configuration (${colorMode} mode)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: colorMode });
    await mockApi(page, true, colorMode, ["writeContent", "manageOperations"]);
    const beans = "a4c57109-dc3a-40c3-8270-a60eb214f5c5";
    const tuna = "10596aa4-b381-4656-994f-9117af51d7d2";
    const small = { id: "00000000-0000-4000-8000-000000000001", label: "1–2" };
    const large = { id: "00000000-0000-4000-8000-000000000002", label: "3+" };
    const category = {
      id: "f3247704-8ad5-4e31-b9f0-f480d4fe12c2",
      name: "Protein",
      allowWriteIns: true,
      allowNotes: true,
      limits: { [small.id]: 2, [large.id]: 4 },
    };
    const produce = { id: "f3247704-8ad5-4e31-b9f0-f480d4fe12c3", name: "Produce", limits: null };
    const lettuce = "10596aa4-b381-4656-994f-9117af51d7d3";
    const configuration = { familySizeOptions: [small, large], categories: [category, produce] };
    const catalog = {
      ...configuration,
      categories: [
        {
          ...category,
          products: [
            { id: beans, name: "Beans", status: "on_hand", quantity: 3 },
            { id: tuna, name: "Tuna", status: "low_stock" },
          ],
        },
        {
          ...produce,
          products: [{ id: lettuce, name: "Lettuce", status: "available" }],
        },
      ],
    };
    const location = { id: "north", name: "North pantry" };
    const southLocation = { id: "south", name: "South pantry" };
    const primaryService = { id: "food-pantry", name: "Food pantry" };
    const forms = [
      {
        id: "00000000-0000-4000-8002-000000000001",
        name: "Pantry order",
        serviceId: primaryService.id,
        facilityIds: [location.id],
        categoryIds: [category.id, produce.id],
        customFields: [
          { key: "callAhead", label: "Call ahead", fieldType: "boolean", options: [] },
        ],
      },
      {
        id: "00000000-0000-4000-8002-000000000002",
        name: "Produce only",
        serviceId: primaryService.id,
        facilityIds: [location.id],
        categoryIds: [produce.id],
        customFields: [
          { key: "queueNumber", label: "Queue number", fieldType: "text", options: [] },
        ],
      },
    ];
    const additionalCategories = ["Bakery", "Breakfast", "Soup", "Household"].map(
      (name, index) => ({
        id: `00000000-0000-4000-8001-00000000001${index}`,
        name,
        limits: null,
        products: [
          { id: `00000000-0000-4000-8003-00000000001${index}`, name, status: "available" },
        ],
      }),
    );
    const setup = {
      catalog: { ...catalog, categories: [...catalog.categories, ...additionalCategories] },
      resources: [{ id: "bus-pass", name: "Bus pass" }, primaryService],
    };
    const revision = "fdeeebf8-ac41-4d4b-b87b-b5a41e341ef8";
    const northProduct = {
      id: beans,
      name: "Beans",
      categoryId: category.id,
      status: "on_hand",
      quantity: 3,
      revision,
    };
    const products = [northProduct];
    let facility = {
      ...location,
      active: true,
      timezone: "America/New_York",
      address1: null,
      address2: null,
      city: null,
      region: null,
      postalCode: null,
      email: null,
      phone: null,
      services: [],
      hours: Object.fromEntries(
        ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map(
          (day) => [day, { open: null, close: null }],
        ),
      ),
      customFields: {},
      createdBy: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedBy: null,
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    await page.route("**/api/facilities/north", (route) => {
      if (route.request().method() === "PATCH") {
        facility = { ...facility, ...route.request().postDataJSON() };
      }
      return route.fulfill({ json: facility });
    });
    await page.route("**/api/forms", (route) =>
      route.fulfill({
        json: {
          forms: {
            facility: { fields: [{ key: "services", label: "Services", isVisible: true }] },
            visit: {
              fields: [{ key: "administrations", label: "Administrations", isVisible: true }],
            },
            service_administration: { fields: [] },
            person: {
              fields: [
                {
                  key: "firstName",
                  label: "First name",
                  isVisible: true,
                  isRequired: true,
                  fieldType: "text",
                },
              ],
            },
            household_member: { fields: [] },
          },
        },
      }),
    );
    await page.route("**/api/services", (route) =>
      route.fulfill({
        json: { items: [{ id: "bus-pass", name: "Bus pass", active: true }], nextCursor: null },
      }),
    );
    let savedForms = forms;
    await page.route("**/api/order-forms", (route) => {
      if (route.request().method() === "PUT") {
        savedForms = route.request().postDataJSON().forms;
      }
      return route.fulfill({
        json: {
          facilities: [location, southLocation],
          services: setup.resources,
          categories: configuration.categories,
          revision,
          forms: savedForms,
        },
      });
    });
    await page.route("**/api/product-categories", (route) =>
      route.fulfill({
        json: {
          revision,
          configuration:
            route.request().method() === "PUT"
              ? route.request().postDataJSON().configuration
              : configuration,
        },
      }),
    );
    await page.route("**/api/facilities/south/products", (route) => route.fulfill({ json: [] }));
    await page.route("**/api/facilities/north/products", (route) => {
      if (route.request().method() === "POST") {
        const product = {
          ...route.request().postDataJSON(),
          id: "60b4b96c-b791-4221-ab52-34871888a3c4",
          revision,
        };
        products.push(product);
        return route.fulfill({ status: 201, json: product });
      }
      return route.fulfill({ json: products });
    });
    await page.route("**/api/facilities/north/products/*", (route) => {
      const { product } = route.request().postDataJSON();
      const index = products.findIndex(({ id }) => route.request().url().endsWith(`/${id}`));
      const saved = { ...products[index], ...product };
      products[index] = saved;
      return route.fulfill({ json: saved });
    });
    await page.route("**/api/facilities/north/products/import", (route) => {
      const { rows } = route.request().postDataJSON();
      let updated = 0;
      for (const { id, product } of rows) {
        const index = products.findIndex((entry) => entry.id === id);
        if (index < 0) {
          products.push({ ...product, id, revision });
        } else {
          products[index] = { ...product, id, revision };
          updated++;
        }
      }
      return route.fulfill({ json: { created: rows.length - updated, updated } });
    });
    const client = {
      id: "client",
      firstName: "Avery",
      lastName: "Smith",
      roles: ["client"],
    };
    const visitDate = "2026-03-01T10:00:00Z";
    const previousVisit = {
      id: "previous-visit",
      clientId: client.id,
      status: "completed",
      occurredAt: visitDate,
      clientSnapshot: {
        facilityId: location.id,
        incomeBand: null,
        income: [],
        expense: [],
        referralSource: null,
        presentingNeed: null,
        intakeDate: null,
        foodStampStatus: null,
        documentation: [],
        householdMembers: [{ memberId: "member", name: "Pat Smith", active: true }],
      },
      administrations: [],
      customFields: {},
    };
    let activeVisit: Omit<typeof previousVisit, "administrations"> & {
      administrations: object[];
      order?: object;
    } = { ...previousVisit, id: "", status: "in_progress" };
    const newClient = {
      ...client,
      ...previousVisit.clientSnapshot,
      id: "new-client",
      firstName: "Jordan",
      lastName: "",
    };
    await page.route("**/api/people", (route) => {
      expect(route.request().postDataJSON()).toMatchObject({
        firstName: "Jordan",
        roles: ["client"],
      });
      return route.fulfill({ status: 201, json: newClient });
    });
    await page.route(`**/api/people/${newClient.id}`, (route) =>
      route.fulfill({ json: newClient }),
    );
    await page.route(`**/api/people/${client.id}`, (route) =>
      route.fulfill({
        json: {
          ...client,
          ...previousVisit.clientSnapshot,
          legacyId: "P-123",
        },
      }),
    );
    await page.route("**/api/visits?*", (route) => {
      if (route.request().method() === "POST") {
        activeVisit = {
          ...previousVisit,
          id: new URL(route.request().url()).searchParams.get("id") ?? "",
          status: "in_progress",
        };
        return route.fulfill({ status: 201, json: activeVisit });
      }
      const { searchParams } = new URL(route.request().url());
      return route.fulfill({
        json: { items: searchParams.get("clientId") === newClient.id ? [] : [previousVisit] },
      });
    });
    await page.route("**/api/visits/*", (route) =>
      route.fulfill({
        json: route.request().url().endsWith(previousVisit.id) ? previousVisit : activeVisit,
      }),
    );
    await page.route("**/api/orders/locations", (route) =>
      route.fulfill({ json: [location, southLocation] }),
    );
    await page.route("**/api/orders/locations/available", (route) =>
      route.fulfill({ json: [location] }),
    );
    await page.route("**/api/orders/locations/north", (route) =>
      route.fulfill({
        json: {
          ...setup,
          forms: savedForms.map((form) =>
            form.name === "Pantry order"
              ? {
                  ...form,
                  categoryIds: [...form.categoryIds, ...additionalCategories.map(({ id }) => id)],
                }
              : form,
          ),
        },
      }),
    );
    await page.route("**/api/people/search?*", (route) => {
      const { searchParams } = new URL(route.request().url());
      if (searchParams.get("search") !== "Avery") {
        return route.fulfill({ json: { people: [], hasMore: false } });
      }
      if (!searchParams.has("type")) {
        return route.fulfill({ json: { people: [client], hasMore: false } });
      }
      expect(searchParams.get("type")).toBe("client");
      if (searchParams.get("cursor") === "next") {
        return route.fulfill({
          json: { people: [client], hasMore: false },
        });
      }
      return route.fulfill({
        json: {
          people: [{ ...client, id: "another-client", lastName: "Brown" }],
          cursor: "next",
          hasMore: true,
        },
      });
    });
    let orderDraft: unknown = null;
    let completedOrders = 0;
    const visitToReuse = { ...activeVisit, id: "00000000-0000-4000-8000-000000000043" };
    await page.route("**/api/orders/clients/*/open-visit", (route) =>
      route.fulfill({
        json: {
          visit: new URL(route.request().url()).pathname.endsWith("/client/open-visit")
            ? {
                id: visitToReuse.id,
                occurredAt: visitToReuse.occurredAt,
                hasDraft: Boolean(orderDraft),
              }
            : null,
        },
      }),
    );
    await page.route("**/api/orders/drafts/*", (route) => {
      if (route.request().method() === "PUT") {
        orderDraft = route.request().postDataJSON();
        return route.fulfill({ json: { visitId: activeVisit.id } });
      }
      return route.fulfill({ json: { draft: orderDraft } });
    });
    await page.route("**/api/orders", (route) => {
      completedOrders += 1;
      orderDraft = null;
      const { completeVisit } = route.request().postDataJSON();
      activeVisit = {
        ...activeVisit,
        status: completeVisit ? "completed" : "in_progress",
        administrations: [
          { serviceId: "pantry", serviceName: "Food pantry", quantity: 1, customFields: {} },
          { serviceId: "bus-pass", serviceName: "Bus pass", quantity: 1, customFields: {} },
        ],
        order: {
          serviceId: "pantry",
          facilityName: location.name,
          familySize: large.label,
          products: [{ productId: beans, name: "Beans", category: "Protein", quantity: 1 }],
          notes: "Substituted tuna for one can of beans.",
        },
      };
      return route.fulfill({
        status: 201,
        json: { visitId: activeVisit.id, visitCompleted: completeVisit },
      });
    });
    await page.route("**/api/orders/history", (route) =>
      route.fulfill({
        json: {
          items:
            orderDraft || completedOrders
              ? [
                  {
                    id: activeVisit.id,
                    clientId: client.id,
                    clientName: "Avery Smith",
                    facilityName: location.name,
                    status: orderDraft ? "in_progress" : "completed",
                    occurredAt: "2026-03-01T10:00:00Z",
                    createdAt: "2026-03-01T10:00:00Z",
                  },
                ]
              : [],
        },
      }),
    );

    await page.goto("/portal/");
    await page.getByRole("searchbox", { name: "Person" }).fill("Avery");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    const homeResults = page.getByRole("list", { name: "Matching people" });
    await expect(homeResults).toContainText("Avery Smith");
    await homeResults.getByText("Actions").click();
    await expect(homeResults.getByRole("link", { name: "Manage person" })).toHaveAttribute(
      "href",
      `/portal/people/${client.id}`,
    );

    await page.goto("/portal/orders/new");
    const ordersNavigation = page.getByRole("navigation", { name: "Orders section navigation" });
    await expect(ordersNavigation.getByRole("link", { name: "New order" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "New order", level: 1 })).toBeVisible();
    const findClient = page.getByRole("region", { name: "Find a client" });
    const newClientSection = page.getByRole("region", { name: "New client", exact: true });
    await expect(findClient.getByRole("searchbox", { name: "Client" })).toBeVisible();
    const addClient = newClientSection.getByRole("link", { name: "Add client" });
    await expect(addClient).toBeVisible();
    const progress = page.getByRole("list", { name: "Order progress" });
    const width = (element: typeof progress) =>
      element.evaluate((node) => node.getBoundingClientRect().width);
    const orderViewport = page.viewportSize();
    await page.setViewportSize({ width: 1920, height: 1080 });
    const findClientWidth = await width(progress);
    if (orderViewport) {
      await page.setViewportSize(orderViewport);
    }
    await expectNoAxeViolations(page);
    await addClient.click();
    await page.getByRole("textbox", { name: "First name" }).fill("Jordan");
    await page.getByRole("button", { name: "Create client and continue" }).click();
    await expect(page.getByRole("heading", { name: "Confirm visit for Jordan" })).toBeVisible();
    await expect(page.getByText(/There’s no previous visit/)).toBeVisible();
    await page.getByRole("button", { name: "Back to find client" }).click();
    await page.getByRole("searchbox", { name: "Client" }).fill("Avery");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByRole("button", { name: "Show more" }).click();
    await expect(page.getByRole("list", { name: "Matching clients" })).toContainText("Avery Brown");
    await page.getByRole("button", { name: "Start order for Avery Smith" }).click();
    await page.getByRole("link", { name: "Back to find client" }).click();
    await expect(page.getByRole("searchbox", { name: "Client" })).toHaveValue("Avery");
    await page.getByRole("button", { name: "Start order for Avery Smith" }).click();
    await expect(page).toHaveURL(/\?clientId=client$/);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "This client already has a visit in progress" }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    activeVisit = visitToReuse;
    let visitsCreated = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname === "/api/visits") {
        visitsCreated += 1;
      }
    });
    await page.getByRole("button", { name: "Add order to this visit" }).click();
    await expect(page).toHaveURL(new RegExp(`/portal/orders/${visitToReuse.id}$`));
    await expect(page.getByText("Household size on file: 2")).toBeVisible();
    expect(visitsCreated).toBe(0);
    const formChoice = page.getByRole("combobox", { name: "Order form" });
    await formChoice.selectOption({ label: "Produce only" });
    await expect(page.getByLabel("Protein: Beans quantity")).toHaveCount(0);
    await expect(page.getByLabel("Pickup method")).toHaveCount(0);
    await expect(page.getByLabel("Queue number")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Vegetarian" })).toHaveCount(0);
    await formChoice.selectOption({ label: "Pantry order" });
    await expect(page.getByLabel("Pickup method")).toHaveCount(0);
    await expect(page.getByLabel("Queue number")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Products", exact: true })).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Protein", exact: true })).toHaveCount(0);
    await page.getByRole("combobox", { name: /Family size/ }).selectOption(small.id);
    await expect(page.getByRole("group", { name: "Protein", exact: true })).toBeVisible();
    await page.getByRole("combobox", { name: /Family size/ }).selectOption("");
    await expect(page.getByRole("region", { name: "Products", exact: true })).toHaveCount(0);
    await page.getByRole("combobox", { name: /Family size/ }).selectOption(small.id);
    await expect(page).toHaveURL(/formId=.*familySizeOptionId=/);
    await page.reload();
    await expect(formChoice).toHaveValue(forms[0]?.id ?? "");
    await page.getByRole("checkbox", { name: "Call ahead" }).check();
    await expect(page.getByRole("combobox", { name: /Family size/ })).toHaveValue(small.id);
    const proteinGroup = page.getByRole("group", { name: "Protein", exact: true });
    const produceGroup = page.getByRole("group", { name: "Produce", exact: true });
    const beansQuantity = page.getByRole("combobox", { name: "Protein: Beans quantity" });
    const categoryPositions = () =>
      page
        .getByRole("region", { name: "Products", exact: true })
        .getByRole("group")
        .evaluateAll((groups) =>
          groups.map((group) => {
            const { left, top, bottom } = group.getBoundingClientRect();
            return { left, top, bottom };
          }),
        );
    const columnCount = async () =>
      new Set((await categoryPositions()).map(({ left }) => left)).size;
    await expect.poll(columnCount).toBe(2);
    if (orderViewport) {
      await page.setViewportSize({ width: 1920, height: 1080 });
      const products = page.getByRole("region", { name: "Products", exact: true });
      expect(await width(progress)).toBe(findClientWidth);
      expect(await width(products)).toBe(findClientWidth);
      await expect.poll(columnCount).toBe(2);
      const positions = await categoryPositions();
      const firstCategory = positions[0];
      expect(firstCategory).toBeDefined();
      expect(
        positions.some(
          ({ left, top }) =>
            firstCategory &&
            left > firstCategory.left &&
            top > firstCategory.top &&
            top < firstCategory.bottom,
        ),
      ).toBe(true);
      await expect(beansQuantity).toHaveCSS("height", "36px");
      await page.setViewportSize({ width: 390, height: 844 });
      await expect.poll(columnCount).toBe(1);
      await expect(beansQuantity).toHaveCSS("height", "36px");
      await page.setViewportSize(orderViewport);
    }
    const tunaQuantity = page.getByRole("combobox", { name: "Protein: Tuna quantity" });
    const addBeans = page.getByRole("button", { name: "Increase Protein: Beans quantity" });
    const removeBeans = page.getByRole("button", { name: "Decrease Protein: Beans quantity" });
    await expect(beansQuantity).toHaveCSS("background-image", "none");
    await expect(beansQuantity).toHaveCSS("padding-inline-end", "0px");
    await expect(beansQuantity.locator("option")).toHaveText(["0", "1", "2"]);
    await expect(removeBeans).toBeDisabled();
    await addBeans.click();
    await addBeans.click();
    await expect(beansQuantity).toHaveValue("2");
    await page.getByRole("button", { name: "Back to confirm visit" }).click();
    await expect(page).toHaveURL(new RegExp(`/portal/orders/${visitToReuse.id}\\?.*stage=confirm`));
    await expect(progress.locator('[aria-current="step"]')).toContainText("Confirm visit");
    await expect(
      page.getByRole("heading", { name: "Confirm visit for Avery Smith" }),
    ).toBeFocused();
    await expect(page.getByRole("button", { name: "Start a new visit" })).toHaveCount(0);
    await page.getByRole("button", { name: "Continue to take order" }).click();
    await expect(progress.locator('[aria-current="step"]')).toContainText("Take order");
    await expect(beansQuantity).toHaveValue("2");
    expect(visitsCreated).toBe(0);
    const proteinToggle = proteinGroup.locator("summary");
    await proteinToggle.press("Enter");
    await expect(beansQuantity).toBeHidden();
    await expect(proteinToggle).toContainText("2 of 2 selected");
    await proteinToggle.press("Space");
    await expect(beansQuantity).toHaveValue("2");
    await expect(addBeans).toBeDisabled();
    await expect(tunaQuantity).toBeDisabled();
    await removeBeans.click();
    await expect(tunaQuantity).toBeEnabled();
    await addBeans.click();
    const lettuceQuantity = page.getByRole("combobox", { name: "Produce: Lettuce quantity" });
    await expect(lettuceQuantity.locator("option")).toHaveCount(101);
    await page.getByRole("combobox", { name: /Family size/ }).selectOption(large.id);
    await expect(produceGroup.getByText("0 selected", { exact: true })).toBeVisible();
    await expect(produceGroup.getByText("Available", { exact: true })).toHaveCount(0);
    await expect(proteinGroup.getByText("Low stock", { exact: true })).toHaveClass(
      /text-amber-800/,
    );
    await expect(lettuceQuantity.locator("option")).toHaveCount(101);
    await expect(tunaQuantity.locator("option")).toHaveText(["0", "1", "2"]);
    await expect(beansQuantity.locator("option")).toHaveText(["0", "1", "2", "3"]);
    await page.getByRole("button", { name: "Add Protein write-in item" }).click();
    const writeIn = page.getByRole("textbox", { name: "Write-in item 1 for Protein" });
    await proteinToggle.click();
    await expect(writeIn).toBeHidden();
    const saveAndGather = page.getByRole("button", { name: "Save and gather order" });
    await saveAndGather.click();
    await expect(writeIn).toBeFocused();
    await writeIn.fill("Lentils");
    await page.getByRole("textbox", { name: "Protein notes" }).fill("No added salt.");
    const addWriteIn = page.getByRole("button", {
      name: "Increase Protein: write-in item 1 quantity",
    });
    await addWriteIn.click();
    await expect(tunaQuantity).toBeDisabled();
    await expect(addWriteIn).toBeDisabled();
    await page.getByRole("button", { name: "Decrease Protein: write-in item 1 quantity" }).click();
    await expect(tunaQuantity.locator("option")).toHaveText(["0", "1"]);
    await lettuceQuantity.selectOption("5");
    await expect(page.getByRole("button", { name: "Increase Food pantry quantity" })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Increase Bus pass quantity" }).click();
    await proteinToggle.click();
    await expect(writeIn).toBeHidden();
    await expectNoAxeViolations(page);
    await saveAndGather.click();
    await expect(page).toHaveURL(/stage=gather/);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Gather order for Avery Smith" })).toBeVisible();
    const gatherProtein = page.getByRole("list", { name: "Protein", exact: true });
    await expect(gatherProtein.getByRole("listitem")).toHaveText([
      "2 × Beans",
      "1 × Lentils (write-in)",
    ]);
    const gatherProduce = page.getByRole("list", { name: "Produce", exact: true });
    await expect(gatherProduce).toHaveText("5 × Lettuce");
    if (orderViewport) {
      const gatherColumnCount = async () => {
        const [protein, produce] = await Promise.all([
          gatherProtein.boundingBox(),
          gatherProduce.boundingBox(),
        ]);
        return protein && produce ? new Set([protein.x, produce.x]).size : 0;
      };
      await page.setViewportSize({ width: 1920, height: 1080 });
      await expect.poll(gatherColumnCount).toBe(2);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect.poll(gatherColumnCount).toBe(1);
      await page.setViewportSize(orderViewport);
    }
    await expect(page.getByRole("list", { name: "Additional resources" })).toHaveText(
      "1 × Bus pass",
    );
    await expect(page.getByRole("definition").filter({ hasText: /^Yes$/ })).toBeVisible();
    await ordersNavigation.getByRole("link", { name: "My orders" }).click();
    await expect(page.getByRole("cell", { name: "In progress", exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole("link", { name: "Avery Smith", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Gather order for Avery Smith" })).toBeVisible();
    await page.goto("/portal/orders/new?clientId=client");
    await page.getByRole("button", { name: "Resume in-progress order" }).click();
    await expect(page.getByText("2 × Beans")).toBeVisible();
    await page.getByRole("button", { name: "Back to take order" }).click();
    await expect(beansQuantity).toHaveValue("2");
    await saveAndGather.click();
    await expectNoAxeViolations(page);
    expect(completedOrders).toBe(0);
    const continueToComplete = page.getByRole("button", { name: "Continue to complete order" });
    await continueToComplete.click();
    await expect(page).toHaveURL(/stage=complete/);
    await page.goBack();
    await expect(page).toHaveURL(/stage=gather/);
    await page.goForward();
    await expect(page).toHaveURL(/stage=complete/);
    await page.getByRole("button", { name: "Back to gather order" }).click();
    await expect(page).toHaveURL(/stage=gather/);
    await continueToComplete.click();
    await expect(
      page.getByRole("heading", { name: "Complete order for Avery Smith" }),
    ).toBeVisible();
    await expect(page.getByRole("combobox", { name: /Family size/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Additional resources" })).toHaveCount(0);
    await expect(beansQuantity).toHaveValue("2");
    await expect(proteinGroup.getByRole("listitem").filter({ has: beansQuantity })).toHaveClass(
      /bg-brand-primary/,
    );
    const onlyOrdered = page.getByRole("checkbox", { name: "Only ordered products" });
    await expect(onlyOrdered).toBeChecked();
    await expect(beansQuantity).toBeVisible();
    await expect(tunaQuantity).toHaveCount(0);
    await onlyOrdered.uncheck();
    await expect(tunaQuantity).toBeVisible();
    await beansQuantity.selectOption("1");
    await tunaQuantity.selectOption("1");
    await expect(proteinGroup.getByRole("listitem").filter({ has: tunaQuantity })).toHaveClass(
      /bg-brand-primary/,
    );
    await onlyOrdered.check();
    await expect(tunaQuantity).toHaveValue("1");
    await page
      .getByRole("textbox", { name: "Order notes" })
      .fill("Substituted tuna for one can of beans.");
    await expectNoAxeViolations(page);

    const request = page.waitForRequest(
      (request) => new URL(request.url()).pathname === "/api/orders" && request.method() === "POST",
    );
    const completeVisit = page.getByRole("checkbox", { name: "Complete visit" });
    await expect(completeVisit).toBeChecked();
    await completeVisit.uncheck();
    await page.getByRole("button", { name: "Complete order" }).click();
    expect((await request).postDataJSON()).toMatchObject({
      id: activeVisit.id,
      clientId: client.id,
      facilityId: location.id,
      formId: forms[0]?.id,
      familySizeOptionId: large.id,
      customFields: { callAhead: true },
      completeVisit: false,
      notes: "Substituted tuna for one can of beans.",
      writeIns: [{ categoryId: category.id, name: "Lentils", quantity: 1 }],
      categoryNotes: [{ categoryId: category.id, note: "No added salt." }],
      products: [
        { productId: beans, quantity: 1 },
        { productId: tuna, quantity: 1 },
        { productId: lettuce, quantity: 5 },
      ],
      resources: [{ serviceId: "bus-pass", quantity: 1 }],
    });
    await expect(page.getByText("The visit is still in progress.")).toBeVisible();
    await expect(page.getByRole("link", { name: "View visit" })).toHaveAttribute(
      "href",
      `/portal/visits/${activeVisit.id}`,
    );
    await page.getByRole("link", { name: "View visit" }).click();
    const pantryAdministration = page.getByRole("region", { name: "Food pantry", exact: true });
    await expect(pantryAdministration.getByText("Order details", { exact: true })).toBeVisible();
    await expect(pantryAdministration.getByText("Beans · Protein")).toBeVisible();
    await expect(page.getByRole("region", { name: "Bus pass", exact: true })).not.toContainText(
      "Order details",
    );
    await page.goto("/portal/orders/history");
    await expect(page.getByRole("cell", { name: "Completed", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Avery Smith" })).toHaveAttribute(
      "href",
      `/portal/visits/${activeVisit.id}`,
    );
    await expectNoAxeViolations(page);
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Admin" })
      .click();
    await page.getByRole("link", { name: "Product categories", exact: true }).click();
    const table = page.getByRole("table");
    await expect(table.getByRole("columnheader", { name: small.label, exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Family size options" })).toBeVisible();
    await expect(table.getByRole("columnheader")).toHaveText([
      "Category",
      "No limit",
      small.label,
      large.label,
      "Write-ins",
      "Notes",
      "Actions",
    ]);
    await expect(table.getByRole("textbox", { name: "Product category 1 name" })).toHaveValue(
      "Produce",
    );
    await expect(table.getByRole("textbox", { name: "Product category 2 name" })).toHaveValue(
      "Protein",
    );
    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(table).toBeHidden();
    const proteinEditor = page.getByRole("button", { name: "Protein", exact: true });
    await proteinEditor.click();
    const mobileLimit = page.getByRole("spinbutton", {
      name: "Product category 2 limit for family size 1–2",
    });
    await mobileLimit.fill("3");
    await page.getByRole("button", { name: "Produce No limit" }).click();
    await expect(proteinEditor).toHaveAttribute("aria-expanded", "false");
    await expect(mobileLimit).toBeHidden();
    const mobileCategories = page.getByRole("list", { name: "Category allowances" });
    await expect(mobileCategories.getByRole("listitem").first()).toContainText("Produce");
    await expect(mobileCategories.getByRole("button", { name: /Reorder/ })).toHaveCount(0);
    await expectNoAxeViolations(page);
    if (viewport) {
      await page.setViewportSize(viewport);
    }
    await expect(mobileLimit).toHaveValue("3");
    await expect(page.getByRole("heading", { name: "Family size options" })).toBeVisible();
    await page.getByRole("button", { name: "Add family size option" }).click();
    await page.getByRole("textbox", { name: "Option 3" }).fill("Large household");
    await expect(table.getByRole("columnheader", { name: "Large household" })).toBeVisible();
    const allowance = page.getByRole("spinbutton", {
      name: "Product category 2 limit for family size Large household",
    });
    await allowance.fill("6");
    const noLimit = page.getByRole("checkbox", {
      name: "No limit for any family size, product category 2",
    });
    await noLimit.check();
    await expect(allowance).toHaveCount(0);
    const categorySave = page.waitForRequest(
      (request) =>
        new URL(request.url()).pathname === "/api/product-categories" && request.method() === "PUT",
    );
    await page.getByRole("button", { name: "Save product categories" }).click();
    expect((await categorySave).postDataJSON().configuration.categories).toEqual([
      produce,
      { ...category, limits: null },
    ]);
    await expect(page.getByText("Product categories saved.")).toBeVisible();
    await expect(noLimit).toBeChecked();
    await expectNoAxeViolations(page);

    await page.getByRole("link", { name: "Manage products" }).click();
    const inventoryFacility = page.getByRole("combobox", { name: "Facility" });
    await expect(inventoryFacility).toHaveValue("");
    await expect(page.getByRole("button", { name: "Add product" })).toHaveCount(0);
    await inventoryFacility.selectOption("south");
    await expect(page.getByText("No products yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Export CSV" })).toBeDisabled();
    await inventoryFacility.selectOption("north");
    await expect(page.getByRole("rowheader", { name: "Beans" })).toBeVisible();
    await page.getByRole("button", { name: "Add product" }).click();
    const editor = page.getByRole("row", { name: "New product" });
    await editor.getByRole("textbox", { name: "Product name" }).fill("Lentils");
    await editor.getByRole("combobox", { name: "Product category" }).selectOption(category.id);
    await editor.getByRole("combobox", { name: "Stock status" }).selectOption("on_hand");
    await editor.getByRole("spinbutton", { name: "Quantity on hand" }).fill("8");
    await expectNoAxeViolations(page);
    await editor.getByRole("button", { name: "Save product" }).click();
    await page.getByRole("button", { name: "Edit Lentils" }).click();
    const edit = page.getByRole("row", { name: "Editing Lentils" });
    await edit.getByRole("textbox", { name: "Product name" }).fill("Red lentils");
    await edit.getByRole("button", { name: "Save product" }).click();
    await expect(page.getByRole("rowheader", { name: "Red lentils" })).toBeVisible();
    const productSearch = page.getByRole("searchbox", { name: "Search products by name" });
    const categoryFilter = page.getByRole("combobox", { name: "Filter by category" });
    await expect(categoryFilter.getByRole("option")).toHaveText([
      "All categories",
      "Produce",
      "Protein",
    ]);
    const statusFilter = page.getByRole("combobox", { name: "Filter by stock status" });
    await productSearch.fill("  LENTILS ");
    await categoryFilter.selectOption(category.id);
    await statusFilter.selectOption("on_hand");
    await expect(page.getByText("Showing 1 of 2 products.")).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "Beans" })).toHaveCount(0);
    await expect(page.getByRole("rowheader", { name: "Red lentils" })).toBeVisible();
    const filteredExport = page.getByRole("button", { name: "Export filtered CSV" });
    const download = page.waitForEvent("download");
    await filteredExport.click();
    const csv = await download;
    expect(csv.suggestedFilename()).toBe("products.csv");
    expect(await readFile(await csv.path(), "utf8")).toBe(
      "\uFEFFname,category,status,quantity\r\nRed lentils,Protein,on_hand,8",
    );
    await statusFilter.selectOption("unavailable");
    await expect(page.getByText("No products match your filters.")).toBeVisible();
    await expect(filteredExport).toBeDisabled();
    await statusFilter.selectOption("on_hand");
    await categoryFilter.selectOption(produce.id);
    await expect(page.getByText("No products match your filters.")).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(productSearch).toBeFocused();
    await expect(page.getByRole("rowheader", { name: "Beans" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Export CSV", exact: true })).toBeEnabled();
    await page.getByRole("button", { name: "Import CSV" }).click();
    const chooseCsv = page.getByRole("button", { name: /Choose .*CSV/ });
    await expect(chooseCsv).toHaveText("Choose CSV file");
    await expect(chooseCsv).toBeFocused();
    const selectCsv = async (source: string) => {
      const chooser = page.waitForEvent("filechooser");
      await chooseCsv.click();
      await (
        await chooser
      ).setFiles({
        name: "products.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(source),
      });
    };
    await selectCsv(
      "name,category,status,quantity\nRice,Unknown,On hand,2\nBeans,Protein,Available,2\n",
    );
    await expect(page.getByText("products.csv", { exact: true })).toBeVisible();
    await expect(chooseCsv).toHaveText("Choose a different CSV");
    await page.getByRole("button", { name: "Preview CSV" }).click();
    await expect(page.getByText(/CSV record 2: Enter a category name/)).toBeVisible();
    await expect(page.getByText(/CSV record 3: Enter a whole-number quantity/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirm import" })).toHaveCount(0);
    await selectCsv(
      'category,name,status,quantity\nProtein,"Beans, canned",Low stock,\nProduce,beans,On hand,0\n',
    );
    await page.getByRole("button", { name: "Preview CSV" }).click();
    await expect(page.getByText("1 to add, 1 to update.")).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "Beans, canned" })).toHaveCount(0);
    await expectNoAxeViolations(page);
    const importing = page.waitForRequest("**/api/facilities/north/products/import");
    await page.getByRole("button", { name: "Confirm import" }).click();
    expect((await importing).postDataJSON().rows).toMatchObject([
      {
        revision: null,
        product: { name: "Beans, canned", categoryId: category.id, status: "low_stock" },
      },
      {
        id: beans,
        revision,
        product: { name: "beans", categoryId: produce.id, status: "on_hand", quantity: 0 },
      },
    ]);
    await expect(page.getByText("CSV import complete: 1 added, 1 updated.")).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "Beans, canned" })).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "beans", exact: true })).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "Red lentils" })).toBeVisible();
    await expectNoAxeViolations(page);
    await inventoryFacility.selectOption("south");
    await expect(page.getByText("No products yet.")).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "Red lentils" })).toHaveCount(0);

    await page.goto("/portal/facilities/north");
    await expect(page.getByRole("heading", { name: "North pantry" })).toBeVisible();
    const tabs = page.getByRole("tablist", { name: "Facility sections" });
    await expect(tabs.getByRole("tab", { name: "Details", selected: true })).toBeVisible();
    await tabs.getByRole("tab", { name: "Services" }).click();
    await expect(page.getByRole("checkbox", { name: "Bus pass" })).toBeVisible();
    await page.getByRole("checkbox", { name: "Bus pass" }).check();
    const serviceRequest = page.waitForRequest(
      (request) =>
        request.method() === "PATCH" && new URL(request.url()).pathname === "/api/facilities/north",
    );
    await page.getByRole("button", { name: "Save services" }).click();
    expect((await serviceRequest).postDataJSON()).toEqual({ services: ["Bus pass"] });
    await expect(page.getByText("Facility services saved.")).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole("link", { name: "Order forms" }).click();
    const operations = page.locator("details").filter({
      has: page.locator("summary").getByText("Operations", { exact: true }),
    });
    await expect(operations.getByRole("link")).toHaveText([
      "Facilities",
      "Order forms",
      "Product categories",
      "Products",
      "Service categories",
      "Service types",
      "Visits",
    ]);
    const formsTable = page.getByRole("table", { name: "Order forms" });
    await expect(formsTable.getByRole("rowheader", { name: "Pantry order" })).toBeVisible();
    await expect(page).toHaveURL(/\/portal\/order-forms$/);
    await formsTable.getByRole("button", { name: "Edit Pantry order" }).click();
    await expect(page.getByRole("heading", { name: "Edit order form" })).toBeFocused();
    await page.getByRole("checkbox", { name: southLocation.name }).check();
    await expect(page.getByRole("article", { name: "Pickup method" })).toHaveCount(0);
    await page
      .getByRole("article", { name: "Call ahead" })
      .getByRole("button", { name: "Remove field Call ahead" })
      .click();
    const addField = page.getByRole("button", { name: "Add field", exact: true });
    await expect(addField).toBeFocused();
    await expect(page.getByRole("textbox", { name: /Field key/ })).toHaveCount(0);
    await addField.click();
    const newField = page.getByRole("article", { name: "New custom field" });
    const fieldLabel = newField.getByRole("textbox", { name: /Label/ });
    await expect(fieldLabel).toBeFocused();
    const fieldType = newField.getByRole("combobox", { name: "Field type" });
    await fieldType.selectOption("select");
    await expect(newField.getByRole("button", { name: "Add option" })).toBeVisible();
    await fieldType.selectOption("long_text");
    await fieldLabel.fill("Distribution note");
    await page
      .getByRole("article", { name: "Distribution note" })
      .getByRole("textbox", { name: /Label/ })
      .fill("Handoff note");
    await page.getByRole("button", { name: "Move Produce up" }).click();
    const saveFormRequest = () =>
      page.waitForRequest(
        (request) =>
          new URL(request.url()).pathname === "/api/order-forms" && request.method() === "PUT",
      );
    const editRequest = saveFormRequest();
    await page.getByRole("button", { name: "Save order form" }).click();
    expect((await editRequest).postDataJSON().forms).toMatchObject([
      {
        name: "Pantry order",
        categoryIds: [produce.id, category.id],
        facilityIds: [location.id, southLocation.id],
        customFields: [
          {
            key: expect.stringMatching(/^field_[a-f0-9]{32}$/),
            label: "Handoff note",
            fieldType: "long_text",
            options: [],
          },
        ],
      },
      forms[1],
    ]);
    await page.getByRole("button", { name: "Add order form" }).click();
    await page.getByRole("textbox", { name: "Form name" }).fill("Protein pickup");
    await page.getByRole("combobox", { name: "Primary service" }).selectOption(primaryService.id);
    const categoryPicker = page.getByRole("combobox", { name: "Category to add" });
    await expect(categoryPicker.getByRole("option")).toHaveText([
      "Choose a category",
      "Produce",
      "Protein",
    ]);
    await categoryPicker.selectOption(category.id);
    await page.getByRole("button", { name: "Add category", exact: true }).click();
    const addAll = page.getByRole("button", { name: "Add all categories" });
    await addAll.click();
    await expect(addAll).toBeDisabled();
    const formRequest = saveFormRequest();
    await expectNoAxeViolations(page);
    await page.getByRole("button", { name: "Save order form" }).click();
    expect((await formRequest).postDataJSON().forms).toMatchObject([
      { name: "Pantry order", categoryIds: [produce.id, category.id] },
      { name: "Produce only", categoryIds: [produce.id] },
      {
        name: "Protein pickup",
        categoryIds: [category.id, produce.id],
        serviceId: primaryService.id,
      },
    ]);
    await expect(page.getByText("Order forms saved.")).toBeVisible();
    await expect(formsTable.getByRole("rowheader", { name: "Protein pickup" })).toBeVisible();
    await expectNoAxeViolations(page);
    for (const name of ["Protein pickup", "Produce only", "Pantry order"]) {
      page.once("dialog", (dialog) => dialog.accept());
      await formsTable.getByRole("button", { name: `Delete ${name}` }).click();
      await expect(formsTable.getByRole("rowheader", { name })).toHaveCount(0);
    }
    await expect(
      page.getByText("Add an order form and assign it to the locations that should use it."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Add order form" })).toBeEnabled();
    await page.goto(`/portal/orders/new?clientId=${client.id}`);
    await page.getByRole("button", { name: "Start a new visit" }).click();
    await page.getByRole("button", { name: "Update copied details" }).click();
    await expect(page).toHaveURL(/previousVisitId=previous-visit/);
    await expect(
      page.getByText("Review and update the details copied from the previous visit."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Create visit and continue" }).click();
    await expect(
      page.getByText("This location has no order forms and cannot take orders."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Complete order" })).toHaveCount(0);
    const newVisitUrl = page.url();
    const countAfterCreation = visitsCreated;
    await page.getByRole("button", { name: "Back to confirm visit" }).click();
    await page.getByRole("button", { name: "Continue to take order" }).click();
    await expect(page).toHaveURL(newVisitUrl);
    expect(visitsCreated).toBe(countAfterCreation);
  });
}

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
