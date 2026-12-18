import type { CustomFields, FormsResponse } from "@thecaringplace/open-pantry-contracts";
import type { HTMLInputTypeAttribute, LooseInputHTMLAttributes } from "preact";
import { h } from "preact";
import { RequiredIndicator } from "./primitives.js";

export type FormField = FormsResponse["forms"]["visit"]["fields"][number];

type StoredFieldValue = Exclude<CustomFields[string], undefined>;
type FieldValue = StoredFieldValue | undefined;
type RenderedFieldValue = string | number | boolean | string[] | null;

export function ConfiguredCustomFields({
  fields,
  values,
  onChange,
}: {
  fields: FormField[];
  values: CustomFields;
  onChange: (values: CustomFields) => void;
}) {
  const customFields = fields.filter((field) => field.isCustom && field.isVisible);
  if (customFields.length === 0) {
    return null;
  }

  return (
    <>
      {customFields.map((field) => {
        const value: StoredFieldValue = values[field.key] ?? null;
        const update = (nextValue: StoredFieldValue) =>
          onChange({ ...values, [field.key]: nextValue });
        return <FieldRenderer field={field} key={field.key} onChange={update} value={value} />;
      })}
    </>
  );
}

export function ConfiguredFieldRenderer({
  field,
  value,
  onChange,
  disabled = false,
  alwaysVisible = false,
}: {
  field: FormField | undefined;
  value: FieldValue;
  onChange: (value: RenderedFieldValue) => void;
  disabled?: boolean;
  alwaysVisible?: boolean;
}) {
  if (!field || (!alwaysVisible && !field.isVisible)) {
    return null;
  }
  return <FieldRenderer disabled={disabled} field={field} onChange={onChange} value={value} />;
}

function FieldRenderer({
  field,
  value,
  onChange,
  disabled = false,
}: {
  field: FormField;
  value: FieldValue;
  onChange: (value: RenderedFieldValue) => void;
  disabled?: boolean;
}) {
  if (field.fieldType === "boolean") {
    return (
      <div class="space-y-1.5">
        <span class="block text-sm font-semibold text-slate-700">
          {field.label}
          {field.isRequired && <RequiredIndicator />}
        </span>
        <label
          class={`flex min-h-11 items-center gap-3 rounded-lg border border-slate-300 px-3 py-2 ${
            disabled ? "cursor-not-allowed bg-slate-50" : "cursor-pointer bg-white"
          }`}
        >
          <input
            aria-label={field.label}
            checked={value === true}
            class="h-5 w-5 shrink-0 accent-brand-primary focus:ring-2 focus:ring-brand-primary/30"
            disabled={disabled}
            onChange={(event) => onChange(event.currentTarget.checked)}
            required={field.isRequired}
            type="checkbox"
          />
          <span class="text-sm text-slate-700">{value === true ? "Yes" : "No"}</span>
        </label>
      </div>
    );
  }

  if (field.fieldType === "select") {
    if (Array.isArray(value)) {
      return (
        <label class="block space-y-2 font-medium">
          <span>
            {field.label}
            {field.isRequired && <RequiredIndicator />}
          </span>
          <select
            class="min-h-24 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            disabled={disabled}
            multiple
            onChange={(event) =>
              onChange(
                Array.from(event.currentTarget.selectedOptions, ({ value: option }) => option),
              )
            }
            required={field.isRequired}
          >
            {field.options.map((option) => (
              <option
                key={option.value}
                selected={value.includes(option.value)}
                value={option.value}
              >
                {option.label}
              </option>
            ))}
          </select>
        </label>
      );
    }
    return (
      <label class="block space-y-2 font-medium">
        <span>
          {field.label}
          {field.isRequired && <RequiredIndicator />}
        </span>
        <select
          class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
          disabled={disabled}
          onChange={(event) => onChange(event.currentTarget.value || null)}
          required={field.isRequired}
          value={typeof value === "string" ? value : ""}
        >
          <option disabled={field.isRequired} value="">
            Choose {field.label.toLowerCase()}
          </option>
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.fieldType === "long_text") {
    return (
      <label class="block space-y-2 font-medium">
        <span>
          {field.label}
          {field.isRequired && <RequiredIndicator />}
        </span>
        <textarea
          class="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2"
          disabled={disabled}
          onInput={(event) => {
            const nextValue = event.currentTarget.value;
            onChange(field.isNullable && !nextValue ? null : nextValue);
          }}
          required={field.isRequired}
          value={typeof value === "string" ? value : ""}
        />
      </label>
    );
  }

  if (
    field.fieldType === "text" ||
    field.fieldType === "number" ||
    field.fieldType === "date" ||
    field.fieldType === "datetime"
  ) {
    const type: HTMLInputTypeAttribute = field.inputType ?? getInputType(field.fieldType);
    const inputProps: LooseInputHTMLAttributes = {
      class: "min-h-11 w-full rounded-lg border border-slate-300 px-3",
      disabled,
      max: field.max,
      min: field.min,
      required: field.isRequired,
      step: field.step,
      type,
      value: typeof value === "number" || typeof value === "string" ? value : "",
      onInput: (event) => {
        const rawValue = event.currentTarget.value;
        onChange(parseInputValue(type, rawValue, field.isNullable));
      },
    };
    return (
      <label class="block space-y-1.5">
        <span class="text-sm font-semibold text-slate-700">
          {field.label}
          {field.isRequired && <RequiredIndicator />}
        </span>
        {h("input", inputProps)}
      </label>
    );
  }

  return null;
}

function getInputType(fieldType: FormField["fieldType"]): HTMLInputTypeAttribute {
  if (fieldType === "number") {
    return "number";
  }
  if (fieldType === "date") {
    return "date";
  }
  if (fieldType === "datetime") {
    return "datetime-local";
  }
  return "text";
}

function parseInputValue(
  type: HTMLInputTypeAttribute,
  rawValue: string,
  isNullable: boolean,
): RenderedFieldValue {
  if (type === "number") {
    if (rawValue) {
      return Number(rawValue);
    }
    return isNullable ? null : 0;
  }
  if (isNullable && !rawValue) {
    return null;
  }
  return rawValue;
}
