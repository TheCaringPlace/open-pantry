import { useEffect, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { ListFilter, Plus, X } from "lucide-preact";
import { Button } from "./primitives.js";
import {
  advancedFilterOperatorSchema,
  type AdvancedFilter,
  type AdvancedFilterValueType,
} from "@thecaringplace/open-pantry-contracts";

const comparisonOperators = [
  "notEquals",
  "greaterThan",
  "greaterThanOrEqual",
  "lessThan",
  "lessThanOrEqual",
] as const;

function isComparisonOperator(operator: AdvancedFilter["operator"]): boolean {
  return comparisonOperators.some((candidate) => candidate === operator);
}

function toIsoDateTime(value: string): string {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function toLocalDateTime(value: string): string {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export interface AdvancedFilterField {
  key: string;
  label: string;
  valueType?: AdvancedFilterValueType;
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
        operator:
          firstField.options?.length || firstField.referenceTarget || firstField.valueType
            ? "equals"
            : "contains",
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
                                  : nextField?.valueType
                                    ? "equals"
                                    : "contains",
                              value: "",
                              valueType: undefined,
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
                            onChange={(event) => {
                              const operator = advancedFilterOperatorSchema.parse(
                                event.currentTarget.value,
                              );
                              update(index, {
                                operator,
                                valueType: isComparisonOperator(operator)
                                  ? field?.valueType
                                  : undefined,
                              });
                            }}
                            value={filter.operator}
                          >
                            {!field?.valueType && <option value="contains">Contains</option>}
                            <option value="equals">Is exactly</option>
                            {field?.valueType && (
                              <>
                                <option value="notEquals">Is not</option>
                                <option value="greaterThan">Greater than</option>
                                <option value="greaterThanOrEqual">Greater than or equal to</option>
                                <option value="lessThan">Less than</option>
                                <option value="lessThanOrEqual">Less than or equal to</option>
                              </>
                            )}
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
                          ) : field?.valueType === "number" ? (
                            <input
                              class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                              disabled={disabled}
                              onInput={(event) =>
                                update(index, { value: event.currentTarget.value })
                              }
                              step="any"
                              type="number"
                              value={filter.value}
                            />
                          ) : field?.valueType === "date" ? (
                            <input
                              class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                              disabled={disabled}
                              onInput={(event) =>
                                update(index, { value: event.currentTarget.value })
                              }
                              type="date"
                              value={filter.value}
                            />
                          ) : field?.valueType === "datetime" ? (
                            <input
                              class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                              disabled={disabled}
                              onInput={(event) =>
                                update(index, { value: toIsoDateTime(event.currentTarget.value) })
                              }
                              type="datetime-local"
                              value={toLocalDateTime(filter.value)}
                            />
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
                    draft.map((filter) => {
                      const field = fields.find(({ key }) => key === filter.field);
                      if (field?.referenceTarget) {
                        return { field: filter.field, operator: "equals", value: filter.value };
                      }
                      return isComparisonOperator(filter.operator)
                        ? {
                            field: filter.field,
                            operator: filter.operator,
                            value: filter.value,
                            valueType: field?.valueType,
                          }
                        : { field: filter.field, operator: filter.operator, value: filter.value };
                    }),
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
