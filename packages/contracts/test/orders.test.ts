import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  completeOrderSchema,
  orderCategoryLimit,
  productCategoriesConfigurationSchema,
  productInputSchema,
  productSelectionLimit,
} from "../src/orders.js";

const categoryId = "ac192145-0576-47dd-ae32-5626135453b5";
const productId = "5ffe3f9f-7abf-4737-9612-9fd9e23c3e6e";
const item = { id: productId, name: "Beans" };
const small = "a296dedd-8039-4eba-9a4f-2a36dbe1a288";
const large = "448373f1-e3fb-48ee-84cd-e090c24b1b8a";
const category = { id: categoryId, name: "Protein", limits: { [small]: 2, [large]: 4 } };
const configuration = {
  familySizeOptions: [
    { id: small, label: "Small" },
    { id: large, label: "Large" },
  ],
  categories: [category],
};

describe("product categories", () => {
  it("uses the allowance for the selected family size option", () => {
    expect(productCategoriesConfigurationSchema.safeParse(configuration).success).toBe(true);
    expect(orderCategoryLimit(category, small)).toBe(2);
    expect(orderCategoryLimit(category, large)).toBe(4);
    expect(orderCategoryLimit(category, productId)).toBe(0);
  });

  it("distinguishes no category limit from zero and still respects product availability", () => {
    const unlimited = { ...category, limits: null };
    expect(
      productCategoriesConfigurationSchema.parse({ ...configuration, categories: [unlimited] })
        .categories,
    ).toEqual([unlimited]);
    expect(orderCategoryLimit({ ...category, limits: { [small]: 0, [large]: 4 } }, small)).toBe(0);
    expect(orderCategoryLimit(unlimited, small)).toBeNull();
    expect(orderCategoryLimit(unlimited, large)).toBeNull();
    expect(productSelectionLimit({ ...item, status: "available" }, null)).toBe(100);
    expect(productSelectionLimit({ ...item, status: "on_hand", quantity: 3 }, null)).toBe(3);
    expect(productSelectionLimit({ ...item, status: "unavailable" }, null)).toBe(0);
  });

  it("requires distinct options and exactly one allowance per option", () => {
    const invalidConfigurations = [
      {
        ...configuration,
        familySizeOptions: [
          { id: small, label: "Small" },
          { id: large, label: "small" },
        ],
      },
      {
        ...configuration,
        familySizeOptions: [
          { id: small, label: "Small" },
          { id: small, label: "Large" },
        ],
      },
      { ...configuration, categories: [{ ...category, limits: { [small]: 2 } }] },
      { ...configuration, categories: [{ ...category, limits: { [small]: 2, [productId]: 4 } }] },
      { ...configuration, categories: [category, category] },
    ];
    for (const invalid of invalidConfigurations) {
      expect(productCategoriesConfigurationSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it("uses the category allowance for uncounted stock and caps counted or unavailable stock", () => {
    for (const status of ["available", "low_stock", "unavailable"] as const) {
      expect(productSelectionLimit({ ...item, status }, 4)).toBe(status === "unavailable" ? 0 : 4);
      expect(
        productInputSchema.safeParse({ name: item.name, categoryId, status, quantity: 3 }).success,
      ).toBe(false);
    }
    const counted = { ...item, status: "on_hand" as const, quantity: 3 };
    expect(productSelectionLimit(counted, 4)).toBe(3);
    expect(productSelectionLimit(counted, 2)).toBe(2);
    expect(productSelectionLimit(counted, -1)).toBe(0);
  });
});

it("accepts resource-only orders and rejects empty orders and duplicate selections", () => {
  const order = {
    id: categoryId,
    clientId: "client",
    facilityId: "facility",
    familySizeOptionId: small,
    formId: randomUUID(),
    notes: "",
    products: [],
    resources: [],
  };
  const resource = { serviceId: "service", quantity: 1 };
  const line = { productId, quantity: 1 };
  expect(completeOrderSchema.safeParse({ ...order, resources: [resource] }).success).toBe(true);
  expect(completeOrderSchema.safeParse(order).success).toBe(false);
  expect(completeOrderSchema.safeParse({ ...order, resources: [resource, resource] }).success).toBe(
    false,
  );
  expect(completeOrderSchema.safeParse({ ...order, products: [line, line] }).success).toBe(false);
});
