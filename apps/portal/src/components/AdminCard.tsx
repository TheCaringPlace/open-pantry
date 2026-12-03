import type { ComponentChildren } from "preact";

export function AdminCard({
  children,
  class: className = "",
}: {
  children: ComponentChildren;
  class?: string;
}) {
  return (
    <section
      class={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7 ${className}`}
    >
      {children}
    </section>
  );
}
