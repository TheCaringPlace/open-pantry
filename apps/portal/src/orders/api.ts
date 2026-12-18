import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import type {
  CompleteOrder,
  OrderFormsVersion,
  PaginationQuery,
  ProductCategoriesVersion,
  ProductImport,
  ProductInput,
} from "@thecaringplace/open-pantry-contracts";

function alphabeticalCategories<T extends { name: string }>(categories: T[]) {
  return categories.toSorted((a, b) => a.name.localeCompare(b.name));
}

function sortCategoryConfiguration<T extends ProductCategoriesVersion>(settings: T) {
  return {
    ...settings,
    configuration: {
      ...settings.configuration,
      categories: alphabeticalCategories(settings.configuration.categories),
    },
  };
}

function sortOrderFormChoices<T extends { categories: { name: string }[] }>(settings: T) {
  return { ...settings, categories: alphabeticalCategories(settings.categories) };
}

export function getOrderLocations() {
  return pantryApiClient.GET("/api/orders/locations").then(unwrapApiResponse);
}

export function getOrderSetup(facilityId: string) {
  return pantryApiClient
    .GET("/api/orders/locations/{facilityId}", { params: { path: { facilityId } } })
    .then(unwrapApiResponse);
}

export function getProductCategories() {
  return pantryApiClient
    .GET("/api/product-categories")
    .then(unwrapApiResponse)
    .then(sortCategoryConfiguration);
}

export function getOrderForms() {
  return pantryApiClient.GET("/api/order-forms").then(unwrapApiResponse).then(sortOrderFormChoices);
}

export function saveOrderForms(body: OrderFormsVersion) {
  return pantryApiClient
    .PUT("/api/order-forms", {
      body: {
        revision: body.revision,
        forms: body.forms.map(({ customFields, ...form }) => ({
          ...form,
          ...(customFields === undefined ? {} : { customFields }),
        })),
      },
    })
    .then(unwrapApiResponse)
    .then(sortOrderFormChoices);
}

export function saveProductCategories(body: ProductCategoriesVersion) {
  return pantryApiClient
    .PUT("/api/product-categories", {
      body: {
        ...body,
        configuration: {
          ...body.configuration,
          categories: body.configuration.categories.map(
            ({ allowWriteIns, allowNotes, ...category }) => ({
              ...category,
              ...(allowWriteIns === undefined ? {} : { allowWriteIns }),
              ...(allowNotes === undefined ? {} : { allowNotes }),
            }),
          ),
        },
      },
    })
    .then(unwrapApiResponse)
    .then(sortCategoryConfiguration);
}

export function getProducts(facilityId: string) {
  return pantryApiClient
    .GET("/api/products/facilities/{facilityId}", { params: { path: { facilityId } } })
    .then(unwrapApiResponse);
}

export function createProduct(facilityId: string, body: ProductInput) {
  return pantryApiClient
    .POST("/api/products/facilities/{facilityId}", { params: { path: { facilityId } }, body })
    .then(unwrapApiResponse);
}

export function importProducts(facilityId: string, body: ProductImport) {
  return pantryApiClient
    .POST("/api/products/facilities/{facilityId}/import", {
      params: { path: { facilityId } },
      body,
    })
    .then(unwrapApiResponse);
}

export function updateProduct(
  facilityId: string,
  productId: string,
  revision: string,
  product: ProductInput,
) {
  return pantryApiClient
    .PUT("/api/products/facilities/{facilityId}/{productId}", {
      params: { path: { facilityId, productId } },
      body: { revision, product },
    })
    .then(unwrapApiResponse);
}

export function removeProduct(facilityId: string, productId: string, revision: string) {
  return pantryApiClient
    .DELETE("/api/products/facilities/{facilityId}/{productId}", {
      params: { path: { facilityId, productId }, query: { revision } },
    })
    .then(unwrapApiResponse);
}

export function listMyOrders({ cursor, pageSize }: PaginationQuery) {
  return pantryApiClient
    .GET("/api/orders/history", {
      params: {
        query: {
          ...(cursor ? { cursor } : {}),
          ...(pageSize === undefined ? {} : { pageSize }),
        },
      },
    })
    .then(unwrapApiResponse);
}

function orderBody({ writeIns, categoryNotes, completeVisit, ...order }: CompleteOrder) {
  return {
    ...order,
    ...(completeVisit === undefined ? {} : { completeVisit }),
    ...(writeIns === undefined ? {} : { writeIns }),
    ...(categoryNotes === undefined ? {} : { categoryNotes }),
  };
}

export function getOrderDraft(visitId: string) {
  return pantryApiClient
    .GET("/api/orders/drafts/{visitId}", { params: { path: { visitId } } })
    .then(unwrapApiResponse);
}

export function getOpenOrderVisit(clientId: string) {
  return pantryApiClient
    .GET("/api/orders/clients/{clientId}/open-visit", { params: { path: { clientId } } })
    .then(unwrapApiResponse);
}

export function saveOrderDraft(order: CompleteOrder) {
  return pantryApiClient
    .PUT("/api/orders/drafts/{visitId}", {
      params: { path: { visitId: order.id } },
      body: orderBody(order),
    })
    .then(unwrapApiResponse);
}

export function completeOrder(order: CompleteOrder) {
  return pantryApiClient.POST("/api/orders", { body: orderBody(order) }).then(unwrapApiResponse);
}
