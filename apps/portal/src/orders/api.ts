import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import type {
  CompleteOrder,
  OrderFormsVersion,
  PaginationQuery,
  ProductCategoriesVersion,
  ProductImport,
  ProductInput,
} from "@thecaringplace/open-pantry-contracts";

const alphabeticalCategories = <T extends { name: string }>(categories: T[]) =>
  categories.toSorted((a, b) => a.name.localeCompare(b.name));

const sortCategoryConfiguration = <T extends ProductCategoriesVersion>(settings: T) => ({
  ...settings,
  configuration: {
    ...settings.configuration,
    categories: alphabeticalCategories(settings.configuration.categories),
  },
});

const sortOrderFormChoices = <T extends { categories: { name: string }[] }>(settings: T) => ({
  ...settings,
  categories: alphabeticalCategories(settings.categories),
});

export const getOrderLocations = () =>
  pantryApiClient.GET("/api/orders/locations").then(unwrapApiResponse);

export const getOrderLocationsWithForms = () =>
  pantryApiClient.GET("/api/orders/locations/available").then(unwrapApiResponse);

export const getOrderSetup = (facilityId: string) =>
  pantryApiClient
    .GET("/api/orders/locations/{facilityId}", { params: { path: { facilityId } } })
    .then(unwrapApiResponse);

export const getProductCategories = () =>
  pantryApiClient
    .GET("/api/product-categories")
    .then(unwrapApiResponse)
    .then(sortCategoryConfiguration);

export const getOrderForms = () =>
  pantryApiClient.GET("/api/order-forms").then(unwrapApiResponse).then(sortOrderFormChoices);

export const saveOrderForms = (body: OrderFormsVersion) =>
  pantryApiClient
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

export const saveProductCategories = (body: ProductCategoriesVersion) =>
  pantryApiClient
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

export const getProducts = (facilityId: string) =>
  pantryApiClient
    .GET("/api/facilities/{facilityId}/products", { params: { path: { facilityId } } })
    .then(unwrapApiResponse);

export const createProduct = (facilityId: string, body: ProductInput) =>
  pantryApiClient
    .POST("/api/facilities/{facilityId}/products", { params: { path: { facilityId } }, body })
    .then(unwrapApiResponse);

export const importProducts = (facilityId: string, body: ProductImport) =>
  pantryApiClient
    .POST("/api/facilities/{facilityId}/products/import", {
      params: { path: { facilityId } },
      body,
    })
    .then(unwrapApiResponse);

export const updateProduct = (
  facilityId: string,
  productId: string,
  revision: string,
  product: ProductInput,
) =>
  pantryApiClient
    .PUT("/api/facilities/{facilityId}/products/{productId}", {
      params: { path: { facilityId, productId } },
      body: { revision, product },
    })
    .then(unwrapApiResponse);

export const removeProduct = (facilityId: string, productId: string, revision: string) =>
  pantryApiClient
    .DELETE("/api/facilities/{facilityId}/products/{productId}", {
      params: { path: { facilityId, productId }, query: { revision } },
    })
    .then(unwrapApiResponse);

export const listMyOrders = ({ cursor, pageSize }: PaginationQuery) =>
  pantryApiClient
    .GET("/api/orders/history", {
      params: {
        query: {
          ...(cursor ? { cursor } : {}),
          ...(pageSize === undefined ? {} : { pageSize }),
        },
      },
    })
    .then(unwrapApiResponse);

const orderBody = ({ writeIns, categoryNotes, completeVisit, ...order }: CompleteOrder) => ({
  ...order,
  ...(completeVisit === undefined ? {} : { completeVisit }),
  ...(writeIns === undefined ? {} : { writeIns }),
  ...(categoryNotes === undefined ? {} : { categoryNotes }),
});

export const getOrderDraft = (visitId: string) =>
  pantryApiClient
    .GET("/api/orders/drafts/{visitId}", { params: { path: { visitId } } })
    .then(unwrapApiResponse);

export const getOpenOrderVisit = (clientId: string) =>
  pantryApiClient
    .GET("/api/orders/clients/{clientId}/open-visit", { params: { path: { clientId } } })
    .then(unwrapApiResponse);

export const saveOrderDraft = (order: CompleteOrder) =>
  pantryApiClient
    .PUT("/api/orders/drafts/{visitId}", {
      params: { path: { visitId: order.id } },
      body: orderBody(order),
    })
    .then(unwrapApiResponse);

export const completeOrder = (order: CompleteOrder) =>
  pantryApiClient.POST("/api/orders", { body: orderBody(order) }).then(unwrapApiResponse);
