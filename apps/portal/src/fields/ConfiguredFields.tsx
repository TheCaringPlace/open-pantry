import type { CustomFields } from "@thecaringplace/open-pantry-contracts";
import { RequiredIndicator } from "@thecaringplace/open-pantry-ui";
import type { FormField } from "./api.js";
import { TextField } from "../components/TextField.js";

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
    let type: "text" | "email" | "tel" | "number" | "date" | "datetime-local";
    if (field.inputType) {
      type = field.inputType;
    } else if (field.fieldType === "number") {
      type = "number";
    } else if (field.fieldType === "date") {
      type = "date";
    } else if (field.fieldType === "datetime") {
      type = "datetime-local";
    } else {
      type = "text";
    }
    return (
      <TextField
        label={field.label}
        disabled={disabled}
        min={field.min}
        max={field.max}
        step={field.step}
        onValueChange={(rawValue) => {
          if (type === "number") {
            if (rawValue) {
              onChange(Number(rawValue));
            } else if (field.isNullable) {
              onChange(null);
            } else {
              onChange(0);
            }
          } else if (field.isNullable && !rawValue) {
            onChange(null);
          } else {
            onChange(rawValue);
          }
        }}
        required={field.isRequired}
        type={type}
        value={typeof value === "number" || typeof value === "string" ? value : ""}
      />
    );
  }

  return null;
}
