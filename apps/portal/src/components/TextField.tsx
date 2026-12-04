import { h } from "preact";
import type { HTMLInputTypeAttribute, LooseInputHTMLAttributes } from "preact";
import { RequiredIndicator } from "@thecaringplace/open-pantry-ui";

export function TextField({
  label,
  onValueChange,
  class: className,
  ...props
}: {
  label: string;
  onValueChange?: (value: string) => void;
  class?: string;
  disabled?: boolean;
  max?: number | string | undefined;
  min?: number | string | undefined;
  required?: boolean;
  step?: number | string | undefined;
  type?: HTMLInputTypeAttribute;
  value?: number | string;
}) {
  const isRequired = Boolean(props.required);
  const inputProps: LooseInputHTMLAttributes = {
    ...props,
    class: className ?? "min-h-11 w-full rounded-lg border border-slate-300 px-3",
    ...(onValueChange ? { onInput: (event) => onValueChange(event.currentTarget.value) } : {}),
  };

  return (
    <label class="block space-y-1.5">
      <span class="text-sm font-semibold text-slate-700">
        {label}
        {isRequired && <RequiredIndicator />}
      </span>
      {h("input", inputProps)}
    </label>
  );
}
