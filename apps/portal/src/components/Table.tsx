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
}: {
  children: ComponentChildren;
  class?: string;
  wrapperClass?: string;
}) {
  return (
    <div class={wrapperClass}>
      <table class={`${defaultTableClass} ${tableClass}`.trim()}>{children}</table>
    </div>
  );
}
