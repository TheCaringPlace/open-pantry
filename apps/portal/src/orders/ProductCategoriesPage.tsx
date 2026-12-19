import { useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { ChevronDown, Plus, Trash2 } from "lucide-preact";
import {
  productCategoriesConfigurationSchema,
  type ProductCategoriesConfiguration,
  type ProductCategoriesVersion,
} from "@thecaringplace/open-pantry-contracts";
import { ActionLink, Button, Notice, ErrorNotice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { getProductCategories, saveProductCategories } from "./api.js";
import { OrderField, orderInputClass } from "./order-fields.js";

const tableInputClass = "h-8 w-full min-w-0 rounded-md border border-slate-300 px-1.5 text-sm";
const tableIconClass = "!h-8 !w-8 !min-h-8 !min-w-8 !p-1";

export default function ProductCategoriesPage() {
  const queryClient = useQueryClient();
  const queryKey = ["product-categories"];
  const settings = useQuery({ queryKey, queryFn: getProductCategories });
  const [draft, setDraft] = useState<ProductCategoriesVersion>();
  const [validationError, setValidationError] = useState<string>();
  const [expandedCategory, setExpandedCategory] = useState<string>();
  const save = useMutation({
    mutationFn: saveProductCategories,
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey, saved);
      void queryClient.invalidateQueries({ queryKey: ["order-setup"] });
      void queryClient.invalidateQueries({ queryKey: ["order-forms"] });
      setDraft(undefined);
    },
  });
  const current = draft ?? settings.data;
  const configuration = current?.configuration;
  const emptyLimits =
    configuration && Object.fromEntries(configuration.familySizeOptions.map(({ id }) => [id, 0]));

  function update(changes: Partial<ProductCategoriesConfiguration>) {
    if (current) {
      setDraft({ ...current, configuration: { ...current.configuration, ...changes } });
      setValidationError(undefined);
      save.reset();
    }
  }

  const options =
    configuration?.familySizeOptions.map((option, index) => ({
      ...option,
      label: option.label.trim() || `Option ${index + 1}`,
    })) ?? [];
  const rows =
    configuration?.categories.map((category, index) => {
      const position = index + 1;
      function updateCategory(changes: Partial<typeof category>) {
        update({
          categories:
            configuration?.categories.map((entry) =>
              entry.id === category.id ? { ...entry, ...changes } : entry,
            ) ?? [],
        });
      }

      const nameInput = (inputClass = orderInputClass) => (
        <input
          aria-label={`Product category ${position} name`}
          class={inputClass}
          maxLength={120}
          value={category.name}
          onInput={(event) => updateCategory({ name: event.currentTarget.value })}
        />
      );
      const limitInput = (
        { id, label }: (typeof options)[number],
        inputClass = orderInputClass,
      ) => {
        const value = category.limits?.[id] ?? 0;
        return (
          <input
            class={`${inputClass} tabular-nums`}
            type="number"
            min="0"
            max="100"
            aria-label={`Product category ${position} limit for family size ${label}`}
            value={Number.isNaN(value) ? "" : value}
            onInput={(event) =>
              updateCategory({
                limits: { ...category.limits, [id]: event.currentTarget.valueAsNumber },
              })
            }
          />
        );
      };
      const noLimit = () => (
        <input
          type="checkbox"
          aria-label={`No limit for any family size, product category ${position}`}
          checked={category.limits === null}
          onChange={(event) =>
            updateCategory({ limits: event.currentTarget.checked ? null : (emptyLimits ?? {}) })
          }
        />
      );
      const remove = (compact = false) => (
        <Button
          type="button"
          variant="danger-text"
          size={compact ? "compact-icon" : "icon"}
          class={compact ? tableIconClass : ""}
          aria-label={`Remove category ${position}`}
          title={`Remove category ${position}`}
          onClick={() => {
            update({
              categories: configuration.categories.filter(({ id }) => id !== category.id),
            });
          }}
        >
          <Trash2 aria-hidden="true" size={compact ? 16 : 18} />
        </Button>
      );
      const fieldToggle = (field: "allowWriteIns" | "allowNotes", label: string) => (
        <input
          type="checkbox"
          aria-label={`${label} for product category ${position}`}
          checked={category[field] ?? false}
          onChange={(event) => {
            updateCategory({ [field]: event.currentTarget.checked });
          }}
        />
      );
      return { category, position, nameInput, limitInput, noLimit, remove, fieldToggle };
    }) ?? [];

  return (
    <>
      <PageHeading
        title="Product categories"
        action={<ActionLink href="/inventory/products">Manage products</ActionLink>}
      />
      <p class="max-w-3xl text-slate-600">
        Set how many products an order can include from each category for each family size.
      </p>
      {settings.isPending && <output>Loading product categories…</output>}
      {settings.error && <ErrorNotice error={settings.error} />}
      {configuration && (
        <form
          class="max-w-6xl"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!draft || save.isPending) {
              return;
            }
            const parsed = productCategoriesConfigurationSchema.safeParse(configuration);
            if (!parsed.success) {
              setValidationError(
                parsed.error.issues[0]?.message ?? "Check the product categories.",
              );
              return;
            }
            save.mutate({ revision: draft.revision, configuration: parsed.data });
          }}
        >
          <fieldset disabled={save.isPending} class="min-w-0 space-y-5">
            <AdminCard class="space-y-3" aria-labelledby="family-size-options-heading">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <h2 class="text-xl font-semibold" id="family-size-options-heading">
                    Family size options
                  </h2>
                  <p class="text-sm text-slate-600">
                    Enter the labels that appear in the order form, such as 1–2 or 7+.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  aria-label="Add family size option"
                  title="Add family size option"
                  disabled={configuration.familySizeOptions.length >= 20}
                  onClick={() => {
                    const id = crypto.randomUUID();
                    update({
                      familySizeOptions: [...configuration.familySizeOptions, { id, label: "" }],
                      categories: configuration.categories.map((category) => ({
                        ...category,
                        limits: category.limits && { ...category.limits, [id]: 0 },
                      })),
                    });
                  }}
                >
                  <Plus aria-hidden="true" size={18} />
                </Button>
              </div>
              <ul class="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {configuration.familySizeOptions.map((option, index) => (
                  <li key={option.id} class="flex items-end gap-2">
                    <div class="min-w-0 flex-1">
                      <OrderField label={`Option ${index + 1}`}>
                        <input
                          class={orderInputClass}
                          maxLength={40}
                          value={option.label}
                          onInput={(event) => {
                            const label = event.currentTarget.value;
                            update({
                              familySizeOptions: configuration.familySizeOptions.map((entry) =>
                                entry.id === option.id ? { ...entry, label } : entry,
                              ),
                            });
                          }}
                        />
                      </OrderField>
                    </div>
                    <Button
                      type="button"
                      variant="quiet"
                      size="icon"
                      disabled={configuration.familySizeOptions.length === 1}
                      aria-label={`Remove family size option ${index + 1}`}
                      title={`Remove family size option ${index + 1}`}
                      onClick={() =>
                        update({
                          familySizeOptions: configuration.familySizeOptions.filter(
                            ({ id }) => id !== option.id,
                          ),
                          categories: configuration.categories.map((category) => {
                            if (category.limits === null) {
                              return category;
                            }
                            const limits = { ...category.limits };
                            delete limits[option.id];
                            return { ...category, limits };
                          }),
                        })
                      }
                    >
                      <Trash2 aria-hidden="true" size={18} />
                    </Button>
                  </li>
                ))}
              </ul>
            </AdminCard>
            <section aria-labelledby="category-limits-heading" class="space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 id="category-limits-heading" class="text-xl font-semibold">
                  Category allowances
                </h2>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  aria-label="Add product category"
                  title="Add product category"
                  disabled={configuration.categories.length >= 40}
                  onClick={() => {
                    const id = crypto.randomUUID();
                    setExpandedCategory(id);
                    update({
                      categories: [
                        ...configuration.categories,
                        {
                          id,
                          name: "",
                          limits: emptyLimits ?? {},
                        },
                      ],
                    });
                  }}
                >
                  <Plus aria-hidden="true" size={18} />
                </Button>
              </div>
              {!configuration.categories.length && (
                <Notice>Add a category before creating products.</Notice>
              )}
              {rows.length > 0 && (
                <AdminCard class="overflow-hidden p-0">
                  <section
                    class="hidden overflow-x-auto lg:block"
                    aria-label="Category allowance table"
                  >
                    <table class="w-full min-w-max border-collapse text-left text-sm">
                      <thead class="bg-slate-100">
                        <tr>
                          <th scope="col" class="min-w-44 border border-slate-300 p-1.5">
                            Category
                          </th>
                          <th
                            scope="col"
                            class="w-20 whitespace-nowrap border border-slate-300 p-1.5 text-center"
                          >
                            No limit
                          </th>
                          {options.map(({ id, label }) => (
                            <th
                              scope="col"
                              key={id}
                              class="min-w-24 max-w-36 break-words border border-slate-300 p-1.5 text-center"
                            >
                              {label}
                            </th>
                          ))}
                          <th scope="col" class="whitespace-nowrap border border-slate-300 p-1.5">
                            Write-ins
                          </th>
                          <th scope="col" class="whitespace-nowrap border border-slate-300 p-1.5">
                            Notes
                          </th>
                          <th scope="col" class="border border-slate-300 p-1.5">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(
                          ({ category, nameInput, limitInput, noLimit, remove, fieldToggle }) => (
                            <tr key={category.id}>
                              <th scope="row" class="border border-slate-300 p-1 font-normal">
                                {nameInput(tableInputClass)}
                              </th>
                              <td class="border border-slate-300 p-1 text-center align-middle">
                                {noLimit()}
                              </td>
                              {options.map((option) => (
                                <td key={option.id} class="border border-slate-300 p-1">
                                  {category.limits !== null && limitInput(option, tableInputClass)}
                                </td>
                              ))}
                              <td class="border border-slate-300 p-1 text-center">
                                {fieldToggle("allowWriteIns", "Write-ins")}
                              </td>
                              <td class="border border-slate-300 p-1 text-center">
                                {fieldToggle("allowNotes", "Notes")}
                              </td>
                              <td class="border border-slate-300 p-1">{remove(true)}</td>
                            </tr>
                          ),
                        )}
                      </tbody>
                    </table>
                  </section>
                  <ul class="divide-y divide-slate-200 lg:hidden" aria-label="Category allowances">
                    {rows.map(
                      ({
                        category,
                        position,
                        nameInput,
                        limitInput,
                        noLimit,
                        remove,
                        fieldToggle,
                      }) => {
                        const expanded = category.id === expandedCategory;
                        const panelId = `category-editor-${category.id}`;
                        return (
                          <li key={category.id}>
                            <button
                              type="button"
                              class="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left"
                              aria-expanded={expanded}
                              aria-controls={panelId}
                              onClick={() =>
                                setExpandedCategory(expanded ? undefined : category.id)
                              }
                            >
                              <span class="min-w-0 flex-1 break-words font-semibold">
                                {category.name.trim() || `New category ${position}`}
                              </span>
                              {category.limits === null && (
                                <span class="text-sm text-slate-600">No limit</span>
                              )}
                              <ChevronDown
                                aria-hidden="true"
                                size={16}
                                class={expanded ? "rotate-180" : ""}
                              />
                            </button>
                            <div id={panelId} hidden={!expanded} class="space-y-3 px-3 pb-3">
                              <OrderField label="Category name">{nameInput()}</OrderField>
                              <label class="inline-flex items-center gap-2 text-sm">
                                {noLimit()}
                                No limit for any family size
                              </label>
                              {category.limits !== null && (
                                <div class="grid grid-cols-2 gap-3">
                                  {options.map((option) => (
                                    <OrderField key={option.id} label={option.label}>
                                      {limitInput(option)}
                                    </OrderField>
                                  ))}
                                </div>
                              )}
                              <div class="flex flex-wrap gap-4">
                                <label class="inline-flex items-center gap-2 text-sm">
                                  {fieldToggle("allowWriteIns", "Write-ins")}Write-ins
                                </label>
                                <label class="inline-flex items-center gap-2 text-sm">
                                  {fieldToggle("allowNotes", "Notes")}Notes
                                </label>
                              </div>
                              {remove()}
                            </div>
                          </li>
                        );
                      },
                    )}
                  </ul>
                </AdminCard>
              )}
            </section>
            {(validationError || save.error) && (
              <ErrorNotice
                error={validationError ?? save.error ?? "Unable to save product categories."}
              />
            )}
            {save.isSuccess && <Notice>Product categories saved.</Notice>}
            <div class="flex flex-wrap gap-3">
              <Button type="submit" disabled={!draft}>
                {save.isPending ? "Saving…" : "Save product categories"}
              </Button>
              {draft && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    const result = await settings.refetch();
                    if (result.isSuccess) {
                      setDraft(undefined);
                      setValidationError(undefined);
                      save.reset();
                    }
                  }}
                >
                  Discard changes and reload
                </Button>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </>
  );
}
