import { randomUUID } from "node:crypto";
import {
  formatName,
  orderCategoryLimit,
  summarizeOrderFields,
  productNameKey,
  productSelectionLimit,
  type CompleteOrder,
  type OrderFormsVersion,
  type ManagedProduct,
  type OrderSetup,
  type PaginationCursor,
  type ProductCategoriesConfiguration,
  type ProductCategoriesVersion,
  type ProductImport,
  type ProductInput,
  type Visit,
  type VisitOrder,
} from "@thecaringplace/open-pantry-contracts";
import { sql, type Kysely, type Selectable } from "kysely";
import type { PersistenceDatabase } from "../index.js";
import { sortableCursorCondition } from "../query-helpers.js";
import { jsonb } from "../sql.js";
import { SettingsRepository } from "./settings.js";
import { completedVisitOrder, insertVisitAdministrations } from "./visit-administrations.js";

type Database = Kysely<PersistenceDatabase>;
type ProductRow = Selectable<PersistenceDatabase["products"]>;
type ProductChange =
  | { kind: "create"; product: ProductInput }
  | { kind: "update"; id: string; revision: string; product: ProductInput }
  | { kind: "delete"; id: string; revision: string };

export class OrderRepository {
  constructor(private readonly db: Database) {}

  getSetup(facilityId: string) {
    return this.db.transaction().execute(async (transaction) => {
      const settings = new SettingsRepository(transaction);
      await lockProductCategories(transaction, "shared");
      const facility = await activeFacility(transaction, facilityId).forShare().executeTakeFirst();
      if (!facility) {
        return null;
      }
      const { configuration } = await settings.readProductCategories();
      const catalog = await loadCatalog(transaction, facilityId, configuration);
      const { forms } = await settings.readOrderForms();
      const resources = await resourcesAt(transaction, facility.services).execute();
      return {
        catalog,
        forms: forms.filter(({ facilityIds }) => facilityIds.includes(facilityId)),
        resources,
      };
    });
  }

  getOrderForms() {
    return this.db.transaction().execute(async (transaction) => {
      const settings = new SettingsRepository(transaction);
      await lockProductCategories(transaction, "shared");
      const { configuration } = await settings.readProductCategories();
      const { revision, forms } = await settings.readOrderForms();
      const [facilities, services] = await Promise.all([
        orderFormFacilities(transaction).execute(),
        activeOrderServices(transaction).execute(),
      ]);
      const facilityIds = new Set(facilities.map(({ id }) => id));
      return {
        revision,
        forms: forms.map((form) => ({
          ...form,
          facilityIds: form.facilityIds.filter((id) => facilityIds.has(id)),
        })),
        facilities,
        services,
        categories: configuration.categories,
      };
    });
  }

  saveOrderForms(proposed: OrderFormsVersion) {
    return this.db.transaction().execute(async (transaction) => {
      const settings = new SettingsRepository(transaction);
      await lockProductCategories(transaction, "exclusive");
      const current = await settings.readOrderForms();
      if (current.revision !== proposed.revision) {
        return { kind: "changed" as const };
      }
      const { configuration } = await settings.readProductCategories();
      const ids = new Set(configuration.categories.map(({ id }) => id));
      if (proposed.forms.some(({ categoryIds }) => categoryIds.some((id) => !ids.has(id)))) {
        return { kind: "invalid-category" as const };
      }
      const facilities = await orderFormFacilities(transaction).forShare().execute();
      const facilityIds = new Set(facilities.map(({ id }) => id));
      if (proposed.forms.some((form) => form.facilityIds.some((id) => !facilityIds.has(id)))) {
        return { kind: "invalid-location" as const };
      }
      const services = await activeOrderServices(transaction).forShare().execute();
      const serviceIds = new Set(services.map(({ id }) => id));
      if (proposed.forms.some(({ serviceId }) => !serviceIds.has(serviceId))) {
        return { kind: "invalid-service" as const };
      }
      const saved = await settings.writeOrderForms({ ...proposed, revision: randomUUID() });
      return {
        kind: "saved" as const,
        value: {
          ...saved,
          facilities,
          services,
          categories: configuration.categories,
        },
      };
    });
  }

  async listMyOrders(actorId: string, cursor: PaginationCursor | null, pageSize: number) {
    const createdAtColumn = sql<string>`visits."createdAt"`;
    let query = this.db
      .selectFrom("visits")
      .leftJoin("visitAdministrations as ordered", (join) =>
        join.onRef("ordered.visitId", "=", "visits.id").on("ordered.order", "is not", null),
      )
      .leftJoin("people", "people.id", "visits.clientId")
      .leftJoin("facilities", (join) =>
        join.onRef("facilities.id", "=", sql<string>`visits."orderDraft"->'input'->>'facilityId'`),
      )
      .select([
        "visits.id",
        "visits.clientId",
        "visits.createdAt",
        "visits.occurredAt",
        "people.firstName",
        "people.middleName",
        "people.lastName",
      ])
      .select([
        sql<string | null>`coalesce(ordered."order"->>'facilityName', facilities.name)`.as(
          "facilityName",
        ),
        sql<
          "in_progress" | "completed"
        >`case when ordered."order" is null then 'in_progress' else 'completed' end`.as("status"),
        sql<string>`to_char(visits."createdAt" at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
          "sortValue",
        ),
      ])
      .where((eb) =>
        eb.or([
          eb.and([
            eb("ordered.order", "is not", null),
            eb(sql<string>`ordered."order"->>'createdBy'`, "=", actorId),
          ]),
          eb.and([
            eb("ordered.order", "is", null),
            eb("visits.status", "=", "in_progress"),
            eb("visits.orderDraft", "is not", null),
            eb(sql<string>`visits."orderDraft"->>'actorId'`, "=", actorId),
          ]),
        ]),
      );
    if (cursor) {
      query = query.where(
        sortableCursorCondition("visits", createdAtColumn, cursor, "desc", "text"),
      );
    }
    return (
      await query
        .orderBy("visits.createdAt", "desc")
        .orderBy("visits.id")
        .limit(pageSize + 1)
        .execute()
    ).map(({ firstName, middleName, lastName, ...order }) => ({
      ...order,
      clientName: formatName({ firstName, middleName, lastName }),
    }));
  }

  listProducts(facilityId: string) {
    return this.db.transaction().execute(async (transaction) => {
      const facility = await activeFacility(transaction, facilityId).forShare().executeTakeFirst();
      return facility ? (await loadProducts(transaction, facilityId)).map(toManagedProduct) : null;
    });
  }

  changeProduct(facilityId: string, change: ProductChange) {
    return this.db
      .transaction()
      .execute(async (transaction) => {
        await lockProductCategories(transaction, "shared");
        if (!(await activeFacility(transaction, facilityId).forShare().executeTakeFirst())) {
          return { kind: "missing-facility" as const };
        }
        if (change.kind === "delete") {
          const removed = await transaction
            .deleteFrom("products")
            .where("facilityId", "=", facilityId)
            .where("id", "=", change.id)
            .where("revision", "=", change.revision)
            .returning("id")
            .executeTakeFirst();
          return removed ? { kind: "deleted" as const } : { kind: "changed" as const };
        }
        const { product } = change;
        const { configuration } = await new SettingsRepository(transaction).readProductCategories();
        const { categories } = configuration;
        if (!categories.some(({ id }) => id === product.categoryId)) {
          return { kind: "invalid-category" as const };
        }
        const values = productValues(product);
        const query =
          change.kind === "create"
            ? transaction.insertInto("products").values({ id: randomUUID(), facilityId, ...values })
            : transaction
                .updateTable("products")
                .set(values)
                .where("facilityId", "=", facilityId)
                .where("id", "=", change.id)
                .where("revision", "=", change.revision);
        const row = await query.returningAll().executeTakeFirst();
        return row
          ? { kind: "saved" as const, product: toManagedProduct(row) }
          : { kind: "changed" as const };
      })
      .catch(productWriteConflict);
  }

  importProducts(facilityId: string, { rows }: ProductImport) {
    return this.db
      .transaction()
      .execute(async (transaction) => {
        await lockProductCategories(transaction, "shared");
        if (!(await activeFacility(transaction, facilityId).forShare().executeTakeFirst())) {
          return { kind: "missing-facility" as const };
        }
        const { configuration } = await new SettingsRepository(transaction).readProductCategories();
        const categoryIds = new Set(configuration.categories.map(({ id }) => id));
        if (rows.some(({ product }) => !categoryIds.has(product.categoryId))) {
          return { kind: "invalid-category" as const };
        }
        const updates = rows.filter(({ revision }) => revision !== null);
        const additions = rows.filter(({ revision }) => revision === null);
        if (updates.length) {
          const current = new Map(
            (
              await lockProducts(
                transaction,
                facilityId,
                updates.map(({ id }) => id),
              )
            ).map((row) => [row.id, row]),
          );
          for (const { id, revision, product } of updates) {
            const existing = current.get(id);
            if (
              !existing ||
              existing.revision !== revision ||
              productNameKey(existing.name) !== productNameKey(product.name)
            ) {
              return { kind: "changed" as const };
            }
          }
        }
        if (additions.length) {
          await transaction
            .insertInto("products")
            .values(
              additions.map(({ id, product }) => ({ id, facilityId, ...productValues(product) })),
            )
            .execute();
        }
        for (const { id, product } of updates) {
          await transaction
            .updateTable("products")
            .set(productValues(product))
            .where("facilityId", "=", facilityId)
            .where("id", "=", id)
            .execute();
        }
        return { kind: "imported" as const, created: additions.length, updated: updates.length };
      })
      .catch(productWriteConflict);
  }

  saveProductCategories(proposed: ProductCategoriesVersion) {
    return this.db.transaction().execute(async (transaction) => {
      const settings = new SettingsRepository(transaction);
      await lockProductCategories(transaction, "exclusive");
      const current = await settings.readProductCategories();
      if (current.revision !== proposed.revision) {
        return { kind: "changed" as const };
      }
      const proposedIds = new Set(proposed.configuration.categories.map(({ id }) => id));
      const removed = current.configuration.categories.filter(({ id }) => !proposedIds.has(id));
      if (removed.length) {
        const referenced = await transaction
          .selectFrom("products")
          .select("categoryId")
          .distinct()
          .where(
            "categoryId",
            "in",
            removed.map(({ id }) => id),
          )
          .execute();
        if (referenced.length) {
          const ids = new Set(referenced.map(({ categoryId }) => categoryId));
          const names = removed.filter(({ id }) => ids.has(id)).map(({ name }) => name);
          return { kind: "in-use" as const, names };
        }
        const { forms } = await settings.readOrderForms();
        const formCategoryIds = new Set(forms.flatMap(({ categoryIds }) => categoryIds));
        const onForms = removed.filter(({ id }) => formCategoryIds.has(id));
        if (onForms.length) {
          return {
            kind: "on-form" as const,
            names: onForms.map(({ name }) => name),
          };
        }
      }
      return {
        kind: "saved" as const,
        value: await settings.writeProductCategories({ ...proposed, revision: randomUUID() }),
      };
    });
  }

  async findOpenVisit(clientId: string, actorId: string) {
    return (
      (await this.db
        .selectFrom("visits")
        .select(["id", "occurredAt", sql<boolean>`"orderDraft" is not null`.as("hasDraft")])
        .where("clientId", "=", clientId)
        .where("status", "=", "in_progress")
        .where(completedVisitOrder("visits.id"), "is", null)
        .where((eb) =>
          eb.or([
            eb("orderDraft", "is", null),
            eb(sql<string>`"orderDraft"->>'actorId'`, "=", actorId),
          ]),
        )
        .orderBy(sql`"orderDraft" is not null`, "desc")
        .orderBy("occurredAt", "desc")
        .orderBy("id")
        .executeTakeFirst()) ?? null
    );
  }

  async getDraft(id: string, actorId: string): Promise<CompleteOrder | null> {
    const visit = await this.db
      .selectFrom("visits")
      .select("orderDraft")
      .where("id", "=", id)
      .where("status", "=", "in_progress")
      .executeTakeFirst();
    return visit?.orderDraft?.actorId === actorId ? visit.orderDraft.input : null;
  }

  async saveDraft(input: CompleteOrder, actorId: string): Promise<boolean> {
    return this.db.transaction().execute(async (transaction) => {
      await sql`select pg_advisory_xact_lock(hashtextextended(${input.id}, 0))`.execute(
        transaction,
      );
      const saved = await transaction
        .updateTable("visits")
        .set({ orderDraft: jsonb({ actorId, input }) })
        .where("id", "=", input.id)
        .where("clientId", "=", input.clientId)
        .where((eb) =>
          eb.or([
            eb("orderDraft", "is", null),
            eb(sql<string>`"orderDraft"->>'actorId'`, "=", actorId),
          ]),
        )
        .where("status", "=", "in_progress")
        .where(completedVisitOrder("visits.id"), "is", null)
        .returning("id")
        .executeTakeFirst();
      return Boolean(saved);
    });
  }

  complete(input: CompleteOrder, actorId: string) {
    return this.db.transaction().execute(async (transaction) => {
      const settings = new SettingsRepository(transaction);
      const {
        id,
        clientId,
        facilityId,
        resources,
        products,
        formId,
        writeIns = [],
        categoryNotes = [],
        familySizeOptionId,
        customFields,
        notes,
        completeVisit = true,
      } = input;
      const resourceQuantities = new Map(
        resources.map(({ serviceId, quantity }) => [serviceId, quantity]),
      );
      // Product edits and checkout can share the configuration lock. Only overlapping
      // orders and product changes need to wait on each other's product rows.
      await lockProductCategories(transaction, "shared");
      await sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`.execute(transaction);
      const facility = await activeFacility(transaction, facilityId).forShare().executeTakeFirst();
      const existing = await transaction
        .selectFrom("visits")
        .select([
          "createdBy",
          "clientId",
          "status",
          completedVisitOrder("visits.id").as("order"),
          "orderDraft",
          "performedByVolunteerId",
        ])
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      if (!existing || existing.clientId !== clientId) {
        return { error: "Start a visit for this client before completing the order." };
      }
      if (existing.order || existing.status !== "in_progress") {
        return existing.order?.facilityId === facilityId &&
          (existing.order.createdBy ?? existing.createdBy) === actorId
          ? { visitId: id, visitCompleted: existing.status === "completed" }
          : { error: "This visit is no longer available for a new order." };
      }
      const draft =
        existing.orderDraft?.actorId === actorId ? existing.orderDraft.input : undefined;
      if (
        !draft ||
        draft.facilityId !== facilityId ||
        draft.formId !== formId ||
        draft.familySizeOptionId !== familySizeOptionId
      ) {
        return { error: "Save the order on the Take order step before completing it." };
      }
      if (!facility) {
        return { error: "Choose an active location." };
      }
      const orderForms = await settings.readOrderForms();
      const forms = orderForms.forms.filter(({ facilityIds }) => facilityIds.includes(facilityId));
      const form = forms.find((entry) => entry.id === formId);
      if (!form) {
        return {
          error: forms.length
            ? "Choose an order form currently available at this location."
            : "This location has no order forms and cannot take orders.",
        };
      }
      const primaryService = await activeOrderServices(transaction)
        .where("id", "=", form.serviceId)
        .forShare()
        .executeTakeFirst();
      if (!primaryService) {
        return {
          error:
            "The primary service is no longer available. Ask an administrator to update the order form.",
        };
      }
      if (resourceQuantities.has(primaryService.id)) {
        return {
          error: "The primary service is already included. Remove it from additional resources.",
        };
      }
      const fields = summarizeOrderFields(form, customFields);
      if ("error" in fields) {
        return { error: fields.error };
      }
      if (products.length) {
        await lockProducts(
          transaction,
          facilityId,
          products.map(({ productId }) => productId),
        );
      }

      const { configuration } = await settings.readProductCategories();
      const categoryIds = new Set(form.categoryIds);

      const [client, volunteer, catalog, services] = await Promise.all([
        transaction
          .selectFrom("people")
          .select("id")
          .where("id", "=", clientId)
          .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
          .forShare()
          .executeTakeFirst(),
        transaction
          .selectFrom("people")
          .select("id")
          .where("userId", "=", actorId)
          .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
          .executeTakeFirst(),
        loadCatalog(transaction, facilityId, configuration),
        resources.length
          ? resourcesAt(transaction, facility.services)
              .where("id", "in", [...resourceQuantities.keys()])
              .forShare()
              .execute()
          : [],
      ]);
      if (!client) {
        return { error: "Choose a valid client." };
      }
      if (services.length !== resources.length) {
        return { error: "An additional resource is no longer available at this location." };
      }
      const size = catalog.familySizeOptions.find((option) => option.id === familySizeOptionId);
      if (!size) {
        return { error: "Choose a family size from the current order form." };
      }

      const requested = new Map(products.map(({ productId, quantity }) => [productId, quantity]));
      const orderWriteIns: NonNullable<VisitOrder["writeIns"]> = [];
      const orderCategoryNotes: NonNullable<VisitOrder["categoryNotes"]> = [];
      const orderProducts: VisitOrder["products"] = [];
      const stockDeductions = [];
      const categories = new Map(catalog.categories.map((category) => [category.id, category]));
      for (const categoryId of categoryIds) {
        const category = categories.get(categoryId);
        if (!category) {
          continue;
        }
        let remaining = orderCategoryLimit(category, size.id);
        for (const { name, quantity } of writeIns.filter(
          (item) => item.categoryId === categoryId,
        )) {
          if (!category.allowWriteIns || (remaining !== null && quantity > remaining)) {
            return {
              error: `Check the write-in settings and family size limit for ${category.name}.`,
            };
          }
          if (remaining !== null) {
            remaining -= quantity;
          }
          orderWriteIns.push({ name, quantity, category: category.name });
        }
        const categoryNote = categoryNotes.find((entry) => entry.categoryId === categoryId);
        if (categoryNote && category.allowNotes) {
          orderCategoryNotes.push({ category: category.name, note: categoryNote.note });
        }
        for (const product of category.products) {
          const quantity = requested.get(product.id) ?? 0;
          if (quantity > productSelectionLimit(product, remaining)) {
            return {
              error: `Check the ${category.name} limit and the quantity available for ${product.name}.`,
            };
          }
          if (quantity > 0) {
            if (remaining !== null) {
              remaining -= quantity;
            }
            orderProducts.push({
              productId: product.id,
              name: product.name,
              category: category.name,
              quantity,
            });
          }
          if (product.status === "on_hand" && quantity > 0) {
            stockDeductions.push({ id: product.id, quantity: product.quantity - quantity });
          }
        }
      }
      if (orderProducts.length !== products.length) {
        return { error: "A product is no longer on the order form." };
      }
      if (
        orderWriteIns.length !== writeIns.length ||
        orderCategoryNotes.length !== categoryNotes.length
      ) {
        return {
          error: "A write-in item or category note is no longer allowed on this order form.",
        };
      }

      const administrations: Visit["administrations"] = [primaryService, ...services].map(
        ({ id: serviceId, name: serviceName }) => ({
          serviceId,
          serviceName,
          quantity: resourceQuantities.get(serviceId) ?? 1,
          customFields: {},
        }),
      );
      const order: VisitOrder = {
        createdBy: actorId,
        serviceId: primaryService.id,
        notes,
        customFieldSummary: fields.summary,
        familySize: size.label,
        facilityId,
        facilityName: facility.name,
        form: { id: form.id, name: form.name },
        products: orderProducts,
        writeIns: orderWriteIns,
        categoryNotes: orderCategoryNotes,
      };
      await transaction
        .updateTable("visits")
        .set({
          status: completeVisit ? "completed" : "in_progress",
          updatedBy: actorId,
          updatedAt: new Date().toISOString(),
          performedByVolunteerId: existing.performedByVolunteerId ?? volunteer?.id ?? null,
          orderDraft: null,
        })
        .where("id", "=", id)
        .execute();
      const { nextPosition } = await transaction
        .selectFrom("visitAdministrations")
        .select(sql<number>`coalesce(max(position) + 1, 0)`.as("nextPosition"))
        .where("visitId", "=", id)
        .executeTakeFirstOrThrow();
      await insertVisitAdministrations(transaction, id, administrations, nextPosition, {
        index: 0,
        order,
      });

      for (const product of stockDeductions) {
        await transaction
          .updateTable("products")
          .set({ quantity: product.quantity, revision: randomUUID() })
          .where("facilityId", "=", facilityId)
          .where("id", "=", product.id)
          .execute();
      }
      return { visitId: id, visitCompleted: completeVisit };
    });
  }
}

function productValues(product: ProductInput) {
  return {
    name: product.name,
    categoryId: product.categoryId,
    status: product.status,
    quantity: product.status === "on_hand" ? product.quantity : null,
    revision: randomUUID(),
  };
}

function productWriteConflict(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
    return { kind: "duplicate" as const };
  }
  throw error;
}

function lockProducts(db: Database, facilityId: string, ids: string[]) {
  return db
    .selectFrom("products")
    .select(["id", "name", "revision"])
    .where("facilityId", "=", facilityId)
    .where("id", "in", ids)
    .orderBy("id")
    .forUpdate()
    .execute();
}

function activeFacility(db: Database, facilityId: string) {
  return db
    .selectFrom("facilities")
    .select(["name", "services"])
    .where("id", "=", facilityId)
    .where("active", "=", true);
}

function orderFormFacilities(db: Database) {
  return db.selectFrom("facilities").select(["id", "name"]).orderBy("name").orderBy("id");
}

function lockProductCategories(db: Database, mode: "shared" | "exclusive") {
  // The category configuration is stored outside PostgreSQL. Serialize its writes
  // with operations that use those category IDs so a referenced category can't disappear.
  const key = sql`hashtextextended('open-pantry:product-categories', 0)`;
  return (
    mode === "shared"
      ? sql`select pg_advisory_xact_lock_shared(${key})`
      : sql`select pg_advisory_xact_lock(${key})`
  ).execute(db);
}

function loadProducts(db: Database, facilityId: string) {
  return db
    .selectFrom("products")
    .selectAll()
    .where("facilityId", "=", facilityId)
    .orderBy("name")
    .orderBy("id")
    .execute();
}

function toManagedProduct({
  status,
  quantity,
  facilityId: _facilityId,
  ...fields
}: ProductRow): ManagedProduct {
  if (status !== "on_hand") {
    return { ...fields, status };
  }
  if (quantity === null) {
    throw new Error("An on-hand product must have a quantity.");
  }
  return { ...fields, status, quantity };
}

async function loadCatalog(
  db: Database,
  facilityId: string,
  configuration: ProductCategoriesConfiguration,
): Promise<OrderSetup["catalog"]> {
  const byCategory = new Map<string, OrderSetup["catalog"]["categories"][number]["products"]>();
  for (const row of await loadProducts(db, facilityId)) {
    const { categoryId, revision: _revision, ...product } = toManagedProduct(row);
    const products = byCategory.get(categoryId) ?? [];
    products.push(product);
    byCategory.set(categoryId, products);
  }
  return {
    ...configuration,
    categories: configuration.categories.map((category) => ({
      ...category,
      products: byCategory.get(category.id) ?? [],
    })),
  };
}

function activeOrderServices(db: Database) {
  return db
    .selectFrom("serviceDefinitions")
    .select(["id", "name"])
    .where("active", "=", true)
    .orderBy("name")
    .orderBy("id");
}

function resourcesAt(db: Database, services: string[]) {
  return activeOrderServices(db).where((expression) =>
    services.length
      ? expression.or([expression("name", "in", services), expression("id", "in", services)])
      : expression.val(false),
  );
}
