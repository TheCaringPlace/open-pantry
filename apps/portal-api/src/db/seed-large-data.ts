import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { faker } from "@faker-js/faker";
import {
  orderCategoryLimit,
  presentingNeedOptions,
  referralSourceOptions,
  resolveForms,
  type ClientVisitSnapshot,
  type PersonRole,
  type ProductCategoriesConfiguration,
  type VisitOrder,
} from "@thecaringplace/open-pantry-contracts";
import {
  createPersistence,
  jsonb,
  type Persistence,
  type PersistenceDatabase,
} from "@thecaringplace/open-pantry-persistence";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import { SettingsStore } from "../settings/settings-store.js";
import type { InsertObject } from "kysely";

const DEFAULTS = {
  clients: 20_000,
  volunteers: 1_000,
  visits: 100_000,
  timeEntries: 50_000,
  campaigns: 10,
  donations: 1_000,
  batchSize: 500,
  seed: 42,
};

const LIMITS = {
  clients: 500_000,
  volunteers: 500_000,
  visits: 5_000_000,
  timeEntries: 5_000_000,
  campaigns: 10_000,
  donations: 5_000_000,
  batchSize: 2_000,
  seed: 2_147_483_647,
};

const enumValues = {
  genders: ["female", "male", "non_binary", "other", "prefer_not_to_answer"],
  races: [
    "american_indian_or_alaska_native",
    "asian",
    "black_or_african_american",
    "hispanic_or_latino",
    "middle_eastern_or_north_african",
    "native_hawaiian_or_pacific_islander",
    "white",
    "two_or_more_races",
    "some_other_race",
    "prefer_not_to_answer",
  ],
  maritalStatuses: ["divorced", "domestic_partnered", "married", "separated", "single", "widowed"],
  visitStatuses: ["completed", "completed", "completed", "completed", "in_progress", "cancelled"],
  periodUnits: ["day", "week", "month", "year"],
} as const;

const pantryProducts = new Map(
  Object.entries({
    "Canned Vegetables": ["Canned green beans", "Canned corn", "Canned carrots"],
    "Canned Fruit": ["Canned peaches", "Applesauce"],
    Protein: ["Canned tuna", "Peanut butter", "Canned black beans"],
    Cereal: ["Rolled oats", "Corn flakes"],
    Soup: ["Tomato soup", "Chicken noodle soup"],
    Household: ["Dish soap", "Laundry detergent"],
    "Personal Care": ["Toothpaste", "Bar soap"],
    "Pasta / Rice": ["Spaghetti", "Brown rice", "Elbow macaroni"],
    Milk: ["Shelf-stable milk"],
    Bread: ["Whole wheat bread"],
    Meat: ["Ground turkey", "Chicken thighs"],
    Diapers: ["Diapers, size 3", "Diapers, size 5"],
    "Toilet Paper": ["Toilet paper, 4-pack"],
    Produce: ["Apples", "Potatoes", "Carrots"],
  }),
);

type Counts = typeof DEFAULTS;
type SeedTable = keyof PersistenceDatabase;
type SeedRow<Table extends SeedTable> = InsertObject<PersistenceDatabase, Table>;

function requireSeedItem<T>(items: readonly T[], index: number, label: string): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`Missing ${label} at seed index ${index}.`);
  }
  return item;
}

const dayMs = 24 * 60 * 60 * 1000;
const now = new Date();
const nowIso = now.toISOString();
const seedFrom = new Date(now.getTime() - 10 * 366 * dayMs);
const runTag = randomUUID().replaceAll("-", "").slice(0, 8);

function parseArgs(args: string[]): Counts | "help" {
  const counts = { ...DEFAULTS };
  const optionKeys: Record<string, keyof Counts> = {
    clients: "clients",
    volunteers: "volunteers",
    visits: "visits",
    "time-entries": "timeEntries",
    campaigns: "campaigns",
    donations: "donations",
    "batch-size": "batchSize",
    seed: "seed",
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === undefined) {
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      return "help";
    }
    const match =
      /^--(clients|volunteers|visits|time-entries|campaigns|donations|batch-size|seed)(?:=(.*))?$/.exec(
        arg,
      );
    if (!match) {
      throw new Error(`Unknown option: ${arg}`);
    }
    const option = match[1];
    if (!option) {
      throw new Error(`Unknown option: ${arg}`);
    }
    const countKey = optionKeys[option];
    if (!countKey) {
      throw new Error(`Unknown option: ${arg}`);
    }
    const valueText = match[2] ?? args[++index];
    if (!valueText || !/^\d+$/.test(valueText)) {
      throw new Error(`Expected a non-negative integer for --${option}.`);
    }
    const value = Number(valueText);
    if (!Number.isSafeInteger(value) || value < 0 || value > LIMITS[countKey]) {
      throw new Error(`--${option} must be between 0 and ${LIMITS[countKey]}.`);
    }
    if ((countKey === "batchSize" || countKey === "seed") && value === 0) {
      throw new Error(`--${option} must be greater than 0.`);
    }
    counts[countKey] = value;
  }
  if (counts.visits > 0 && counts.clients === 0) {
    throw new Error("At least one client is required when generating visits.");
  }
  if (counts.donations > 0 && counts.clients === 0) {
    throw new Error("At least one client is required when generating donations.");
  }
  if ((counts.visits > 0 || counts.timeEntries > 0) && counts.volunteers === 0) {
    throw new Error("At least one volunteer is required when generating visits or time entries.");
  }
  return counts;
}

function resolveLocalDatabaseUrl(): string {
  if (config.isProduction) {
    throw new Error("Refusing to seed a database while NODE_ENV=production.");
  }

  const configuredUrl = config.devDatabaseUrl ?? config.databaseUrl;
  if (!configuredUrl) {
    throw new Error(
      "Set DEV_DATABASE_URL or DATABASE_URL in .env to the local development database.",
    );
  }

  const target = new URL(configuredUrl);
  // Match packages/api-common/src/config.ts when DATABASE_URL uses the Compose service address.
  if (!config.devDatabaseUrl && target.hostname === "postgres" && target.port === "5432") {
    target.hostname = "127.0.0.1";
    target.port = "5433";
  }
  if (
    !["postgres:", "postgresql:"].includes(target.protocol) ||
    !["localhost", "127.0.0.1", "::1", "[::1]"].includes(target.hostname) ||
    target.port !== "5433" ||
    target.pathname !== "/pantry"
  ) {
    throw new Error(
      "Refusing to seed a database outside local Pantry development at port 5433 (database /pantry).",
    );
  }
  return target.toString();
}

function helpText(): string {
  return [
    "Generate synthetic performance-test data in the isolated local Pantry database.",
    "",
    "Usage: pnpm db:seed:large [options]",
    "",
    "Options:",
    `  --clients N        Clients to add (default ${DEFAULTS.clients}; max ${LIMITS.clients})`,
    `  --volunteers N     Volunteers to add (default ${DEFAULTS.volunteers}; max ${LIMITS.volunteers})`,
    `  --visits N         Visits to add (default ${DEFAULTS.visits}; max ${LIMITS.visits})`,
    `  --time-entries N   Time entries to add (default ${DEFAULTS.timeEntries}; max ${LIMITS.timeEntries})`,
    `  --campaigns N      Campaigns to add (default ${DEFAULTS.campaigns}; max ${LIMITS.campaigns})`,
    `  --donations N      Donations to add (default ${DEFAULTS.donations}; max ${LIMITS.donations})`,
    `  --batch-size N     Rows per insert batch (default ${DEFAULTS.batchSize}; max ${LIMITS.batchSize})`,
    `  --seed N           Faker seed (default ${DEFAULTS.seed})`,
    "  -h, --help         Show this help",
    "",
    "Includes product catalogs at the generated locations and orders on roughly one in three visits where product allowances permit.",
    "The command appends records; it does not clear or modify existing data.",
  ].join("\n");
}

function elapsed(start: number): string {
  return `${((performance.now() - start) / 1000).toFixed(1)}s`;
}

async function insertGeneratedBatches<Table extends SeedTable>(
  persistence: Persistence,
  table: Table,
  count: number,
  batchSize: number,
  makeRow: (index: number) => SeedRow<Table>,
): Promise<void> {
  for (let start = 0; start < count; start += batchSize) {
    const end = Math.min(start + batchSize, count);
    const rows = Array.from({ length: end - start }, (_, offset) => makeRow(start + offset));
    await persistence.insertBatches(table, rows, batchSize);
  }
}

function persistedFields(id: string, actorId: string | null) {
  return {
    id,
    createdBy: actorId,
    createdAt: nowIso,
    updatedBy: actorId,
    updatedAt: nowIso,
  };
}

function createAddress() {
  return {
    address1: faker.location.streetAddress(),
    address2:
      faker.helpers.maybe(() => `Apt ${faker.number.int({ min: 1, max: 300 })}`, {
        probability: 0.15,
      }) ?? null,
    city: faker.location.city(),
    region: faker.location.state({ abbreviated: true }),
    postalCode: faker.location.zipCode("#####"),
  };
}

function makeSeedCatalog(categories: ProductCategoriesConfiguration["categories"]) {
  return categories.map((category, index) => {
    const names = pantryProducts.get(category.name) ?? [
      `${category.name.slice(0, 100)} sample ${index + 1}`,
    ];
    return {
      category,
      products: names.map((name) => ({
        id: randomUUID(),
        name,
        categoryId: category.id,
        revision: randomUUID(),
        status: "available" as const,
        quantity: null,
      })),
    };
  });
}

function makeOrderItems(
  catalog: ReturnType<typeof makeSeedCatalog>,
  { id: sizeId, label }: ProductCategoriesConfiguration["familySizeOptions"][number],
): Pick<VisitOrder, "familySize" | "products" | "writeIns"> {
  const allowed = catalog.filter(({ category }) => orderCategoryLimit(category, sizeId) !== 0);
  const products: VisitOrder["products"] = [];
  const writeIns: NonNullable<VisitOrder["writeIns"]> = [];
  for (const { category, products: choices } of faker.helpers.arrayElements(allowed, {
    min: 2,
    max: 5,
  })) {
    const { id: productId, name } = faker.helpers.arrayElement(choices);
    const limit = orderCategoryLimit(category, sizeId) ?? 4;
    const addWriteIn =
      category.allowWriteIns === true && limit > 1 && faker.datatype.boolean({ probability: 0.25 });
    const quantity = faker.number.int({ min: 1, max: Math.min(4, addWriteIn ? limit - 1 : limit) });
    products.push({ productId, name, category: category.name, quantity });
    if (addWriteIn) {
      writeIns.push({ name: "Assorted items", category: category.name, quantity: 1 });
    }
  }
  return { familySize: label, products, writeIns };
}

async function seed(counts: Counts): Promise<void> {
  const databaseUrl = resolveLocalDatabaseUrl();
  const persistence = createPersistence(databaseUrl);
  try {
    await seedUsingPersistence(persistence, counts);
  } finally {
    await persistence.close();
  }
}

async function seedUsingPersistence(persistence: Persistence, counts: Counts): Promise<void> {
  faker.seed(counts.seed);
  const settings = new SettingsStore(config.settingsDirectory);
  const donationTypeField = resolveForms(await settings.readForms()).forms.donation.fields.find(
    ({ key }) => key === "type",
  );
  const { configuration: productCategories } = await settings.readProductCategories();
  const orderSizes = productCategories.familySizeOptions.filter(({ id: sizeId }) =>
    productCategories.categories.some((category) => orderCategoryLimit(category, sizeId) !== 0),
  );
  const donationTypes = donationTypeField?.options.map(({ value }) => value) ?? [];
  if (counts.donations > 0 && donationTypes.length === 0) {
    throw new Error("Configure at least one Donation type in Fields before seeding donations.");
  }
  const [actor] = await persistence.userRepository.list({ pageSize: 1 });
  const actorId = actor?.id ?? null;
  let nextId = 0;
  const id = (kind: string) => `seed-${counts.seed}-${runTag}-${kind}-${nextId++}`;
  const facilityIds = Array.from({ length: 5 }, () => id("facility"));
  const categoryIds = Array.from({ length: 8 }, () => id("category"));
  const serviceIds = Array.from({ length: 25 }, () => id("service"));
  const personIds = Array.from({ length: counts.volunteers }, () => id("volunteer"));
  const clientIds = Array.from({ length: counts.clients }, () => id("client"));
  const campaignIds = Array.from({ length: counts.campaigns }, () => id("campaign"));
  const clientSnapshots = new Map<string, ClientVisitSnapshot>();
  const facilityNames = facilityIds.map(
    (_, index) => `${faker.location.city()} Pantry ${index + 1}`,
  );
  const orderService = {
    id: requireSeedItem(serviceIds, 0, "order service"),
    name: "Pantry order",
  };
  const serviceNames = serviceIds.map((serviceId) =>
    serviceId === orderService.id ? orderService.name : faker.commerce.productName(),
  );
  const closedHours = {
    monday: { open: null, close: null },
    tuesday: { open: null, close: null },
    wednesday: { open: null, close: null },
    thursday: { open: null, close: null },
    friday: { open: null, close: null },
    saturday: { open: null, close: null },
    sunday: { open: null, close: null },
  };

  const facilities = facilityIds.map((facilityId, index) => ({
    ...persistedFields(facilityId, actorId),
    name: requireSeedItem(facilityNames, index, "facility name"),
    ...createAddress(),
    active: true,
    email: faker.internet.email().toLowerCase(),
    phone: faker.phone.number(),
    timezone: "America/New_York",
    services: jsonb(serviceIds),
    hours: jsonb(closedHours),
    customFields: jsonb({}),
  })) satisfies SeedRow<"facilities">[];
  const categories: SeedRow<"serviceCategories">[] = categoryIds.map((categoryId, index) => ({
    ...persistedFields(categoryId, actorId),
    name: `${faker.commerce.department()} ${index + 1}`,
    times: faker.number.int({ min: 1, max: 4 }),
    per: faker.number.int({ min: 1, max: 12 }),
    periodUnit: faker.helpers.arrayElement(enumValues.periodUnits),
    requirements: jsonb({ photoId: false, proofOfAddress: false, signature: false }),
    customFields: jsonb({}),
  }));
  const services: SeedRow<"serviceDefinitions">[] = serviceIds.map((serviceId, index) => ({
    ...persistedFields(serviceId, actorId),
    name: requireSeedItem(serviceNames, index, "service name"),
    description: faker.commerce.productDescription(),
    categoryId: requireSeedItem(categoryIds, index % categoryIds.length, "category ID"),
    active: true,
    customFields: jsonb({}),
  }));

  let started = performance.now();
  await persistence.insertBatches("facilities", facilities, counts.batchSize);
  await persistence.insertBatches("serviceCategories", categories, counts.batchSize);
  await persistence.insertBatches("serviceDefinitions", services, counts.batchSize);
  console.log(
    `Created ${facilities.length} facilities, ${categories.length} categories, and ${services.length} services (${elapsed(started)}).`,
  );

  const catalogs = new Map(
    facilities.map(({ id: facilityId, name }) => [
      facilityId,
      { name, categories: makeSeedCatalog(productCategories.categories) },
    ]),
  );
  const products = [...catalogs].flatMap(([facilityId, catalog]) =>
    catalog.categories.flatMap(({ products: entries }) =>
      entries.map((entry) => ({ ...entry, facilityId })),
    ),
  );
  await persistence.insertBatches("products", products, counts.batchSize);
  console.log(`Created ${products.length} catalog products across ${facilities.length} locations.`);

  started = performance.now();
  await insertGeneratedBatches(
    persistence,
    "campaigns",
    counts.campaigns,
    counts.batchSize,
    (index) => {
      const start = faker.date.between({ from: seedFrom, to: now });
      const end = new Date(start.getTime() + faker.number.int({ min: 14, max: 180 }) * dayMs);
      return {
        ...persistedFields(requireSeedItem(campaignIds, index, "campaign ID"), actorId),
        name: `${faker.commerce.productAdjective()} ${faker.commerce.productMaterial()} Drive`,
        description: faker.lorem.sentence(),
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        target: faker.number.int({ min: 0, max: 50_000 }),
      };
    },
  );
  console.log(`Created ${counts.campaigns} campaigns (${elapsed(started)}).`);

  started = performance.now();
  await insertGeneratedBatches(
    persistence,
    "people",
    counts.volunteers,
    counts.batchSize,
    (index) => {
      const birthday = faker.date
        .birthdate({ min: 16, max: 85, mode: "age" })
        .toISOString()
        .slice(0, 10);
      return {
        ...persistedFields(requireSeedItem(personIds, index, "person ID"), actorId),
        roles: ["volunteer"] satisfies PersonRole[],
        firstName: faker.person.firstName(),
        middleName:
          faker.helpers.maybe(() => faker.person.middleName(), { probability: 0.2 }) ?? "",
        lastName: faker.person.lastName(),
        birthday,
        ...createAddress(),
        email: faker.internet.email().toLowerCase(),
        phone: faker.phone.number(),
        alternatePhone:
          faker.helpers.maybe(() => faker.phone.number(), { probability: 0.2 }) ?? null,
        status: "active",
        userId: null,
        birthdayMonth: birthday ? Number(birthday.slice(5, 7)) : null,
        birthdayDay: birthday ? Number(birthday.slice(8, 10)) : null,
        customFields: jsonb({}),
      };
    },
  );
  console.log(`Created ${counts.volunteers} volunteers (${elapsed(started)}).`);

  started = performance.now();
  await insertGeneratedBatches(persistence, "people", counts.clients, counts.batchSize, (index) => {
    const clientId = requireSeedItem(clientIds, index, "client ID");
    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();
    const income = [{ label: "salary", amount: faker.number.int({ min: 0, max: 4_000 }) }];
    const expense = [{ label: "housing", amount: faker.number.int({ min: 0, max: 2_500 }) }];
    const facilityId = faker.helpers.arrayElement(facilityIds);
    const referralSource = faker.helpers.arrayElement(referralSourceOptions).value;
    const presentingNeed = faker.helpers.arrayElement(presentingNeedOptions).value;
    const intakeDate = faker.date.recent({ days: 365 }).toISOString().slice(0, 10);
    clientSnapshots.set(clientId, {
      facilityId,
      income: income.map((entry) => ({ ...entry })),
      expense: expense.map((entry) => ({ ...entry })),
      referralSource,
      presentingNeed,
      intakeDate,
      foodStampStatus: null,
      documentation: [],
      householdMembers: [],
    });
    return {
      ...persistedFields(clientId, actorId),
      roles: ["client"] satisfies PersonRole[],
      firstName,
      middleName:
        faker.helpers.maybe(() => faker.string.alpha({ length: 1 }).toUpperCase(), {
          probability: 0.25,
        }) ?? "",
      lastName,
      birthday: faker.date.birthdate({ min: 1, max: 95, mode: "age" }).toISOString().slice(0, 10),
      gender: faker.helpers.arrayElement(enumValues.genders),
      raceEthnicity: faker.helpers.arrayElement(enumValues.races),
      maritalStatus: faker.helpers.arrayElement(enumValues.maritalStatuses),
      facilityId,
      legacyId: `SYN-${runTag}-${index}`,
      idType: faker.helpers.arrayElement(["drivers_license", "state_id", "other"]),
      idJurisdiction: faker.location.state({ abbreviated: true }),
      idNumber: faker.string.alphanumeric(10).toUpperCase(),
      income: jsonb(income),
      expense: jsonb(expense),
      incomeTotal: income.reduce((total, item) => total + item.amount, 0),
      incomeBand: null,
      expenseTotal: expense.reduce((total, item) => total + item.amount, 0),
      referralSource,
      presentingNeed,
      intakeDate,
      email: faker.internet.email({ firstName, lastName }).toLowerCase(),
      phone: faker.phone.number(),
      alternatePhone: faker.helpers.maybe(() => faker.phone.number(), { probability: 0.2 }) ?? null,
      customFields: jsonb({}),
    };
  });
  const householdMemberCount = Math.floor(counts.clients * 1.5);
  await insertGeneratedBatches(
    persistence,
    "householdMembers",
    householdMemberCount,
    counts.batchSize,
    (index) => {
      const personId = requireSeedItem(clientIds, index % clientIds.length, "client ID");
      const memberId = id("household-member");
      const name = faker.person.fullName();
      const dateOfBirth = faker.date
        .birthdate({ min: 0, max: 95, mode: "age" })
        .toISOString()
        .slice(0, 10);
      const gender = faker.helpers.arrayElement(enumValues.genders);
      const raceEthnicity = faker.helpers.arrayElement(enumValues.races);
      const relation = faker.helpers.arrayElement([
        "spouse",
        "child",
        "parent",
        "sibling",
        "grandparent",
        "grandchild",
        "other_relative",
        "other",
      ]);
      const active = faker.datatype.boolean({ probability: 0.9 });
      const snapshot = clientSnapshots.get(personId);
      if (!snapshot) {
        throw new Error(`Missing generated client snapshot for ${personId}.`);
      }
      snapshot.householdMembers.push({
        memberId,
        name,
        dateOfBirth,
        gender,
        raceEthnicity,
        relation,
        active,
      });
      return {
        ...persistedFields(memberId, actorId),
        personId,
        name,
        dateOfBirth,
        gender,
        raceEthnicity,
        relation,
        active,
      };
    },
  );
  console.log(
    `Created ${counts.clients} clients and ${householdMemberCount} household members (${elapsed(started)}).`,
  );

  started = performance.now();
  await insertGeneratedBatches(
    persistence,
    "donations",
    counts.donations,
    counts.batchSize,
    () => ({
      ...persistedFields(id("donation"), actorId),
      personId: faker.helpers.arrayElement(clientIds),
      campaignId:
        campaignIds.length > 0 && faker.datatype.boolean({ probability: 0.7 })
          ? faker.helpers.arrayElement(campaignIds)
          : null,
      date: faker.date.between({ from: seedFrom, to: now }).toISOString().slice(0, 10),
      amount: faker.number.int({ min: 0, max: 10_000_000 }) / 100,
      type: faker.helpers.arrayElement(donationTypes),
    }),
  );
  console.log(`Created ${counts.donations} donations (${elapsed(started)}).`);

  const visitsPerBatch = counts.batchSize;
  const visitStarted = performance.now();
  const orderStart = new Date(now.getTime() - 365 * dayMs);
  const orderForms = ["Standard pantry order", "Express pantry order"].map((name) => ({
    id: randomUUID(),
    name,
  }));
  let orderCount = 0;
  function makeVisit(index: number) {
    const clientId = faker.helpers.arrayElement(clientIds);
    const clientSnapshot = clientSnapshots.get(clientId);
    if (!clientSnapshot) {
      throw new Error(`Missing generated client snapshot for ${clientId}.`);
    }
    const facilityId = clientSnapshot.facilityId;
    const catalog = facilityId ? catalogs.get(facilityId) : undefined;
    let order: VisitOrder | undefined;
    if (index % 3 === 0 && orderSizes.length && facilityId && catalog) {
      order = {
        ...makeOrderItems(catalog.categories, faker.helpers.arrayElement(orderSizes)),
        facilityId,
        facilityName: catalog.name,
        serviceId: orderService.id,
        form: requireSeedItem(orderForms, orderCount % orderForms.length, "order form"),
        notes: "",
        ...(actorId ? { createdBy: actorId } : {}),
      };
      orderCount += 1;
    }
    const occurredAt =
      index === 0 && order
        ? now
        : faker.date.between({ from: order ? orderStart : seedFrom, to: now });
    const administrationCount = faker.number.int({ min: 1, max: 3 });
    const administrationIndexes = new Set<number>();
    while (administrationIndexes.size < administrationCount) {
      administrationIndexes.add(faker.number.int({ min: 1, max: serviceIds.length - 1 }));
    }
    const administrations = [...administrationIndexes].map((serviceIndex) => ({
      serviceId: requireSeedItem(serviceIds, serviceIndex, "service ID"),
      serviceName: requireSeedItem(serviceNames, serviceIndex, "service name"),
      quantity: faker.number.int({ min: 1, max: 5 }),
      customFields: {},
    }));
    const status = faker.helpers.arrayElement(enumValues.visitStatuses);
    const visit = {
      ...persistedFields(id("visit"), actorId),
      occurredAt: occurredAt.toISOString(),
      performedByVolunteerId: faker.helpers.arrayElement(personIds),
      status: order && status === "cancelled" ? "completed" : status,
      legacyId: `SYN-${runTag}-${index}`,
      clientId,
      clientSnapshot: jsonb(clientSnapshot),
      customFields: jsonb({}),
    };
    return { visit, administrations, order };
  }
  for (let start = 0; start < counts.visits; start += visitsPerBatch) {
    const batch = Array.from(
      { length: Math.min(visitsPerBatch, counts.visits - start) },
      (_, index) => makeVisit(start + index),
    );
    await persistence.insertBatches(
      "visits",
      batch.map(({ visit }) => visit),
      visitsPerBatch,
    );
    await persistence.insertBatches(
      "visitAdministrations",
      batch.flatMap(({ visit, administrations, order }) => {
        const rows: SeedRow<"visitAdministrations">[] = administrations.map((item, position) => ({
          ...item,
          visitId: visit.id,
          position,
        }));
        if (order) {
          rows.push({
            visitId: visit.id,
            position: rows.length,
            serviceId: orderService.id,
            serviceName: orderService.name,
            quantity: 1,
            customFields: {},
            order: jsonb(order),
          });
        }
        return rows;
      }),
      visitsPerBatch,
    );
  }
  console.log(
    `Created ${counts.visits} visits and ${orderCount} completed orders (${elapsed(visitStarted)}).`,
  );

  const timeEntryStarted = performance.now();
  const latestClockIn = new Date(now.getTime() - 8 * 60 * 60 * 1000);
  await insertGeneratedBatches(
    persistence,
    "timeEntries",
    counts.timeEntries,
    counts.batchSize,
    () => {
      const clockedInAt = faker.date.between({ from: seedFrom, to: latestClockIn });
      const hours = faker.number.float({ min: 1, max: 8, fractionDigits: 2 });
      const clockedOutAt = new Date(clockedInAt.getTime() + hours * 60 * 60 * 1000);
      return {
        ...persistedFields(id("entry"), actorId),
        personId: faker.helpers.arrayElement(personIds),
        clockedInAt: clockedInAt.toISOString(),
        clockedOutAt: clockedOutAt.toISOString(),
        autoClockOutAt: null,
        facilityId: faker.helpers.arrayElement(facilityIds),
        loggedTime: hours,
      };
    },
  );
  console.log(`Created ${counts.timeEntries} time entries (${elapsed(timeEntryStarted)}).`);
}

async function main(): Promise<void> {
  try {
    const counts = parseArgs(process.argv.slice(2));
    if (counts === "help") {
      console.log(helpText());
      return;
    }
    await seed(counts);
    console.log(`Synthetic data added for seed ${counts.seed} (run ${runTag}).`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

void main();
