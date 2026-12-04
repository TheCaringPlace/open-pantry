import { useEffect, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { ListFilter, Plus, X } from "lucide-preact";
import { Button } from "./primitives.js";
import type { AdvancedFilter } from "@thecaringplace/open-pantry-contracts";

export interface AdvancedFilterField {
  key: string;
  label: string;
  options?: { label: string; value: string }[];
  referenceTarget?: string;
}

export type AdvancedFilterValueRenderer = (
  field: AdvancedFilterField,
  value: string,
  onChange: (value: string) => void,
  disabled: boolean,
) => ComponentChildren | undefined;

export function AdvancedFilters({
  searchControl,
  roleControl,
  fields,
  filters,
  onApply,
  disabled = false,
  renderValue,
}: {
  searchControl: ComponentChildren;
  roleControl?: ComponentChildren;
  fields: AdvancedFilterField[];
  filters: AdvancedFilter[];
  onApply: (filters: AdvancedFilter[]) => void;
  disabled?: boolean;
  renderValue?: AdvancedFilterValueRenderer;
}) {
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<AdvancedFilter[]>(filters);

  useEffect(() => setDraft(filters), [filters]);

  const update = (index: number, patch: Partial<AdvancedFilter>) => {
    setDraft((current) =>
      current.map((filter, itemIndex) => (itemIndex === index ? { ...filter, ...patch } : filter)),
    );
  };

  const addFilter = () => {
    const firstField = fields[0];
    if (!firstField) {
      return;
    }
    setDraft((current) => [
      ...current,
      {
        field: firstField.key,
        operator: firstField.options?.length || firstField.referenceTarget ? "equals" : "contains",
        value: "",
      },
    ]);
    setExpanded(true);
  };

  const clear = () => {
    setDraft([]);
    onApply([]);
  };

  return (
    <section class="w-full">
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <div class="min-w-[min(100%,16rem)] flex-1">{searchControl}</div>
        {roleControl && <div class="shrink-0">{roleControl}</div>}
        <Button
          variant="secondary"
          aria-expanded={expanded}
          disabled={disabled}
          onClick={() => setExpanded((current) => !current)}
          type="button"
        >
          <ListFilter aria-hidden="true" size={16} />
          Filter{filters.length > 0 ? ` (${filters.length})` : ""}
        </Button>
        {expanded && (
          <div class="w-full space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 shadow-sm">
            <p class="text-sm text-slate-600">
              Add one or more field filters. All filters must match.
            </p>
            {draft.length > 0 && (
              <div class="space-y-3">
                {draft.map((filter, index) => {
                  const field = fields.find(({ key }) => key === filter.field) ?? fields[0];
                  return (
                    <div
                      class="grid gap-3 xl:grid-cols-[minmax(10rem,1fr)_9rem_minmax(10rem,1fr)_auto]"
                      key={index}
                    >
                      <label class="space-y-1 text-sm font-medium text-slate-700">
                        <span>Field</span>
                        <select
                          class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                          disabled={disabled}
                          onChange={(event) => {
                            const nextField = fields.find(
                              ({ key }) => key === event.currentTarget.value,
                            );
                            update(index, {
                              field: event.currentTarget.value,
                              operator:
                                nextField?.options?.length || nextField?.referenceTarget
                                  ? "equals"
                                  : "contains",
                              value: "",
                            });
                          }}
                          value={filter.field}
                        >
                          {fields.map((option) => (
                            <option key={option.key} value={option.key}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {field?.options?.length || field?.referenceTarget ? (
                        <div class="space-y-1 text-sm font-medium text-slate-700">
                          <span>Match</span>
                          <p class="flex min-h-11 items-center text-slate-600">Is exactly</p>
                        </div>
                      ) : (
                        <label class="space-y-1 text-sm font-medium text-slate-700">
                          <span>Match</span>
                          <select
                            class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                            disabled={disabled}
                            onChange={(event) =>
                              update(index, {
                                operator:
                                  event.currentTarget.value === "equals" ? "equals" : "contains",
                              })
                            }
                            value={filter.operator}
                          >
                            <option value="contains">Contains</option>
                            <option value="equals">Is exactly</option>
                          </select>
                        </label>
                      )}
                      <label class="space-y-1 text-sm font-medium text-slate-700">
                        <span>Value</span>
                        {(field &&
                          renderValue?.(
                            field,
                            filter.value,
                            (value) => update(index, { value }),
                            disabled,
                          )) ??
                          (field?.options?.length ? (
                            <select
                              class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                              disabled={disabled}
                              onChange={(event) =>
                                update(index, { value: event.currentTarget.value })
                              }
                              value={filter.value}
                            >
                              <option value="">Choose a value</option>
                              {field.options.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                              disabled={disabled}
                              onInput={(event) =>
                                update(index, { value: event.currentTarget.value })
                              }
                              type="search"
                              value={filter.value}
                            />
                          ))}
                      </label>
                      <Button
                        variant="secondary"
                        size="icon"
                        aria-label={`Remove ${field?.label ?? "field"} filter`}
                        class="mt-6"
                        disabled={disabled}
                        onClick={() =>
                          setDraft((current) =>
                            current.filter((_, itemIndex) => itemIndex !== index),
                          )
                        }
                        type="button"
                      >
                        <X aria-hidden="true" size={18} />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
            <div class="flex flex-wrap gap-3">
              <Button
                variant="secondary"
                disabled={fields.length === 0 || disabled}
                onClick={addFilter}
                type="button"
              >
                <Plus aria-hidden="true" size={16} /> Add filter
              </Button>
              <Button
                variant="primary"
                disabled={disabled || draft.some(({ value }) => !value.trim())}
                onClick={() =>
                  onApply(
                    draft.map((filter) =>
                      fields.find(({ key }) => key === filter.field)?.referenceTarget
                        ? { ...filter, operator: "equals" }
                        : filter,
                    ),
                  )
                }
                type="button"
              >
                Apply filters
              </Button>
              {filters.length > 0 && (
                <Button variant="text" disabled={disabled} onClick={clear} type="button">
                  Clear filters
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
