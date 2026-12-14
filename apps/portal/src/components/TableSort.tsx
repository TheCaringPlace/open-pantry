import type { AdvancedFilterField } from "@thecaringplace/open-pantry-ui";
import { ArrowDownWideNarrow, ArrowUpNarrowWide } from "lucide-preact";
import type { TableSort } from "./usePagedData.js";

export function TableSortControl({
  fields,
  sorting,
  onChange,
  disabled = false,
}: {
  fields: AdvancedFilterField[];
  sorting: TableSort;
  onChange: (sorting: TableSort) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset
      class={`flex shrink-0 items-center overflow-hidden rounded-md border border-slate-300 bg-white ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
      disabled={disabled}
    >
      <legend class="sr-only">Sort controls</legend>
      <label class="sr-only" htmlFor="table-sort-field">
        Sort field
      </label>
      <select
        class="min-h-9 max-w-48 border-r border-slate-300 bg-transparent px-2 text-sm"
        id="table-sort-field"
        onChange={(event) => {
          const field = fields.find(({ key }) => key === event.currentTarget.value);
          if (field) {
            onChange({
              ...sorting,
              sortBy: field.key,
              sortType: field.valueType === "number" ? "number" : "text",
            });
          }
        }}
        value={sorting.sortBy}
      >
        {fields.map((field) => (
          <option key={field.key} value={field.key}>
            {field.label}
          </option>
        ))}
      </select>
      <button
        aria-label="Sort ascending"
        aria-pressed={sorting.sortDirection === "asc"}
        class={`flex min-h-9 items-center justify-center px-2 ${sorting.sortDirection === "asc" ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-50"}`}
        onClick={() => onChange({ ...sorting, sortDirection: "asc" })}
        title="Ascending"
        type="button"
      >
        <ArrowUpNarrowWide aria-hidden="true" size={16} />
      </button>
      <button
        aria-label="Sort descending"
        aria-pressed={sorting.sortDirection === "desc"}
        class={`flex min-h-9 items-center justify-center border-l border-slate-300 px-2 ${sorting.sortDirection === "desc" ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-50"}`}
        onClick={() => onChange({ ...sorting, sortDirection: "desc" })}
        title="Descending"
        type="button"
      >
        <ArrowDownWideNarrow aria-hidden="true" size={16} />
      </button>
    </fieldset>
  );
}
