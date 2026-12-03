import type { JSX } from "preact";
import { RequiredIndicator } from "@thecaringplace/open-pantry-ui";

export function TextField({
  label,
  onValueChange,
  class: className,
  ...props
}: {
  label: string;
  onValueChange?: (value: string) => void;
} & Omit<JSX.IntrinsicElements["input"], "onInput">) {
  const isRequired = Boolean(props.required);
  return (
    <label class="block space-y-1.5">
      <span class="text-sm font-semibold text-slate-700">
        {label}
        {isRequired && <RequiredIndicator />}
      </span>
      <input
        {...props}
        class={className ?? "min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2"}
        onInput={onValueChange ? (event) => onValueChange(event.currentTarget.value) : undefined}
      />
    </label>
  );
}
