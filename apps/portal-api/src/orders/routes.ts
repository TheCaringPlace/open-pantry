import type { FastifyReply } from "fastify";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import {
  completeOrderSchema,
  openOrderVisitSchema,
  orderFormsSettingsSchema,
  orderFormsVersionSchema,
  managedProductSchema,
  managedProductsSchema,
  orderFacilitiesSchema,
  orderDraftResponseSchema,
  orderReceiptSchema,
  orderCompletionReceiptSchema,
  orderSetupSchema,
  paginationQuerySchema,
  myOrdersSchema,
  problemDetailsSchema,
  productCategoriesVersionSchema,
  productImportResultSchema,
  productImportSchema,
  productInputSchema,
  updateProductSchema,
  text,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { z } from "zod";
import { requirePantryAuthContext } from "../auth/auth-context.js";
import { accessPreHandler } from "../auth/routes.js";
import type { SettingsStore } from "../settings/settings-store.js";
import {
  decodePaginationCursor,
  nextPaginationCursor,
  type PaginationSorting,
} from "../shared/pagination-cursor.js";

const facilityParams = z.object({ facilityId: text() });
const productParams = facilityParams.extend({ productId: z.uuid() });
const openOrderQuery = z.object({ clientId: text() });
const historySorting: PaginationSorting = {
  sortBy: "createdAt",
  sortDirection: "desc",
  sortType: "text",
};

export function registerOrderRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const writeContent = accessPreHandler(auth, persistence, settings, "writeContent");
  const readSetup = accessPreHandler(auth, persistence, settings, [
    "writeContent",
    "manageOperations",
  ]);
  const manage = accessPreHandler(auth, persistence, settings, "manageOperations");
  const orders = persistence.orderRepository;
  const readCategories = async () => (await settings.readProductCategories()).configuration;
  const readForms = () => settings.readOrderForms();
  const tags = ["orders"];

  app.get(
    "/orders/locations/available",
    {
      preHandler: readSetup,
      schema: {
        tags,
        summary: "List active order locations with an assigned form",
        response: { 200: orderFacilitiesSchema },
      },
    },
    async () => {
      const [facilities, { forms }] = await Promise.all([
        persistence.facilityRepository.listActive(),
        readForms(),
      ]);
      const assignedFacilityIds = new Set(forms.flatMap(({ facilityIds }) => facilityIds));
      return facilities.filter(({ id }) => assignedFacilityIds.has(id));
    },
  );

  app.get(
    "/orders/locations",
    {
      preHandler: readSetup,
      schema: {
        tags,
        summary: "List active order locations",
        response: { 200: orderFacilitiesSchema },
      },
    },
    async () => persistence.facilityRepository.listActive(),
  );

  app.get(
    "/orders/locations/:facilityId",
    {
      preHandler: readSetup,
      schema: {
        tags,
        summary: "Get the order forms for a location",
        params: facilityParams,
        response: { 200: orderSetupSchema, 404: problemDetailsSchema },
      },
    },
    async ({ params }, reply) => {
      const setup = await orders.getSetup(params.facilityId, readCategories, readForms);
      return setup ?? sendProblem(reply, 404, "This order location is no longer active.");
    },
  );

  app.get(
    "/orders/forms",
    {
      preHandler: manage,
      schema: {
        tags,
        summary: "Get order forms and location assignments",
        response: { 200: orderFormsSettingsSchema },
      },
    },
    () => orders.getOrderForms(readCategories, readForms),
  );

  app.put(
    "/orders/forms",
    {
      preHandler: manage,
      schema: {
        tags,
        summary: "Save order forms and location assignments",
        body: orderFormsVersionSchema,
        response: {
          200: orderFormsSettingsSchema,
          400: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
    },
    async ({ body }, reply) => {
      const result = await orders.saveOrderForms(body, readCategories, readForms, (value) =>
        settings.writeOrderForms(value),
      );
      switch (result.kind) {
        case "invalid-location":
          return sendProblem(
            reply,
            409,
            "A selected location is no longer available. Reload before saving.",
          );
        case "changed":
          return sendProblem(
            reply,
            409,
            "The order forms changed while you were editing. Reload before saving.",
          );
        case "invalid-category":
          return sendProblem(
            reply,
            409,
            "A selected product category is no longer available. Reload before saving.",
          );
        case "invalid-service":
          return sendProblem(reply, 409, "Choose an active primary service for the order form.");
      }
      return result.value;
    },
  );

  app.get(
    "/products/categories",
    {
      preHandler: manage,
      schema: {
        tags,
        summary: "Get shared product categories and family size options",
        response: { 200: productCategoriesVersionSchema },
      },
    },
    () => settings.readProductCategories(),
  );

  app.put(
    "/products/categories",
    {
      preHandler: manage,
      schema: {
        tags,
        summary: "Save shared product categories and family size options",
        body: productCategoriesVersionSchema,
        response: {
          200: productCategoriesVersionSchema,
          400: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
    },
    async ({ body }, reply) => {
      const result = await orders.saveProductCategories(
        body,
        () => settings.readProductCategories(),
        (value) => settings.writeProductCategories(value),
        readForms,
      );
      if (result.kind === "in-use") {
        return sendProblem(
          reply,
          409,
          `Move or remove products in these categories before deleting them: ${result.names.join(", ")}.`,
        );
      }
      if (result.kind === "on-form") {
        return sendProblem(
          reply,
          409,
          `Remove these categories from order forms before deleting them: ${result.names.join(", ")}.`,
        );
      }
      return result.kind === "saved"
        ? result.value
        : sendProblem(
            reply,
            409,
            "Product categories changed while you were editing. Reload before saving.",
          );
    },
  );

  app.get(
    "/products/for-facility/:facilityId",
    {
      preHandler: manage,
      schema: {
        tags,
        summary: "List products",
        params: facilityParams,
        response: { 200: managedProductsSchema, 404: problemDetailsSchema },
      },
    },
    async ({ params }, reply) => {
      const products = await orders.listProducts(params.facilityId);
      return products ?? productProblem(reply, "missing-facility");
    },
  );

  app.post(
    "/products/for-facility/:facilityId",
    {
      preHandler: manage,
      schema: {
        tags,
        summary: "Create a product",
        params: facilityParams,
        body: productInputSchema,
        response: {
          201: managedProductSchema,
          404: problemDetailsSchema,
          400: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
    },
    async ({ params, body }, reply) => {
      const result = await orders.changeProduct(
        params.facilityId,
        { kind: "create", product: body },
        readCategories,
      );
      return result.kind === "saved"
        ? reply.code(201).send(result.product)
        : productProblem(reply, result.kind);
    },
  );

  app.put(
    "/products/for-facility/:facilityId/:productId",
    {
      preHandler: manage,
      schema: {
        tags,
        summary: "Update a product",
        params: productParams,
        body: updateProductSchema,
        response: {
          200: managedProductSchema,
          404: problemDetailsSchema,
          400: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
    },
    async ({ params, body }, reply) => {
      const result = await orders.changeProduct(
        params.facilityId,
        { kind: "update", id: params.productId, ...body },
        readCategories,
      );
      return result.kind === "saved" ? result.product : productProblem(reply, result.kind);
    },
  );

  app.post(
    "/products/for-facility/:facilityId/import",
    {
      preHandler: manage,
      schema: {
        tags,
        summary: "Import products",
        params: facilityParams,
        body: productImportSchema,
        response: {
          200: productImportResultSchema,
          404: problemDetailsSchema,
          400: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
    },
    async ({ params, body }, reply) => {
      const result = await orders.importProducts(params.facilityId, body, readCategories);
      if (result.kind === "missing-facility") {
        return productProblem(reply, result.kind);
      }
      return result.kind === "imported"
        ? { created: result.created, updated: result.updated }
        : sendProblem(
            reply,
            409,
            result.kind === "invalid-category"
              ? "A product category is no longer available. Preview the CSV again."
              : "A product changed or a name is already in use. Preview the CSV again.",
          );
    },
  );

  app.delete(
    "/products/for-facility/:facilityId/:productId",
    {
      preHandler: manage,
      schema: {
        tags,
        summary: "Remove a product",
        params: productParams,
        querystring: updateProductSchema.pick({ revision: true }),
        response: {
          204: z.undefined(),
          404: problemDetailsSchema,
          400: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
    },
    async ({ params, query }, reply) => {
      const result = await orders.changeProduct(
        params.facilityId,
        { kind: "delete", id: params.productId, revision: query.revision },
        readCategories,
      );
      if (result.kind === "deleted") {
        return reply.code(204).send();
      }
      return productProblem(reply, result.kind);
    },
  );

  app.get(
    "/me/orders",
    {
      preHandler: writeContent,
      schema: {
        tags,
        summary: "List in-progress and completed orders for the signed-in user",
        querystring: paginationQuerySchema.pick({ cursor: true, pageSize: true }),
        response: { 200: myOrdersSchema, 400: problemDetailsSchema },
      },
    },
    async (request, reply) => {
      const { cursor, pageSize = 20 } = request.query;
      const position = cursor ? decodePaginationCursor(cursor, historySorting) : null;
      if (cursor && !z.iso.datetime().safeParse(position?.sortValue).success) {
        return sendProblem(reply, 400, "The order history cursor is invalid.");
      }
      const rows = await orders.listMyOrders(
        requirePantryAuthContext(request).user.id,
        position,
        pageSize,
      );
      const next = nextPaginationCursor(rows, pageSize, historySorting);
      return {
        items: rows.slice(0, pageSize).map(({ sortValue: _sortValue, ...order }) => order),
        ...(next ? { cursor: next } : {}),
      };
    },
  );

  const draftParams = z.object({ visitId: text() });
  app.get(
    "/orders/open",
    {
      preHandler: writeContent,
      schema: {
        tags,
        summary: "Find an in-progress visit that can take an order",
        querystring: openOrderQuery,
        response: { 200: z.object({ visit: openOrderVisitSchema }) },
      },
    },
    async (request) => ({
      visit: await orders.findOpenVisit(
        request.query.clientId,
        requirePantryAuthContext(request).user.id,
      ),
    }),
  );
  app.get(
    "/orders/drafts/:visitId",
    {
      preHandler: writeContent,
      schema: {
        tags,
        summary: "Get the signed-in user's in-progress order",
        params: draftParams,
        response: { 200: orderDraftResponseSchema },
      },
    },
    async (request) => ({
      draft: await orders.getDraft(
        request.params.visitId,
        requirePantryAuthContext(request).user.id,
      ),
    }),
  );

  app.put(
    "/orders/drafts/:visitId",
    {
      preHandler: writeContent,
      schema: {
        tags,
        summary: "Save an in-progress order without deducting stock",
        params: draftParams,
        body: completeOrderSchema,
        response: { 200: orderReceiptSchema, 400: problemDetailsSchema, 409: problemDetailsSchema },
      },
    },
    async (request, reply) => {
      const { visitId } = request.params;
      if (request.body.id !== visitId) {
        return sendProblem(reply, 400, "The order must match the selected visit.");
      }
      const saved = await orders.saveDraft(request.body, requirePantryAuthContext(request).user.id);
      return saved
        ? { visitId }
        : sendProblem(reply, 409, "This visit is no longer available for a new order.");
    },
  );

  app.post(
    "/orders",
    {
      preHandler: writeContent,
      schema: {
        tags,
        summary: "Complete an order and optionally complete the visit",
        body: completeOrderSchema,
        response: {
          201: orderCompletionReceiptSchema,
          400: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await orders.complete(
        request.body,
        requirePantryAuthContext(request).user.id,
        readCategories,
        readForms,
      );
      return result.visitId === undefined
        ? sendProblem(reply, 409, result.error)
        : reply.code(201).send(result);
    },
  );
}

function productProblem(reply: FastifyReply, kind: string) {
  if (kind === "missing-facility") {
    return sendProblem(reply, 404, "This facility is no longer active.");
  }
  if (kind === "duplicate") {
    return sendProblem(reply, 409, "A product with this name already exists.");
  }
  if (kind === "invalid-category") {
    return sendProblem(reply, 409, "Choose a current product category.");
  }
  return sendProblem(
    reply,
    409,
    "This product or its stock changed. Reload before making changes.",
  );
}
