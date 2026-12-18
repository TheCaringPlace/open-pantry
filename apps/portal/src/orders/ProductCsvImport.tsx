import { useEffect, useRef, useState } from "preact/hooks";
import { useMutation } from "@tanstack/preact-query";
import { Upload } from "lucide-preact";
import {
  maxProductImportRows,
  productNameKey,
  type ProductCategory,
  type ProductImport,
  type ProductImportResult,
} from "@thecaringplace/open-pantry-contracts";
import { Button, Notice, ErrorNotice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { getProducts, importProducts } from "./api.js";
import { stockStatusLabels } from "./order-fields.js";
import { productCsvColumns, readProductCsv } from "./product-csv.js";

const template = `data:text/csv;charset=utf-8,${encodeURIComponent(`${productCsvColumns.join(",")}\r\n`)}`;

export function ProductCsvImport({
  facilityId,
  categories,
  onCancel,
  onImported,
}: {
  facilityId: string;
  categories: ProductCategory[];
  onCancel: () => void;
  onImported: (result: ProductImportResult) => Promise<void>;
}) {
  const [file, setFile] = useState<File>();
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => document.getElementById("choose-product-csv")?.focus(), []);
  const preview = useMutation({
    mutationFn: async (selected: File) => {
      if (selected.size > 1_000_000) {
        throw new Error("Choose a CSV file no larger than 1 MB.");
      }
      const { rows, errors } = readProductCsv(await selected.text(), categories);
      const existing = new Map(
        (errors.length ? [] : await getProducts(facilityId)).map((product) => [
          productNameKey(product.name),
          product,
        ]),
      );
      const entries: ProductImport["rows"] = rows.map((product) => {
        const match = existing.get(productNameKey(product.name));
        return { id: match?.id ?? crypto.randomUUID(), revision: match?.revision ?? null, product };
      });
      return { rows: entries, errors };
    },
  });
  const upload = useMutation({
    mutationFn: (rows: ProductImport["rows"]) => importProducts(facilityId, { rows }),
    onSuccess: onImported,
  });
  const busy = preview.isPending || upload.isPending;
  const result = preview.data;
  const updates = result?.rows.filter(({ revision }) => revision !== null).length ?? 0;
  const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));

  return (
    <AdminCard class="space-y-3" aria-labelledby="product-import-heading">
      <h2 id="product-import-heading" class="text-lg font-semibold">
        Import products
      </h2>
      <p class="text-sm text-slate-600">
        Import up to {maxProductImportRows.toLocaleString()} products. Matching names update
        existing products at this facility. Use existing category names and the statuses Available,
        Low stock, On hand, or Unavailable. Enter a quantity for On hand only.
      </p>
      <a class="text-sm underline" href={template} download="products-template.csv">
        Download CSV template
      </a>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          aria-label="Products CSV file"
          hidden
          disabled={busy}
          onChange={(event) => {
            const input = event.currentTarget;
            setFile(input.files?.[0]);
            input.value = "";
            preview.reset();
            upload.reset();
          }}
        />
        <Button
          id="choose-product-csv"
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          <Upload aria-hidden="true" size={16} />
          {file ? "Choose a different CSV" : "Choose CSV file"}
        </Button>
        <output class="min-w-0 break-all text-sm">{file?.name ?? "No file selected"}</output>
      </div>
      {(preview.error || upload.error) && (
        <ErrorNotice error={preview.error ?? upload.error ?? "Import failed."} />
      )}
      {result &&
        (result.errors.length ? (
          <Notice tone="warning" role="alert">
            <p>Fix these CSV errors before importing:</p>
            <ul class="list-disc pl-5">
              {result.errors.slice(0, 10).map((error, index) => (
                <li key={`${index}-${error}`}>{error}</li>
              ))}
            </ul>
            {result.errors.length > 10 && <p>{result.errors.length - 10} more errors.</p>}
          </Notice>
        ) : (
          <div class="space-y-1">
            <output>
              {result.rows.length - updates} to add, {updates} to update.
            </output>
            <ul class="list-disc pl-5 text-sm">
              {result.rows.slice(0, 5).map(({ id, revision, product }) => (
                <li key={id}>
                  {revision === null ? "Add" : "Update"}: {product.name} ·{" "}
                  {categoryNames.get(product.categoryId)} · {stockStatusLabels[product.status]}
                  {product.status === "on_hand" && ` (${product.quantity})`}
                </li>
              ))}
            </ul>
            {result.rows.length > 5 && <p class="text-sm">And {result.rows.length - 5} more.</p>}
          </div>
        ))}
      <div class="flex flex-wrap gap-2">
        {result && !result.errors.length && !upload.error ? (
          <Button type="button" disabled={busy} onClick={() => upload.mutate(result.rows)}>
            {upload.isPending ? "Importing…" : "Confirm import"}
          </Button>
        ) : (
          <Button
            type="button"
            disabled={busy || !file}
            onClick={() => {
              if (file) {
                upload.reset();
                preview.mutate(file);
              }
            }}
          >
            {preview.isPending ? "Reading…" : "Preview CSV"}
          </Button>
        )}
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </AdminCard>
  );
}
