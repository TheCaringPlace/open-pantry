import type { ComponentChildren } from "preact";

const defaultWrapperClass = "overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm";
const defaultTableClass = "w-full min-w-full border-collapse text-left text-sm";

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
