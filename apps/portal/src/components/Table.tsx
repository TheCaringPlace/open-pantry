import type { ComponentChildren, HTMLAttributes, ThHTMLAttributes } from "preact";

const defaultWrapperClass = "overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm";
const defaultTableClass = "w-full min-w-full border-collapse text-left text-sm";
const defaultHeadClass = "bg-slate-50 text-xs uppercase tracking-wide text-slate-600";
const stickyHeadClass =
  "sticky top-0 bg-white text-left text-xs uppercase tracking-wide text-slate-600";
const defaultHeaderCellClass = "px-4 py-3 font-semibold";

export type TableHeadProps = Omit<HTMLAttributes<HTMLTableSectionElement>, "children" | "class"> & {
  children: ComponentChildren;
  class?: string;
  variant?: "default" | "sticky";
};

export function TableHead({
  children,
  class: className = "",
  variant = "default",
  ...props
}: TableHeadProps) {
  const headClass = variant === "sticky" ? stickyHeadClass : defaultHeadClass;

  return (
    <thead {...props} class={`${headClass} ${className}`.trim()}>
      {children}
    </thead>
  );
}

export type THProps = Omit<ThHTMLAttributes, "children" | "class"> & {
  children: ComponentChildren;
  class?: string;
};

export function TH({ children, class: className = "", ...props }: THProps) {
  return (
    <th {...props} class={`${defaultHeaderCellClass} ${className}`.trim()}>
      {children}
    </th>
  );
}

export function Table({
  children,
  class: tableClass = "",
  wrapperClass = defaultWrapperClass,
  loading = false,
}: {
  children: ComponentChildren;
  class?: string;
  wrapperClass?: string;
  loading?: boolean;
}) {
  return (
    <div aria-busy={loading} class={`relative ${wrapperClass}`}>
      <table class={`${defaultTableClass} ${tableClass}`.trim()} inert={loading}>
        {children}
      </table>
      {loading && (
        <output
          aria-live="polite"
          class="absolute inset-0 z-10 flex items-center justify-center"
          style={{
            backgroundColor: "color-mix(in srgb, var(--pantry-surface) 72%, transparent)",
          }}
        >
          <svg
            aria-hidden="true"
            class="size-7 animate-spin text-brand-primary"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              cx="12"
              cy="12"
              r="9"
              stroke="currentColor"
              stroke-dasharray="42 57"
              stroke-linecap="round"
              stroke-width="3"
            />
          </svg>
          <span class="sr-only">Updating table results…</span>
        </output>
      )}
    </div>
  );
}
