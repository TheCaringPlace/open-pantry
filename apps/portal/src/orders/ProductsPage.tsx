import { useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { Check, Pencil, Trash2, X } from "lucide-preact";
import {
  productInputSchema,
  productNameKey,
  stockStatusSchema,
  type ManagedProduct,
  type ProductCategory,
  type ProductInput,
} from "@thecaringplace/open-pantry-contracts";
import { ActionLink, Button, Notice, ErrorNotice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { SearchField } from "../components/SearchField.js";
import {
  createProduct,
  getOrderLocations,
  getProductCategories,
  getProducts,
  removeProduct,
  updateProduct,
} from "./api.js";
import { OrderLocationField, orderInputClass, stockStatusLabels } from "./order-fields.js";
import { ProductCsvImport } from "./ProductCsvImport.js";
import { downloadProductCsv } from "./product-csv.js";

const productColumns = ["Product", "Category", "Stock status", "Quantity", "Actions"];
const cellClass = "border border-slate-300 px-2 py-1";
const editorCellClass = "border border-slate-300 p-1";
const productInputClass = `${orderInputClass} rounded-md px-1.5 lg:h-8 lg:min-h-8`;
const productIconClass = "lg:!h-8 lg:!w-8 lg:!min-h-8 lg:!min-w-8 lg:!p-1";

function productEditButtonId(product?: ManagedProduct | null) {
  return product ? `edit-product-${product.id}` : "add-product";
}

function restoreFocus(id: string, fallbackId?: string) {
  requestAnimationFrame(() => {
    const target = document.getElementById(id) ?? document.getElementById(fallbackId ?? "");
    target?.focus();
  });
}

export default function ProductsPage() {
  const [facilityId, setFacilityId] = useState("");
  const locations = useQuery({ queryKey: ["order-locations"], queryFn: getOrderLocations });
  const selected = locations.data?.find(({ id }) => id === facilityId);
  return (
    <>
      <PageHeading
        title="Products"
        action={<ActionLink href="/inventory/products/categories">Product categories</ActionLink>}
      />
      {locations.isPending && <output>Loading facilities…</output>}
      {locations.error && <ErrorNotice error={locations.error} />}
      {locations.data?.length === 0 && <Notice>No active facilities.</Notice>}
      {!!locations.data?.length && (
        <div class="mb-4 max-w-sm">
          <OrderLocationField
            label="Facility"
            placeholder="Select a facility"
            locations={locations.data}
            value={selected?.id ?? ""}
            onChange={setFacilityId}
          />
        </div>
      )}
      {selected && <FacilityProducts key={selected.id} facilityId={selected.id} />}
    </>
  );
}

function FacilityProducts({ facilityId }: { facilityId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["products", facilityId];
  const products = useQuery({ queryKey, queryFn: () => getProducts(facilityId) });
  const configuration = useQuery({
    queryKey: ["product-categories"],
    queryFn: getProductCategories,
  });
  const categories = configuration.data?.configuration.categories ?? [];
  const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const filterControls = useRef<HTMLFieldSetElement>(null);
  const searchTerm = productNameKey(search);
  const filtersActive = Boolean(searchTerm || categoryFilter || statusFilter);
  const visibleProducts = (products.data ?? []).filter(
    ({ name, categoryId, status }) =>
      productNameKey(name).includes(searchTerm) &&
      (!categoryFilter || categoryId === categoryFilter) &&
      (!statusFilter || status === statusFilter),
  );
  const [editing, setEditing] = useState<ManagedProduct | null>();
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string>();
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: ["order-setup", facilityId] }),
    ]);
  };
  const save = useMutation({
    mutationFn: ({
      product,
      existing,
    }: {
      product: ProductInput;
      existing: ManagedProduct | null;
    }) =>
      existing
        ? updateProduct(facilityId, existing.id, existing.revision, product)
        : createProduct(facilityId, product),
    onSuccess: async (_saved, { existing }) => {
      await refresh();
      setEditing(undefined);
      restoreFocus(productEditButtonId(existing), "clear-product-filters");
    },
  });
  const remove = useMutation({
    mutationFn: (product: ManagedProduct) =>
      removeProduct(facilityId, product.id, product.revision),
    onSuccess: refresh,
  });
  const busy = save.isPending || remove.isPending;
  const canEdit = !busy && !importing && editing === undefined;
  const canAdd = canEdit && !products.error && !!products.data && !!categories.length;

  function edit(product: ManagedProduct | null) {
    save.reset();
    remove.reset();
    setImportMessage(undefined);
    setEditing(product);
  }

  const editor = editing !== undefined && (
    <ProductEditor
      key={editing?.id ?? "new"}
      existing={editing}
      categories={categories}
      saving={save.isPending}
      error={save.error}
      onSave={(product) => save.mutate({ product, existing: editing })}
      onCancel={() => {
        setEditing(undefined);
        save.reset();
        restoreFocus(productEditButtonId(editing));
      }}
    />
  );

  return (
    <section class="space-y-4" aria-label="Manage products">
      <div class="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={!configuration.data || visibleProducts.length === 0}
          onClick={() => downloadProductCsv(visibleProducts, categoryNames)}
        >
          {filtersActive ? "Export filtered CSV" : "Export CSV"}
        </Button>
        <Button
          id="import-products"
          type="button"
          variant="secondary"
          disabled={!canAdd}
          onClick={() => {
            setImportMessage(undefined);
            save.reset();
            remove.reset();
            setImporting(true);
          }}
        >
          Import CSV
        </Button>
        <Button
          id={productEditButtonId()}
          type="button"
          disabled={!canAdd}
          onClick={() => edit(null)}
        >
          Add product
        </Button>
      </div>
      {configuration.data && !categories.length && (
        <Notice>Create a product category before adding products.</Notice>
      )}
      {importing && (
        <ProductCsvImport
          facilityId={facilityId}
          categories={categories}
          onCancel={() => {
            setImporting(false);
            restoreFocus("import-products");
          }}
          onImported={async ({ created, updated }) => {
            await refresh();
            setImporting(false);
            restoreFocus("import-products");
            setImportMessage(`CSV import complete: ${created} added, ${updated} updated.`);
          }}
        />
      )}
      {importMessage && <Notice>{importMessage}</Notice>}
      {save.isSuccess && editing === undefined && <Notice>Product saved.</Notice>}
      {remove.isSuccess && <Notice>Product removed.</Notice>}
      {(products.error || configuration.error || remove.error) && (
        <ErrorNotice
          error={
            products.error ?? configuration.error ?? remove.error ?? "Unable to load products."
          }
        />
      )}
      {(products.isPending || configuration.isPending) && <output>Loading products…</output>}
      {products.data?.length === 0 && editing === undefined && <Notice>No products yet.</Notice>}
      {!!products.data?.length && (
        <fieldset
          ref={filterControls}
          class="flex min-w-0 flex-wrap items-center gap-2"
          aria-label="Product filters"
          disabled={editing !== undefined}
        >
          <SearchField
            label="products by name"
            search={search}
            onSearchChange={setSearch}
            className="w-full sm:min-w-48 sm:flex-1"
          />
          <select
            aria-label="Filter by category"
            class={`${orderInputClass} sm:w-auto sm:max-w-56`}
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.currentTarget.value)}
          >
            <option value="">All categories</option>
            {categories.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by stock status"
            class={`${orderInputClass} sm:w-auto`}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.currentTarget.value)}
          >
            <option value="">All stock statuses</option>
            {stockStatusSchema.options.map((status) => (
              <option key={status} value={status}>
                {stockStatusLabels[status]}
              </option>
            ))}
          </select>
          {filtersActive && (
            <Button
              id="clear-product-filters"
              type="button"
              variant="secondary"
              onClick={() => {
                setSearch("");
                setCategoryFilter("");
                setStatusFilter("");
                filterControls.current
                  ?.querySelector<HTMLInputElement>('input[type="search"]')
                  ?.focus();
              }}
            >
              Clear filters
            </Button>
          )}
        </fieldset>
      )}
      {filtersActive && !!products.data?.length && (
        <output class="block text-sm">
          {visibleProducts.length
            ? `Showing ${visibleProducts.length} of ${products.data.length} products.`
            : "No products match your filters."}
        </output>
      )}
      {(visibleProducts.length > 0 || editing === null) && (
        <AdminCard class="overflow-hidden p-0">
          <section class="overflow-x-auto" aria-label="Product table">
            <table class="w-full min-w-[36rem] border-collapse text-left text-sm">
              <caption class="sr-only">Products</caption>
              <thead class="bg-slate-100">
                <tr>
                  {productColumns.map((column) => (
                    <th scope="col" class={cellClass} key={column}>
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {editing === null && editor}
                {visibleProducts.map((product) =>
                  editing?.id === product.id ? (
                    editor
                  ) : (
                    <tr key={product.id}>
                      <th scope="row" class={`${cellClass} w-1/3 break-words font-semibold`}>
                        {product.name}
                      </th>
                      <td class={cellClass}>{categoryNames.get(product.categoryId) ?? "—"}</td>
                      <td class={cellClass}>{stockStatusLabels[product.status]}</td>
                      <td class={`${cellClass} w-24 tabular-nums`}>
                        {product.status === "on_hand" ? product.quantity : "—"}
                      </td>
                      <td class={editorCellClass}>
                        <div class="flex gap-1">
                          <Button
                            id={productEditButtonId(product)}
                            type="button"
                            variant="quiet"
                            size="icon"
                            class={productIconClass}
                            disabled={!canEdit || !categories.length}
                            aria-label={`Edit ${product.name}`}
                            title={`Edit ${product.name}`}
                            onClick={() => edit(product)}
                          >
                            <Pencil aria-hidden="true" size={16} />
                          </Button>
                          <Button
                            type="button"
                            variant="danger-text"
                            size="icon"
                            class={productIconClass}
                            disabled={!canEdit}
                            aria-label={`Remove ${product.name}`}
                            title={`Remove ${product.name}`}
                            onClick={() => {
                              if (window.confirm(`Remove ${product.name}?`)) {
                                save.reset();
                                setImportMessage(undefined);
                                remove.mutate(product);
                              }
                            }}
                          >
                            <Trash2 aria-hidden="true" size={16} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </section>
        </AdminCard>
      )}
    </section>
  );
}

function ProductEditor({
  existing,
  categories,
  saving,
  error,
  onSave,
  onCancel,
}: {
  existing: ManagedProduct | null;
  categories: ProductCategory[];
  saving: boolean;
  error: Error | null;
  onSave: (product: ProductInput) => void;
  onCancel: () => void;
}) {
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => nameInput.current?.focus(), []);
  const [name, setName] = useState(existing?.name ?? "");
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? "");
  const [status, setStatus] = useState(existing?.status ?? "available");
  const [quantity, setQuantity] = useState(
    existing?.status === "on_hand" ? String(existing.quantity) : "",
  );
  const [validationError, setValidationError] = useState<string>();

  return (
    <>
      <tr class="bg-slate-50" aria-label={existing ? `Editing ${existing.name}` : "New product"}>
        <th scope="row" class={`${editorCellClass} w-1/3`}>
          <input
            ref={nameInput}
            class={productInputClass}
            form="product-row-editor"
            aria-label="Product name"
            disabled={saving}
            required
            maxLength={120}
            value={name}
            onInput={(event) => setName(event.currentTarget.value)}
          />
        </th>
        <td class={editorCellClass}>
          <select
            class={productInputClass}
            form="product-row-editor"
            aria-label="Product category"
            disabled={saving}
            required
            value={categoryId}
            onChange={(event) => setCategoryId(event.currentTarget.value)}
          >
            <option value="">Select a category</option>
            {categoryId && !categories.some(({ id }) => id === categoryId) && (
              <option value={categoryId} disabled>
                Category unavailable
              </option>
            )}
            {categories.map(({ id, name: label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </td>
        <td class={editorCellClass}>
          <select
            class={productInputClass}
            form="product-row-editor"
            aria-label="Stock status"
            disabled={saving}
            value={status}
            onChange={(event) => setStatus(stockStatusSchema.parse(event.currentTarget.value))}
          >
            {stockStatusSchema.options.map((option) => (
              <option key={option} value={option}>
                {stockStatusLabels[option]}
              </option>
            ))}
          </select>
        </td>
        <td class={`${editorCellClass} w-24`}>
          {status === "on_hand" ? (
            <input
              class={`${productInputClass} tabular-nums`}
              form="product-row-editor"
              aria-label="Quantity on hand"
              disabled={saving}
              type="number"
              min="0"
              max="100000"
              step="1"
              required
              value={quantity}
              onInput={(event) => setQuantity(event.currentTarget.value)}
            />
          ) : (
            "—"
          )}
        </td>
        <td class={editorCellClass}>
          <form
            id="product-row-editor"
            class="flex gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              if (saving) {
                return;
              }
              const parsed = productInputSchema.safeParse({
                name,
                categoryId,
                status,
                ...(status === "on_hand" ? { quantity: Number(quantity) } : {}),
              });
              if (!parsed.success || !categories.some(({ id }) => id === categoryId)) {
                setValidationError(
                  "Enter a product name, current category, and valid stock details.",
                );
                return;
              }
              setValidationError(undefined);
              onSave(parsed.data);
            }}
          >
            <Button
              type="submit"
              size="icon"
              class={productIconClass}
              disabled={saving}
              aria-label={saving ? "Saving product…" : "Save product"}
              title="Save product"
            >
              <Check aria-hidden="true" size={16} />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              class={productIconClass}
              disabled={saving}
              aria-label="Cancel editing"
              title="Cancel editing"
              onClick={onCancel}
            >
              <X aria-hidden="true" size={16} />
            </Button>
          </form>
        </td>
      </tr>
      {(validationError || error) && (
        <tr>
          <td class={cellClass} colSpan={productColumns.length}>
            <ErrorNotice error={validationError ?? error ?? "Unable to save product."} />
          </td>
        </tr>
      )}
    </>
  );
}
