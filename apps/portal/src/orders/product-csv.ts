import {
  maxProductImportRows,
  productNameKey,
  productInputSchema,
  stockStatusSchema,
  type ManagedProduct,
  type ProductCategory,
  type ProductInput,
} from "@thecaringplace/open-pantry-contracts";
import Papa from "papaparse";
import { downloadTableCsv } from "../shared/table-csv.js";

export const productCsvColumns = ["name", "category", "status", "quantity"] as const;

export function downloadProductCsv(
  products: ManagedProduct[],
  categoryNames: ReadonlyMap<string, string>,
) {
  const values = {
    name: (product: ManagedProduct) => product.name,
    category: (product: ManagedProduct) => categoryNames.get(product.categoryId),
    status: (product: ManagedProduct) => product.status,
    quantity: (product: ManagedProduct) => (product.status === "on_hand" ? product.quantity : null),
  };
  downloadTableCsv(
    "products",
    products,
    productCsvColumns.map((key) => ({ key, label: key, value: values[key] })),
  );
}

export function readProductCsv(source: string, categories: ProductCategory[]) {
  const parsed = Papa.parse<string[]>(source, { delimiter: ",", skipEmptyLines: "greedy" });
  const errors = parsed.errors.map(({ row, message }) =>
    row === undefined ? message : `CSV record ${row + 1}: ${message}`,
  );
  const rows: ProductInput[] = [];
  const [header, ...records] = parsed.data;
  const columns = header?.map((column) => column.trim().toLowerCase()) ?? [];
  if (
    columns.length !== productCsvColumns.length ||
    !productCsvColumns.every((column) => columns.includes(column))
  ) {
    errors.push(`The header must contain these columns: ${productCsvColumns.join(", ")}.`);
    return { rows, errors };
  }
  if (!records.length || records.length > maxProductImportRows) {
    errors.push(`Include between 1 and ${maxProductImportRows.toLocaleString()} product records.`);
    return { rows, errors };
  }

  const seen = new Set<string>();
  records.forEach((record, index) => {
    const location = `CSV record ${index + 2}`;
    if (record.length !== columns.length) {
      errors.push(`${location}: Expected four columns. Leave unused quantities blank.`);
      return;
    }
    const field = (column: (typeof productCsvColumns)[number]) =>
      record[columns.indexOf(column)]?.trim() ?? "";
    const categoryName = field("category").toLowerCase();
    const matches = categories.filter(({ name }) => name.toLowerCase() === categoryName);
    const [category] = matches;
    if (!category || matches.length > 1) {
      errors.push(
        `${location}: Enter a category name that matches exactly one configured category.`,
      );
      return;
    }
    const status = stockStatusSchema.safeParse(field("status").toLowerCase().replace(/\s+/g, "_"));
    if (!status.success) {
      errors.push(`${location}: Use Available, Low stock, On hand, or Unavailable.`);
      return;
    }
    const quantity = field("quantity");
    if (status.data === "on_hand" ? !/^\d+$/.test(quantity) : quantity !== "") {
      errors.push(
        `${location}: Enter a whole-number quantity for On hand and leave it blank for other statuses.`,
      );
      return;
    }
    const product = productInputSchema.safeParse({
      name: field("name"),
      categoryId: category.id,
      status: status.data,
      ...(status.data === "on_hand" ? { quantity: Number(quantity) } : {}),
    });
    if (product.success) {
      const key = productNameKey(product.data.name);
      if (seen.has(key)) {
        errors.push(`${location}: ${product.data.name} appears more than once in the CSV.`);
        return;
      }
      seen.add(key);
      rows.push(product.data);
    } else {
      errors.push(
        `${location}: Use a product name of 1–120 characters and a quantity from 0 to 100,000.`,
      );
    }
  });
  return { rows, errors };
}
