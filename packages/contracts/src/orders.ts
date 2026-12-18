import { z } from "zod";
import { paginate } from "./api.js";
import { text } from "./common.js";
import { customFieldDefinitionSchema, customFieldsSchema, type CustomFields } from "./fields.js";

const name = z.string().trim().min(1).max(120);
const units = z.number().int().min(0).max(100_000);
export const maxOrderLineQuantity = 100;
export const stockStatusSchema = z.enum(["available", "low_stock", "on_hand", "unavailable"]);
const countedStock = { status: z.literal("on_hand"), quantity: units };
const uncountedStock = { status: stockStatusSchema.exclude(["on_hand"]) };
const productSchema = z.discriminatedUnion("status", [
  z.strictObject({ id: z.uuid(), name, ...countedStock }),
  z.strictObject({ id: z.uuid(), name, ...uncountedStock }),
]);
const productInputFields = { name, categoryId: z.uuid() };
const countedProduct = z.strictObject({ ...productInputFields, ...countedStock });
const uncountedProduct = z.strictObject({ ...productInputFields, ...uncountedStock });
export const productInputSchema = z.discriminatedUnion("status", [
  countedProduct,
  uncountedProduct,
]);
const productRecordFields = { id: z.uuid(), revision: z.uuid() };
export const managedProductSchema = z.discriminatedUnion("status", [
  countedProduct.extend(productRecordFields),
  uncountedProduct.extend(productRecordFields),
]);
export const managedProductsSchema = z.array(managedProductSchema);
export const updateProductSchema = z.strictObject({
  revision: z.uuid(),
  product: productInputSchema,
});
export const maxProductImportRows = 1_000;
export function productNameKey(value: string) {
  return value.trim().toLowerCase();
}

export const productImportSchema = z.strictObject({
  rows: z
    .array(
      z.strictObject({ id: z.uuid(), revision: z.uuid().nullable(), product: productInputSchema }),
    )
    .min(1)
    .max(maxProductImportRows)
    .refine((rows) => new Set(rows.map(({ id }) => id.toLowerCase())).size === rows.length, {
      message: "Import row IDs must be unique.",
    })
    .refine(
      (rows) =>
        new Set(rows.map(({ product }) => productNameKey(product.name))).size === rows.length,
      {
        message: "Import product names must be unique.",
      },
    ),
});
export const productImportResultSchema = z.object({
  created: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
});

const productCategorySchema = z.object({
  id: z.uuid(),
  name,
  limits: z.record(z.uuid(), units.max(maxOrderLineQuantity)).nullable(),
  allowWriteIns: z.boolean().optional(),
  allowNotes: z.boolean().optional(),
});
const familySizeOptionSchema = z.object({ id: z.uuid(), label: z.string().trim().min(1).max(40) });

export const productCategoriesConfigurationSchema = z
  .object({
    familySizeOptions: z.array(familySizeOptionSchema).min(1).max(20),
    categories: z.array(productCategorySchema).max(40),
  })
  .superRefine(({ familySizeOptions, categories }, context) => {
    const optionIds = new Set(familySizeOptions.map(({ id }) => id));
    const optionLabels = new Set(familySizeOptions.map(({ label }) => label.toLowerCase()));
    if (
      optionIds.size !== familySizeOptions.length ||
      optionLabels.size !== familySizeOptions.length
    ) {
      context.addIssue({ code: "custom", message: "Family size options must be unique." });
    }
    const categoryIds = new Set<string>();
    for (const category of categories) {
      if (category.limits !== null) {
        const limits = Object.keys(category.limits);
        if (limits.length !== optionIds.size || limits.some((id) => !optionIds.has(id))) {
          context.addIssue({
            code: "custom",
            message: `${category.name} needs a limit for every family size option.`,
          });
        }
      }
      categoryIds.add(category.id);
    }
    if (categoryIds.size !== categories.length) {
      context.addIssue({
        code: "custom",
        message: "Product category IDs must be unique.",
      });
    }
  });

const oneToTwo = { id: "00000000-0000-4000-8000-000000000001", label: "1–2" };
const threeToFour = { id: "00000000-0000-4000-8000-000000000002", label: "3–4" };
const fiveToSix = { id: "00000000-0000-4000-8000-000000000003", label: "5–6" };
const sevenPlus = { id: "00000000-0000-4000-8000-000000000004", label: "7+" };

type CategoryAllowance = number | null;
type PaperAllowances = [number, number, number, number] | null;
// Column order matches the family sizes above. Keep the category IDs stable: products reference them.
const paperOrderCategories: [id: number, name: string, limits: PaperAllowances][] = [
  [1, "Canned Vegetables", [2, 3, 4, 4]],
  [2, "Canned Fruit", [2, 3, 4, 4]],
  [3, "Protein", [1, 2, 2, 3]],
  [4, "Cereal", [1, 1, 2, 2]],
  [5, "Soup", [3, 4, 4, 5]],
  [6, "Household", [1, 2, 2, 3]],
  [7, "Personal Care", [1, 2, 3, 4]],
  [8, "Pasta / Rice", [2, 3, 3, 4]],
  [9, "Miscellaneous", [2, 3, 3, 4]],
  [10, "Baby Nonfood", [1, 1, 1, 1]],
  [11, "Baby Food", [2, 2, 2, 2]],
  [12, "Adult Incontinence Supplies", null],
  [13, "Milk", [1, 1, 2, 2]],
  [14, "Bread", [2, 3, 3, 4]],
  [15, "Refrigerator / Freezer", null],
  [16, "Meat", [2, 2, 3, 3]],
  [17, "Dessert", [1, 2, 3, 4]],
  [18, "Diapers", null],
  [19, "Menstrual Products", null],
  [20, "Toilet Paper", [1, 2, 3, 4]],
  [21, "Produce", null],
];

export const defaultProductCategoriesConfiguration: ProductCategoriesConfiguration = {
  familySizeOptions: [oneToTwo, threeToFour, fiveToSix, sevenPlus],
  categories: paperOrderCategories.map(([id, categoryName, limits]) => ({
    id: `00000000-0000-4000-8001-${String(id).padStart(12, "0")}`,
    name: categoryName,
    ...([1, 3, 5, 6, 9, 15, 16, 17, 21].includes(id) ? { allowWriteIns: true } : {}),
    limits: limits && {
      [oneToTwo.id]: limits[0],
      [threeToFour.id]: limits[1],
      [fiveToSix.id]: limits[2],
      [sevenPlus.id]: limits[3],
    },
  })),
};
export const productCategoriesVersionSchema = z.object({
  revision: z.uuid().nullable(),
  configuration: productCategoriesConfigurationSchema,
});
const facilityChoiceSchema = z.object({ id: text(), name: text() });
export const orderFacilitiesSchema = z.array(facilityChoiceSchema);
const orderFormSchema = z.object({
  id: z.uuid(),
  name,
  serviceId: text(),
  facilityIds: z.array(text()).refine((ids) => new Set(ids).size === ids.length, {
    message: "Assign each location only once per form.",
  }),
  customFields: z
    .array(customFieldDefinitionSchema)
    .max(40)
    .refine((fields) => new Set(fields.map(({ key }) => key)).size === fields.length, {
      message: "Custom field keys must be unique.",
    })
    .refine(
      (fields) =>
        fields.every(
          ({ fieldType, options }) =>
            fieldType !== "select" ||
            (options.length > 0 &&
              new Set(options.map(({ value }) => value)).size === options.length),
        ),
      { message: "Select fields need at least one option and unique option values." },
    )
    .optional(),
  categoryIds: z
    .array(z.uuid())
    .max(40)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: "Include each category only once per form.",
    }),
});
export const maxOrderForms = 100;
const orderFormsSchema = z
  .array(orderFormSchema)
  .max(maxOrderForms)
  .refine(
    (forms) =>
      new Set(forms.map(({ id }) => id)).size === forms.length &&
      new Set(forms.map(({ name: formName }) => productNameKey(formName))).size === forms.length,
    { message: "Order form names and IDs must be unique." },
  );
export const orderFormsVersionSchema = z.object({
  revision: z.uuid().nullable(),
  forms: orderFormsSchema,
});
export const orderFormsSettingsSchema = orderFormsVersionSchema.extend({
  facilities: orderFacilitiesSchema,
  services: z.array(facilityChoiceSchema),
  categories: z.array(productCategorySchema),
});
const orderCatalogSchema = productCategoriesConfigurationSchema.safeExtend({
  categories: z.array(productCategorySchema.extend({ products: z.array(productSchema) })),
});
export const orderSetupSchema = z.object({
  catalog: orderCatalogSchema,
  forms: orderFormsSchema,
  resources: z.array(facilityChoiceSchema),
});

const visitOrderInformation = {
  facilityId: text(),
  notes: z.string().trim().max(2000),
};
const orderLineSchema = z.object({
  productId: z.uuid(),
  quantity: units.min(1).max(maxOrderLineQuantity),
});
const writeInFields = { name, quantity: orderLineSchema.shape.quantity };
const categoryNoteText = z.string().trim().min(1).max(2000);
export const completeOrderSchema = z
  .object({
    ...visitOrderInformation,
    id: z.uuid(),
    clientId: text(),
    formId: z.uuid(),
    completeVisit: z.boolean().optional(),
    customFields: customFieldsSchema,
    familySizeOptionId: z.uuid(),
    products: z.array(orderLineSchema).max(4000),
    writeIns: z
      .array(z.object({ categoryId: z.uuid(), ...writeInFields }))
      .max(400)
      .optional(),
    categoryNotes: z
      .array(z.object({ categoryId: z.uuid(), note: categoryNoteText }))
      .max(40)
      .optional(),
    resources: z.array(z.object({ serviceId: text(), quantity: units.min(1).max(100) })).max(250),
  })
  .superRefine(({ products, resources, writeIns, categoryNotes }, context) => {
    if (!products.length && !resources.length && !writeIns?.length) {
      context.addIssue({
        code: "custom",
        message: "Add at least one product, write-in item, or additional resource.",
      });
    }
    if (
      categoryNotes &&
      new Set(categoryNotes.map(({ categoryId }) => categoryId)).size !== categoryNotes.length
    ) {
      context.addIssue({ code: "custom", message: "Enter only one note per category." });
    }
    if (
      new Set(products.map(({ productId }) => productId)).size !== products.length ||
      new Set(resources.map(({ serviceId }) => serviceId)).size !== resources.length
    ) {
      context.addIssue({
        code: "custom",
        message: "Select each product and resource only once.",
      });
    }
  });

export const visitOrderSchema = z.object({
  ...visitOrderInformation,
  serviceId: text().optional(),
  createdBy: text().optional(),
  familySize: familySizeOptionSchema.shape.label,
  facilityName: text(),
  form: orderFormSchema.pick({ id: true, name: true }).optional(),
  customFieldSummary: z
    .array(z.object({ key: z.string(), label: text(), value: z.string() }))
    .optional(),
  products: z.array(orderLineSchema.extend({ name, category: name })),
  writeIns: z.array(z.object({ category: name, ...writeInFields })).optional(),
  categoryNotes: z.array(z.object({ category: name, note: categoryNoteText })).optional(),
});
export const orderReceiptSchema = z.object({ visitId: text() });
export const orderCompletionReceiptSchema = orderReceiptSchema.extend({
  visitCompleted: z.boolean(),
});
export const orderDraftResponseSchema = z.object({ draft: completeOrderSchema.nullable() });
export const openOrderVisitSchema = z
  .object({
    id: z.uuid(),
    occurredAt: z.iso.datetime({ offset: true }),
    hasDraft: z.boolean(),
  })
  .nullable();
export const myOrdersSchema = paginate(
  z.object({
    id: text(),
    clientId: text(),
    clientName: z.string(),
    facilityName: text().nullable(),
    status: z.enum(["in_progress", "completed"]),
    occurredAt: z.iso.datetime({ offset: true }),
    createdAt: z.iso.datetime({ offset: true }),
  }),
);

export type ProductCategoriesConfiguration = z.infer<typeof productCategoriesConfigurationSchema>;
export type ProductCategoriesVersion = z.infer<typeof productCategoriesVersionSchema>;
export type OrderSetup = z.infer<typeof orderSetupSchema>;
export type OrderFormsVersion = z.infer<typeof orderFormsVersionSchema>;
export type OrderForm = z.infer<typeof orderFormSchema>;

export function summarizeOrderFields(form: OrderForm, values: CustomFields) {
  const definitions = new Map((form.customFields ?? []).map((field) => [field.key, field]));
  for (const [key, value] of Object.entries(values)) {
    const field = definitions.get(key);
    if (!field) {
      return { error: "The order form fields have changed. Reload the form before continuing." };
    }
    if (value === null) {
      continue;
    }
    const schemas = {
      boolean: z.boolean(),
      number: z.number(),
      select: z.string().refine((option) => field.options.some(({ value: id }) => id === option)),
      date: z.iso.date(),
      datetime: z.iso.datetime({ local: true, offset: true }),
      text: z.string().max(2000),
      long_text: z.string().max(2000),
    };
    if (!schemas[field.fieldType].safeParse(value).success) {
      return { error: `Enter a valid value for ${field.label}.` };
    }
  }
  return {
    summary: (form.customFields ?? []).flatMap(({ key, label, options, fieldType }) => {
      if (fieldType === "boolean") {
        return [{ key, label, value: values[key] === true ? "Yes" : "No" }];
      }
      const value = values[key];
      if (value == null || value === "") {
        return [];
      }
      const optionLabel =
        fieldType === "select"
          ? options.find((option) => option.value === value)?.label
          : undefined;
      return [{ key, label, value: optionLabel ?? String(value) }];
    }),
  };
}
export type ProductCategory = z.infer<typeof productCategorySchema>;
export type Product = z.infer<typeof productSchema>;
export type ProductInput = z.infer<typeof productInputSchema>;
export type ManagedProduct = z.infer<typeof managedProductSchema>;
export type ProductImport = z.infer<typeof productImportSchema>;
export type ProductImportResult = z.infer<typeof productImportResultSchema>;
export type StockStatus = z.infer<typeof stockStatusSchema>;
export type CompleteOrder = z.infer<typeof completeOrderSchema>;
export type VisitOrder = z.infer<typeof visitOrderSchema>;

export function orderCategoryLimit(
  category: ProductCategory,
  familySizeOptionId: string,
): CategoryAllowance {
  return category.limits === null ? null : (category.limits[familySizeOptionId] ?? 0);
}

export function productSelectionLimit(
  product: Product,
  categoryRemaining: CategoryAllowance,
): number {
  if (product.status === "unavailable") {
    return 0;
  }
  const categoryMaximum = categoryRemaining ?? maxOrderLineQuantity;
  const stockMaximum = product.status === "on_hand" ? product.quantity : maxOrderLineQuantity;
  return Math.max(0, Math.min(categoryMaximum, stockMaximum, maxOrderLineQuantity));
}
