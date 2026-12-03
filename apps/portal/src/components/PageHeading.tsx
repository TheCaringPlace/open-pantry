import type { ComponentChildren } from "preact";

export function PageHeading({ title, action }: { title: string; action?: ComponentChildren }) {
  return (
    <header>
      <div class="flex flex-wrap items-end justify-between gap-4">
        <h1 class="text-3xl font-bold tracking-tight text-slate-900">{title}</h1>
        {action ? action : null}
      </div>
    </header>
  );
}
