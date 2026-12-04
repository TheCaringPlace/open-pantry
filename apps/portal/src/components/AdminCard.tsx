import type { ComponentChildren, HTMLAttributes } from "preact";

export type AdminCardProps = Omit<HTMLAttributes<HTMLElement>, "children" | "class"> & {
  children: ComponentChildren;
  class?: string;
  padding?: "compact" | "responsive";
};

export function AdminCard({
  children,
  class: className = "",
  padding = "responsive",
  ...sectionProps
}: AdminCardProps) {
  const paddingClass = padding === "compact" ? "p-5" : "p-5 sm:p-7";

  return (
    <section
      {...sectionProps}
      class={`rounded-xl border border-slate-200 bg-white ${paddingClass} shadow-sm ${className}`}
    >
      {children}
    </section>
  );
}
