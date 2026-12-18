import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import {
  visitSchema,
  orderFormsSettingsSchema,
  myOrdersSchema,
  peopleSearchResponseSchema,
  managedProductSchema,
  managedProductsSchema,
  productCategoriesVersionSchema,
  type CompleteOrder,
  type ProductCategoriesConfiguration,
  type ProductImport,
  type ProductInput,
} from "@thecaringplace/open-pantry-contracts";
import { registerOrderRoutes } from "@thecaringplace/open-pantry-portal-api/orders/routes.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { registerVisitRoutes } from "@thecaringplace/open-pantry-portal-api/visits/routes.js";
import { registerPeopleRoutes } from "@thecaringplace/open-pantry-portal-api/people/routes.js";
import Fastify from "fastify";
import { afterAll, beforeAll, it } from "vitest";
import { connectTestPersistence } from "./support/persistence.js";

const database = new PGlite();
let app: PantryFastifyInstance;
let closePersistence: (() => Promise<void>) | undefined;
let settingsDirectory: string;
const categoryId = randomUUID();
const northFormId = randomUUID();
const small = { id: randomUUID(), label: "1–2" };
const large = { id: randomUUID(), label: "3+" };
const configuration: ProductCategoriesConfiguration = {
  familySizeOptions: [small, large],
  categories: [
    {
      id: categoryId,
      name: "Produce",
      allowWriteIns: true,
      allowNotes: true,
      limits: { [small.id]: 2, [large.id]: 4 },
    },
  ],
};
const orderDetails: CompleteOrder = {
  id: randomUUID(),
  clientId: "client",
  facilityId: "north",
  formId: northFormId,
  familySizeOptionId: small.id,
  customFields: {},
  notes: "Requested a referral.",
  products: [],
  resources: [{ serviceId: "referrals", quantity: 2 }],
};

beforeAll(async () => {
  const { persistence, close } = await connectTestPersistence(database, async (id) => ({
    role: id,
    colorMode: "system",
    emailVerified: true,
    status: "active",
  }));
  closePersistence = close;
  await persistence.migrate();
  await database.exec(`
    insert into "user" (id) values ('volunteer'), ('admin'), ('user');
    insert into facilities (id, name, services, hours) values
      ('north', 'North pantry', '["Referrals","vouchers","Inactive"]', '{}'),
      ('south', 'South pantry', '["Diapers"]', '{}');
    insert into "serviceCategories" (id, name, requirements) values ('resources', 'Resources', '{}');
    insert into "serviceDefinitions" (id, name, "categoryId", active) values
      ('referrals', 'Referrals', 'resources', true), ('vouchers', 'Vouchers', 'resources', true),
       ('inactive', 'Inactive', 'resources', false), ('diapers', 'Diapers', 'resources', true),
       ('pantry', 'Food pantry', 'resources', true);
    insert into people (id, "firstName", "lastName", "legacyId", "facilityId", roles, "userId") values
      ('client', 'Casey', 'Example', 'P-123', 'north', array['client'], null),
       ('client-2', 'Casey', 'Example', 'P-234', 'north', array['client'], null),
       ('donor', 'Casey', 'Example', null, null, array['donor'], null),
      ('worker', 'Riley', 'Example', null, null, array['volunteer'], 'volunteer');
    insert into "householdMembers" (id, "personId", name, active) values
      ('member', 'client', 'Pat', true), ('inactive-member', 'client', 'Taylor', false);
  `);
  // The fake identity only supplies the session fields read by these routes.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const auth = {
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get("x-test-user");
        return id ? { user: { id, name: id, email: `${id}@example.test` } } : null;
      },
    },
  } as unknown as PantryAuth;
  settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-orders-test-"));
  const settings = new SettingsStore(settingsDirectory);
  await settings.initialize();
  await settings.writeRoleAccess({
    roles: [
      { id: "volunteer", label: "Volunteer", permissions: ["writeContent"] },
      { id: "user", label: "Read only", permissions: ["readContent"] },
      { id: "fundraiser", label: "Fundraiser", permissions: ["manageFundraising"] },
    ],
  });
  app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error: { statusCode?: number }, _request, reply) =>
    sendProblem(reply, error.statusCode ?? 500, "The request could not be processed."),
  );
  registerOrderRoutes(app, auth, persistence, settings);
  registerPeopleRoutes(app, auth, persistence, settings);
  registerVisitRoutes(app, auth, persistence, settings);
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await closePersistence?.();
  await database.close();
  if (settingsDirectory) {
    await rm(settingsDirectory, { recursive: true, force: true });
  }
});

const volunteer = { "x-test-user": "volunteer" };
const admin = { "x-test-user": "admin" };
const visitDate = "2026-12-01T10:00:00.000Z";

async function startVisit(id: string, headers = volunteer) {
  const response = await app.inject({
    method: "POST",
    url: `/visits?id=${id}`,
    headers,
    payload: {
      occurredAt: visitDate,
      clientId: "client",
      status: "in_progress",
      legacyId: "",
      performedByVolunteerId: null,
      administrations: [],
      clientSnapshot: null,
      customFields: {},
    },
  });
  assert.equal(response.statusCode, 201, response.body);
  const visit = visitSchema.parse(response.json());
  assert.equal(visit.id, id);
  assert.equal(visit.status, "in_progress");
  return visit;
}

async function saveDraft(order: CompleteOrder, headers = volunteer) {
  const response = await app.inject({
    method: "PUT",
    url: `/orders/drafts/${order.id}`,
    headers,
    payload: order,
  });
  assert.equal(response.statusCode, 200, response.body);
}

it("requires write content to take orders and operations management to edit the catalog", async () => {
  const searchUrl = "/people/search?type=client&search=Casey";
  assert.equal((await app.inject(searchUrl)).statusCode, 401);
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/orders",
        headers: { "x-test-user": "user" },
        payload: orderDetails,
      })
    ).statusCode,
    403,
  );
  const page = await app.inject({
    url: `${searchUrl}&pageSize=1`,
    headers: admin,
  });
  assert.equal(page.statusCode, 200, page.body);
  assert.doesNotMatch(page.body, /"(?:client|legacyId|facilityId|familySize)":/);
  const { people, cursor } = peopleSearchResponseSchema.parse(page.json());
  assert.deepEqual(people, [
    {
      id: "client",
      firstName: "Casey",
      middleName: "",
      lastName: "Example",
      roles: ["client"],
    },
  ]);
  assert.ok(cursor);
  const next = await app.inject({
    url: `${searchUrl}&pageSize=1&cursor=${encodeURIComponent(cursor)}`,
    headers: admin,
  });
  assert.equal(next.statusCode, 200, next.body);
  const nextResults = peopleSearchResponseSchema.parse(next.json());
  assert.deepEqual(
    nextResults.people.map(({ id }) => id),
    ["client-2"],
  );
  assert.equal(nextResults.hasMore, false);
  const byClientId = await app.inject({
    url: "/people/search?type=client&search=P-123",
    headers: volunteer,
  });
  assert.deepEqual(
    peopleSearchResponseSchema.parse(byClientId.json()).people.map(({ id }) => id),
    ["client"],
  );
  const fundraiserSearch = await app.inject({
    url: searchUrl,
    headers: { "x-test-user": "fundraiser" },
  });
  assert.equal(fundraiserSearch.statusCode, 200, fundraiserSearch.body);
  assert.deepEqual(peopleSearchResponseSchema.parse(fundraiserSearch.json()).people, []);
  const readOnlySearch = await app.inject({ url: searchUrl, headers: { "x-test-user": "user" } });
  assert.equal(readOnlySearch.statusCode, 200, readOnlySearch.body);
  const readOnlyPeople = peopleSearchResponseSchema.parse(readOnlySearch.json()).people;
  assert.deepEqual(
    readOnlyPeople.map(({ id }) => id),
    ["client", "client-2"],
  );
  assert.equal(
    (await app.inject({ url: "/orders/history", headers: { "x-test-user": "user" } })).statusCode,
    403,
  );
  assert.equal(
    (
      await app.inject({
        method: "PUT",
        url: "/product-categories",
        headers: volunteer,
        payload: { revision: null, configuration },
      })
    ).statusCode,
    403,
  );
  assert.equal(
    (await app.inject({ url: "/facilities/north/products", headers: volunteer })).statusCode,
    403,
  );
});

it("validates facility stock, category limits and location services before recording a visit", async () => {
  const initial = await app.inject({ url: "/product-categories", headers: admin });
  assert.equal(initial.statusCode, 200, initial.body);
  const defaults = productCategoriesVersionSchema.parse(initial.json());
  assert.equal(defaults.revision, null);
  const { familySizeOptions, categories: defaultCategories } = defaults.configuration;
  assert.deepEqual(
    familySizeOptions.map(({ label }) => label),
    ["1–2", "3–4", "5–6", "7+"],
  );
  const allowances = (name: string) => {
    const category = defaultCategories.find((entry) => entry.name === name);
    assert.ok(category, `Missing paper form category: ${name}`);
    const { limits } = category;
    return limits && familySizeOptions.map(({ id }) => limits[id]);
  };
  assert.deepEqual(allowances("Canned Vegetables"), [2, 3, 4, 4]);
  assert.deepEqual(allowances("Soup"), [3, 4, 4, 5]);
  assert.deepEqual(allowances("Baby Nonfood"), [1, 1, 1, 1]);
  assert.deepEqual(allowances("Baby Food"), [2, 2, 2, 2]);
  assert.deepEqual(allowances("Meat"), [2, 2, 3, 3]);
  assert.equal(allowances("Produce"), null);

  const save = await app.inject({
    method: "PUT",
    url: "/product-categories",
    headers: admin,
    payload: { revision: null, configuration },
  });
  assert.equal(save.statusCode, 200, save.body);
  const { revision } = save.json();
  assert.deepEqual(
    JSON.parse(await readFile(join(settingsDirectory, "product-categories.json"), "utf8")),
    { revision, configuration },
  );
  const saved = await app.inject({ url: "/product-categories", headers: admin });
  assert.equal(saved.statusCode, 200, saved.body);
  assert.deepEqual(saved.json(), { revision, configuration });
  const savedForm = await app.inject({
    method: "PUT",
    url: "/order-forms",
    headers: admin,
    payload: {
      revision: null,
      forms: [
        {
          id: northFormId,
          name: "Pantry order",
          serviceId: "pantry",
          categoryIds: [categoryId],
          facilityIds: ["north"],
        },
      ],
    },
  });
  assert.equal(savedForm.statusCode, 200, savedForm.body);
  const postProduct = (product: ProductInput, facilityId = "north") =>
    app.inject({
      method: "POST",
      url: `/facilities/${facilityId}/products`,
      headers: admin,
      payload: product,
    });
  const create = async (product: ProductInput, facilityId?: string) => {
    const response = await postProduct(product, facilityId);
    assert.equal(response.statusCode, 201, response.body);
    return managedProductSchema.parse(response.json());
  };
  const apples: ProductInput = { name: "Apples", status: "on_hand", quantity: 3, categoryId };
  const counted = await create(apples);
  const southApples = await create({ ...apples, quantity: 9 }, "south");
  assert.equal((await postProduct(apples, "missing")).statusCode, 404);
  assert.equal((await postProduct({ ...apples, name: " apples " })).statusCode, 409);
  const { id: countedId } = counted;
  const { id: availableId } = await create({
    name: "Carrots",
    status: "available",
    categoryId,
  });
  const { id: lowStockId } = await create({
    name: "Kale",
    status: "low_stock",
    categoryId,
  });
  const { id: unavailableId } = await create({
    name: "Pears",
    status: "unavailable",
    categoryId,
  });
  const list = (facilityId = "north") =>
    app.inject({ url: `/facilities/${facilityId}/products`, headers: admin });
  const checkout: CompleteOrder = {
    ...orderDetails,
    products: [
      { productId: countedId, quantity: 1 },
      { productId: lowStockId, quantity: 1 },
    ],
  };
  const load = (id: string) => app.inject({ url: `/orders/locations/${id}`, headers: volunteer });
  const submit = (changes: Partial<CompleteOrder> = {}, headers = volunteer) =>
    app.inject({
      method: "POST",
      url: "/orders",
      headers,
      payload: { ...checkout, ...changes },
    });
  assert.deepEqual((await load("north")).json().resources, [
    { id: "referrals", name: "Referrals" },
    { id: "vouchers", name: "Vouchers" },
  ]);
  assert.deepEqual((await load("south")).json().resources, [{ id: "diapers", name: "Diapers" }]);
  assert.deepEqual(managedProductsSchema.parse((await list("south")).json()), [southApples]);
  assert.equal((await list("missing")).statusCode, 404);
  assert.deepEqual((await load("south")).json().catalog.categories[0].products, [
    { id: southApples.id, name: "Apples", status: "on_hand", quantity: 9 },
  ]);
  assert.match((await submit()).json().detail, /Start a visit/);
  await startVisit(checkout.id);
  await startVisit(checkout.id);
  assert.equal((await submit({}, admin)).statusCode, 409);
  assert.match((await submit()).json().detail, /Save the order/);
  await saveDraft(checkout);
  const draftUrl = `/orders/drafts/${checkout.id}`;
  assert.deepEqual((await app.inject({ url: draftUrl, headers: volunteer })).json(), {
    draft: checkout,
  });
  assert.deepEqual((await app.inject({ url: draftUrl, headers: admin })).json(), { draft: null });
  const startedVisit = visitSchema.parse(
    (await app.inject({ url: `/visits/${checkout.id}`, headers: admin })).json(),
  );
  assert.equal(startedVisit.status, "in_progress");
  assert.ok(!startedVisit.order);
  assert.deepEqual(startedVisit.administrations, []);
  assert.deepEqual(
    managedProductsSchema.parse((await list()).json()).find(({ id }) => id === countedId),
    counted,
  );

  assert.equal(
    (
      await submit({
        products: [
          { productId: countedId, quantity: 2 },
          { productId: availableId, quantity: 1 },
        ],
      })
    ).statusCode,
    409,
  );
  await saveDraft({ ...checkout, familySizeOptionId: large.id });
  assert.equal(
    (
      await submit({
        familySizeOptionId: large.id,
        products: [{ productId: countedId, quantity: 4 }],
      })
    ).statusCode,
    409,
  );
  await saveDraft(checkout);
  assert.equal((await submit({ familySizeOptionId: randomUUID() })).statusCode, 409);
  assert.equal(
    (await submit({ writeIns: [{ categoryId, name: "Peaches", quantity: 1 }] })).statusCode,
    409,
  );
  assert.equal(
    (await submit({ products: [{ productId: randomUUID(), quantity: 1 }] })).statusCode,
    409,
  );
  assert.equal(
    (await submit({ products: [{ productId: southApples.id, quantity: 1 }] })).statusCode,
    409,
  );
  assert.equal(
    (await submit({ products: [{ productId: unavailableId, quantity: 1 }] })).statusCode,
    409,
  );
  assert.equal(
    (await submit({ resources: [{ serviceId: "diapers", quantity: 1 }] })).statusCode,
    409,
  );
  const duplicateService = await submit({ resources: [{ serviceId: "pantry", quantity: 2 }] });
  assert.equal(duplicateService.statusCode, 409);
  assert.match(duplicateService.json().detail, /primary service is already included/);
  const pendingVisit = visitSchema.parse(
    (await app.inject({ url: `/visits/${checkout.id}`, headers: admin })).json(),
  );
  assert.equal(pendingVisit.status, "in_progress");
  assert.equal(pendingVisit.order, undefined);
  const completed = await submit();
  assert.equal(completed.statusCode, 201, completed.body);
  assert.deepEqual((await app.inject({ url: draftUrl, headers: volunteer })).json(), {
    draft: null,
  });
  assert.deepEqual(completed.json(), { visitId: checkout.id, visitCompleted: true });
  assert.equal((await submit()).statusCode, 201);
  const after = (await load("north")).json();
  assert.deepEqual(after.catalog.categories[0].products, [
    { id: countedId, name: "Apples", status: "on_hand", quantity: 2 },
    { id: availableId, name: "Carrots", status: "available" },
    { id: lowStockId, name: "Kale", status: "low_stock" },
    { id: unavailableId, name: "Pears", status: "unavailable" },
  ]);
  assert.deepEqual(managedProductsSchema.parse((await list("south")).json()), [southApples]);
  const edit = (version: string, product: ProductInput = apples, facilityId = "north") =>
    app.inject({
      method: "PUT",
      url: `/facilities/${facilityId}/products/${countedId}`,
      headers: admin,
      payload: { revision: version, product },
    });
  assert.equal((await edit(counted.revision)).statusCode, 409);
  const current = managedProductSchema.parse((await list()).json()[0]);
  assert.equal(current.status, "on_hand");
  assert.equal(current.quantity, 2);
  assert.equal((await edit(current.revision, apples, "south")).statusCode, 409);
  assert.equal((await edit(current.revision, { ...apples, name: "CARROTS" })).statusCode, 409);
  assert.equal(
    (await edit(current.revision, { ...apples, categoryId: randomUUID() })).statusCode,
    409,
  );
  assert.equal((await edit(current.revision)).statusCode, 200);
  const removedProduct = await create({ ...apples, name: "Oranges" });
  const removal = (version: string) =>
    app.inject({
      method: "DELETE",
      url: `/facilities/north/products/${removedProduct.id}?revision=${version}`,
      headers: admin,
    });
  assert.equal((await removal(randomUUID())).statusCode, 409);
  assert.equal((await removal(removedProduct.revision)).statusCode, 204);
  const saveConfiguration = (version: string | null, categories = configuration.categories) =>
    app.inject({
      method: "PUT",
      url: "/product-categories",
      headers: admin,
      payload: { revision: version, configuration: { ...configuration, categories } },
    });
  const stale = await saveConfiguration(null, []);
  assert.equal(stale.statusCode, 409);
  assert.match(stale.json().detail, /changed while you were editing/);
  const removed = await saveConfiguration(revision, []);
  assert.equal(removed.statusCode, 409);
  assert.match(removed.json().detail, /before deleting them: Produce/);
  // Simulate a product referencing a category missing before this edit, e.g. after restoring settings.
  const unmatchedProduct = randomUUID();
  await database.query(
    `insert into products (id, "categoryId", name, status, revision, "facilityId")
     values ($1, $2, 'Unmatched product', 'available', $3, 'north')`,
    [unmatchedProduct, randomUUID(), randomUUID()],
  );
  const unlimited = configuration.categories.map((category) => ({ ...category, limits: null }));
  assert.equal((await saveConfiguration(revision, unlimited)).statusCode, 200);
  assert.ok(
    managedProductsSchema.parse((await list()).json()).some(({ id }) => id === unmatchedProduct),
  );
  assert.equal((await load("north")).json().catalog.categories[0].products[0].quantity, 3);
  const visitResponse = await app.inject({ url: `/visits/${checkout.id}`, headers: admin });
  assert.equal(visitResponse.statusCode, 200, visitResponse.body);
  const visit = visitSchema.parse(visitResponse.json());
  assert.equal(visit.status, "completed");
  assert.equal(visit.occurredAt, visitDate);
  assert.equal(visit.performedByVolunteerId, "worker");
  assert.equal(visit.createdBy, "volunteer");
  assert.deepEqual(
    visit.administrations.map(({ serviceId, quantity }) => ({ serviceId, quantity })),
    [{ serviceId: "pantry", quantity: 1 }, ...checkout.resources],
  );
  assert.deepEqual(visit.order, {
    createdBy: "volunteer",
    serviceId: "pantry",
    form: { id: northFormId, name: "Pantry order" },
    writeIns: [],
    categoryNotes: [],
    facilityId: "north",
    facilityName: "North pantry",
    familySize: small.label,
    customFieldSummary: [],
    notes: checkout.notes,
    products: [
      { productId: countedId, name: "Apples", category: "Produce", quantity: 1 },
      { productId: lowStockId, name: "Kale", category: "Produce", quantity: 1 },
    ],
  });

  const secondId = randomUUID();
  const otherUsersId = randomUUID();
  const otherVisit = await startVisit(otherUsersId);
  const openVisitUrl = "/orders/clients/client/open-visit";
  assert.deepEqual((await app.inject({ url: openVisitUrl, headers: admin })).json(), {
    visit: { id: otherVisit.id, occurredAt: otherVisit.occurredAt, hasDraft: false },
  });
  await startVisit(secondId);
  await saveDraft({ ...checkout, id: secondId });
  await saveDraft({ ...checkout, id: otherUsersId, products: [] }, admin);
  assert.equal(
    (
      await app.inject({
        method: "PUT",
        url: `/orders/drafts/${otherUsersId}`,
        headers: volunteer,
        payload: { ...checkout, id: otherUsersId },
      })
    ).statusCode,
    409,
  );
  assert.equal(
    (
      await submit({
        id: secondId,
        products: [
          { productId: availableId, quantity: 100 },
          { productId: lowStockId, quantity: 2 },
        ],
      })
    ).statusCode,
    201,
  );
  const leaveOpen = await submit({ id: otherUsersId, products: [], completeVisit: false }, admin);
  assert.equal(leaveOpen.statusCode, 201);
  assert.deepEqual(leaveOpen.json(), { visitId: otherUsersId, visitCompleted: false });
  const retry = await submit({ id: otherUsersId, products: [] }, admin);
  assert.deepEqual(retry.json(), leaveOpen.json());
  const reusedVisit = visitSchema.parse(
    (await app.inject({ url: `/visits/${otherUsersId}`, headers: admin })).json(),
  );
  assert.equal(reusedVisit.createdBy, "volunteer");
  assert.equal(reusedVisit.status, "in_progress");
  assert.equal(reusedVisit.order?.createdBy, "admin");
  assert.deepEqual((await app.inject({ url: openVisitUrl, headers: admin })).json(), {
    visit: null,
  });
  const draftId = randomUUID();
  await startVisit(draftId, admin);
  await saveDraft({ ...checkout, id: draftId });
  await startVisit(randomUUID());

  const history = await app.inject({ url: "/orders/history?pageSize=1", headers: volunteer });
  assert.equal(history.statusCode, 200, history.body);
  const firstPage = myOrdersSchema.parse(history.json());
  assert.deepEqual(
    firstPage.items.map(({ createdAt: _createdAt, ...order }) => order),
    [
      {
        id: draftId,
        clientId: "client",
        clientName: "Casey Example",
        facilityName: "North pantry",
        status: "in_progress",
        occurredAt: visitDate,
      },
    ],
  );
  assert.ok(firstPage.cursor);
  const nextPage = await app.inject({
    url: `/orders/history?pageSize=2&cursor=${firstPage.cursor}`,
    headers: volunteer,
  });
  assert.equal(nextPage.statusCode, 200, nextPage.body);
  assert.deepEqual(
    myOrdersSchema.parse(nextPage.json()).items.map(({ id, status }) => ({ id, status })),
    [
      { id: secondId, status: "completed" },
      { id: checkout.id, status: "completed" },
    ],
  );
  const adminHistory = await app.inject({ url: "/orders/history", headers: admin });
  assert.deepEqual(
    myOrdersSchema.parse(adminHistory.json()).items.map(({ id }) => id),
    [otherUsersId],
  );

  const before = managedProductsSchema.parse((await list()).json());
  const appleStock = before.find(({ id }) => id === countedId);
  assert.ok(appleStock);
  const rows: ProductImport["rows"] = [
    {
      id: countedId,
      revision: appleStock.revision,
      product: { ...apples, name: "apples", quantity: 0 },
    },
    {
      id: randomUUID(),
      revision: null,
      product: { name: "Imported kale", categoryId, status: "low_stock" },
    },
  ];
  const importRows = (entries = rows, headers = admin, facilityId = "north") =>
    app.inject({
      method: "POST",
      url: `/facilities/${facilityId}/products/import`,
      headers,
      payload: { rows: entries },
    });
  assert.equal((await importRows(rows, volunteer)).statusCode, 403);
  assert.equal((await importRows(rows, admin, "south")).statusCode, 409);
  assert.equal((await importRows([...rows, ...rows])).statusCode, 400);
  assert.equal(
    (
      await importRows([
        ...rows,
        {
          id: randomUUID(),
          revision: null,
          product: { name: "Unknown", categoryId: randomUUID(), status: "available" },
        },
      ])
    ).statusCode,
    409,
  );
  assert.equal(
    (
      await importRows([
        ...rows,
        { id: randomUUID(), revision: null, product: { ...apples, name: "KALE" } },
      ])
    ).statusCode,
    409,
  );
  assert.deepEqual((await list()).json(), before);
  const imported = await importRows();
  assert.equal(imported.statusCode, 200, imported.body);
  assert.deepEqual(imported.json(), { created: 1, updated: 1 });
  const afterImport = managedProductsSchema.parse((await list()).json());
  for (const { id, product } of rows) {
    const savedProduct = afterImport.find((entry) => entry.id === id);
    assert.ok(savedProduct);
    assert.deepEqual(savedProduct, { ...product, id, revision: savedProduct.revision });
  }
  assert.equal((await importRows()).statusCode, 409);
  assert.deepEqual((await list()).json(), afterImport);
});

it("returns seeded text IDs from the open visit lookup", async () => {
  const id = "seed-42-30d2130b-client-1572";
  await database.query(
    `insert into visits (id, "occurredAt", status, "legacyId", "clientId")
     values ($1, $2, 'in_progress', '', 'client-2')`,
    [id, visitDate],
  );

  const response = await app.inject({
    url: "/orders/clients/client-2/open-visit",
    headers: admin,
  });
  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual(response.json(), {
    visit: { id, occurredAt: visitDate, hasDraft: false },
  });
});

it("accepts seeded text visit IDs for order drafts", async () => {
  const id = "seed-order-draft-text-visit-id";
  await database.query(
    `insert into visits (id, "occurredAt", status, "legacyId", "clientId")
     values ($1, $2, 'in_progress', '', 'client-2')`,
    [id, visitDate],
  );

  const draftUrl = `/orders/drafts/${id}`;
  const emptyDraft = await app.inject({ url: draftUrl, headers: admin });
  assert.equal(emptyDraft.statusCode, 200, emptyDraft.body);
  assert.deepEqual(emptyDraft.json(), { draft: null });

  const draft: CompleteOrder = { ...orderDetails, id, clientId: "client-2" };
  const saved = await app.inject({
    method: "PUT",
    url: draftUrl,
    headers: admin,
    payload: draft,
  });
  assert.equal(saved.statusCode, 200, saved.body);
  assert.deepEqual(saved.json(), { visitId: id });

  const loadedDraft = await app.inject({ url: draftUrl, headers: admin });
  assert.equal(loadedDraft.statusCode, 200, loadedDraft.body);
  assert.deepEqual(loadedDraft.json(), { draft });
});

it("shares forms across assigned locations and snapshots their custom fields on visits", async () => {
  const url = "/order-forms";
  const initial = await app.inject({ url, headers: admin });
  const settings = orderFormsSettingsSchema.parse(initial.json());
  assert.ok(settings.services.some(({ id }) => id === "pantry"));
  assert.ok(!settings.services.some(({ id }) => id === "inactive"));
  assert.deepEqual(
    settings.forms.map(({ id }) => id),
    [northFormId],
  );
  const initiallyAvailable = await app.inject({
    url: "/orders/locations/available",
    headers: volunteer,
  });
  assert.deepEqual(
    initiallyAvailable.json().map(({ id }: { id: string }) => id),
    ["north"],
  );
  const activeLocations = await app.inject({ url: "/orders/locations", headers: volunteer });
  assert.deepEqual(
    activeLocations
      .json()
      .map(({ id }: { id: string }) => id)
      .toSorted(),
    ["north", "south"],
  );
  assert.equal((await app.inject({ url, headers: volunteer })).statusCode, 403);
  const produceForm = {
    id: randomUUID(),
    name: "Produce pickup",
    serviceId: "pantry",
    categoryIds: [categoryId],
    facilityIds: ["north", "south"],
    customFields: [
      {
        key: "station",
        label: "Handoff station",
        fieldType: "select",
        options: [{ value: "counter", label: "Front counter" }],
      },
      { key: "queueNumber", label: "Queue number", fieldType: "text", options: [] },
      { key: "callAhead", label: "Call ahead", fieldType: "boolean", options: [] },
    ],
  };
  const resourcesForm = {
    id: randomUUID(),
    name: "Resource pickup",
    serviceId: "pantry",
    categoryIds: [],
    facilityIds: ["south"],
  };
  const update = (forms: unknown[] = [produceForm, resourcesForm], headers = admin) =>
    app.inject({
      method: "PUT",
      url,
      headers,
      payload: { revision: settings.revision, forms: [...settings.forms, ...forms] },
    });
  assert.equal((await update(undefined, volunteer)).statusCode, 403);
  assert.equal((await update([{ ...produceForm, categoryIds: [randomUUID()] }])).statusCode, 409);
  assert.equal((await update([{ ...produceForm, facilityIds: ["missing"] }])).statusCode, 409);
  assert.equal((await update([{ ...produceForm, serviceId: undefined }])).statusCode, 400);
  assert.equal((await update([{ ...produceForm, serviceId: "inactive" }])).statusCode, 409);
  assert.equal((await update([{ ...produceForm, serviceId: "missing" }])).statusCode, 409);
  const saved = await update();
  assert.equal(saved.statusCode, 200, saved.body);
  const savedSettings = orderFormsSettingsSchema.parse(saved.json());
  assert.deepEqual(savedSettings.forms, [...settings.forms, produceForm, resourcesForm]);
  const available = await app.inject({ url: "/orders/locations/available", headers: volunteer });
  assert.deepEqual(
    available
      .json()
      .map(({ id }: { id: string }) => id)
      .toSorted(),
    ["north", "south"],
  );
  assert.deepEqual(
    JSON.parse(await readFile(join(settingsDirectory, "order-forms.json"), "utf8")),
    { revision: savedSettings.revision, forms: savedSettings.forms },
  );
  assert.equal((await update()).statusCode, 409);
  const edit = await app.inject({
    method: "PUT",
    url,
    headers: admin,
    payload: {
      revision: savedSettings.revision,
      forms: [...settings.forms, produceForm, { ...resourcesForm, name: "Resource pickup only" }],
    },
  });
  assert.equal(edit.statusCode, 200, edit.body);
  assert.deepEqual(orderFormsSettingsSchema.parse(edit.json()).forms, [
    ...settings.forms,
    produceForm,
    { ...resourcesForm, name: "Resource pickup only" },
  ]);
  const north = await app.inject({ url: "/orders/locations/north", headers: volunteer });
  assert.deepEqual(
    north.json().forms.map((form: { id: string }) => form.id),
    [northFormId, produceForm.id],
  );
  const south = await app.inject({ url: "/orders/locations/south", headers: volunteer });
  assert.deepEqual(
    south.json().forms.map((form: { id: string }) => form.id),
    [produceForm.id, resourcesForm.id],
  );
  const id = randomUUID();
  await startVisit(id);
  const submit = async (
    formId: string,
    orderId = id,
    customFields = { station: "counter", queueNumber: "17", callAhead: true },
    save = true,
  ) => {
    const payload = {
      ...orderDetails,
      id: orderId,
      facilityId: "south",
      formId,
      customFields,
      resources: [],
      writeIns: [{ categoryId, name: "Garden peaches", quantity: 2 }],
      categoryNotes: [{ categoryId, note: "Client requested ripe fruit." }],
    };
    if (save) {
      await saveDraft(payload);
    }
    return app.inject({
      method: "POST",
      url: "/orders",
      headers: volunteer,
      payload,
    });
  };
  assert.equal((await submit(northFormId)).statusCode, 409);
  assert.equal((await submit(resourcesForm.id)).statusCode, 409);
  assert.equal(
    (await submit(produceForm.id, id, { station: "car", queueNumber: "17", callAhead: true }))
      .statusCode,
    409,
  );
  const completed = await submit(produceForm.id);
  assert.equal(completed.statusCode, 201, completed.body);
  const visit = visitSchema.parse(
    (await app.inject({ url: `/visits/${id}`, headers: admin })).json(),
  );
  assert.ok(visit.order);
  assert.deepEqual(visit.order.form, { id: produceForm.id, name: produceForm.name });
  assert.deepEqual(visit.order.customFieldSummary, [
    { key: "station", label: "Handoff station", value: "Front counter" },
    { key: "queueNumber", label: "Queue number", value: "17" },
    { key: "callAhead", label: "Call ahead", value: "Yes" },
  ]);
  assert.deepEqual(visit.order.writeIns, [
    { category: "Produce", name: "Garden peaches", quantity: 2 },
  ]);
  assert.deepEqual(visit.order.categoryNotes, [
    { category: "Produce", note: "Client requested ripe fruit." },
  ]);
  assert.deepEqual(visit.order.products, []);
  const removed = await app.inject({
    method: "PUT",
    url,
    headers: admin,
    payload: {
      revision: orderFormsSettingsSchema.parse(edit.json()).revision,
      forms: settings.forms,
    },
  });
  assert.equal(removed.statusCode, 200, removed.body);
  assert.deepEqual(orderFormsSettingsSchema.parse(removed.json()).forms, settings.forms);
  const remainingAvailable = await app.inject({
    url: "/orders/locations/available",
    headers: volunteer,
  });
  assert.deepEqual(
    remainingAvailable.json().map(({ id: facilityId }: { id: string }) => facilityId),
    ["north"],
  );
  const setup = await app.inject({ url: "/orders/locations/south", headers: volunteer });
  assert.deepEqual(setup.json().forms, []);
  const blockedId = randomUUID();
  await startVisit(blockedId);
  const blocked = await submit(produceForm.id, blockedId);
  assert.equal(blocked.statusCode, 409);
  assert.match(blocked.json().detail, /no order forms/);
  assert.equal((await submit(produceForm.id, id, undefined, false)).statusCode, 201);
  assert.deepEqual(
    visitSchema.parse((await app.inject({ url: `/visits/${id}`, headers: admin })).json()).order,
    visit.order,
  );
});
