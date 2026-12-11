import { Search } from "lucide-preact";

export function SearchField({
  label,
  search,
  onSearchChange,
  className = "w-full sm:w-96",
  disabled = false,
}: {
  label: string;
  search: string;
  onSearchChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <div class={className}>
      <span class="relative block">
        <Search
          aria-hidden="true"
          class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          size={18}
        />
        <input
          aria-label={`Search ${label}`}
          class="w-full min-h-11 rounded-lg border border-slate-300 bg-white py-2 pl-10 pr-3 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={disabled}
          onInput={(event) => onSearchChange(event.currentTarget.value)}
          type="search"
          value={search}
        />
      </span>
    </div>
  );
}
