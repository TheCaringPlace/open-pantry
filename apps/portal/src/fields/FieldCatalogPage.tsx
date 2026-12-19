import { useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { getQueryError } from "@thecaringplace/open-pantry-query";
import {
  customFieldDefinitionSchema,
  customFieldKeySchema,
  customFieldTypeSchema,
  fieldEntitySchema,
  fieldOptionSchema,
  resolveForms,
  supportsCustomFields,
  type CustomFieldDefinition,
  type FieldOption,
  type FieldType,
  type FormsResponse,
} from "@thecaringplace/open-pantry-contracts";
import { Notice, Button, RequiredIndicator, ErrorNotice } from "@thecaringplace/open-pantry-ui";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-preact";
import { PageHeading } from "../components/PageHeading.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { getFormsConfiguration, saveFormsConfiguration, type FormsConfiguration } from "./api.js";
import type { FieldEntity } from "./api.js";

const entityLabels: Record<FieldEntity, string> = {
  person: "Person",
  household_member: "Household member",
  visit: "Visit",
  service: "Service",
  service_administration: "Service administration",
  user: "User",
  time_entry: "Time entry",
  facility: "Facility",
  donation: "Donation",
};

type ResolvedField = FormsResponse["forms"][FieldEntity]["fields"][number];
type FieldOverride = FormsConfiguration["forms"][number]["overrides"][number];

export default function FieldCatalogPage() {
  useRecentItem({ type: "page", link: "/settings/fields" });
  const [entityType, setEntityType] = useState<FieldEntity>("person");
  const [configuration, setConfiguration] = useState<FormsConfiguration | null>(null);
  const [savedConfiguration, setSavedConfiguration] = useState<FormsConfiguration | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const configurationQuery = useQuery({
    queryKey: ["forms-configuration"],
    queryFn: getFormsConfiguration,
  });
  const saveMutation = useMutation({
    mutationFn: saveFormsConfiguration,
    onSuccess: (saved) => {
      queryClient.setQueryData(["forms-configuration"], saved);
      setConfiguration(saved);
      setSavedConfiguration(saved);
      setSuccess("Field changes saved.");
    },
  });
  const loading = configurationQuery.isPending;
  const configurationQueryError = getQueryError(
    configurationQuery.error,
    configurationQuery.isError,
    "Unable to load field definitions.",
  );

  useEffect(() => {
    if (configuration === null && configurationQuery.data) {
      setConfiguration(configurationQuery.data);
      setSavedConfiguration(configurationQuery.data);
    }
  }, [configuration, configurationQuery.data]);

  const currentConfig =
    configuration?.forms.find((form) => form.entityType === entityType) ??
    (configuration ? { entityType, overrides: [], customFields: [] } : undefined);
  const currentResolved = configuration ? resolveForms(configuration).forms[entityType] : undefined;
  const customKeys = new Set(currentConfig?.customFields.map((field) => field.key) ?? []);
  const isDirty =
    configuration !== null &&
    savedConfiguration !== null &&
    JSON.stringify(configuration) !== JSON.stringify(savedConfiguration);

  function updateCurrentForm(
    update: (form: NonNullable<typeof currentConfig>) => typeof currentConfig,
  ) {
    setConfiguration((current) => {
      if (!current) {
        return current;
      }
      const existing = current.forms.find((form) => form.entityType === entityType);
      const form = existing ?? { entityType, overrides: [], customFields: [] };
      const updated = update(form) ?? form;
      return {
        forms: existing
          ? current.forms.map((item) => (item.entityType === entityType ? updated : item))
          : [...current.forms, updated],
      };
    });
    setSuccess(null);
    setError(null);
  }

  function updateBuiltIn(key: string, patch: Partial<FieldOverride>) {
    updateCurrentForm((form) => {
      const overrides = [...form.overrides];
      const index = overrides.findIndex((override) => override.key === key);
      const previous: FieldOverride = overrides[index] ?? { key };
      const next: FieldOverride = { ...previous, ...patch };
      if (index >= 0) {
        overrides[index] = next;
      } else {
        overrides.push(next);
      }
      return { ...form, overrides };
    });
  }

  function updateCustomField(
    key: string,
    update: (field: CustomFieldDefinition) => CustomFieldDefinition,
  ) {
    updateCurrentForm((form) => ({
      ...form,
      customFields: form.customFields.map((field) => (field.key === key ? update(field) : field)),
    }));
  }

  async function handleSave() {
    if (!configuration) {
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await saveMutation.mutateAsync(configuration);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save field changes.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class="space-y-6">
      <PageHeading title="Fields" />
      <label class="block max-w-sm space-y-2 font-medium">
        <span>Record type</span>
        <select
          class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
          onChange={(event) => {
            const parsed = fieldEntitySchema.safeParse(event.currentTarget.value);
            if (parsed.success) {
              setEntityType(parsed.data);
            }
          }}
          value={entityType}
        >
          {fieldEntitySchema.options.map((entity) => (
            <option key={entity} value={entity}>
              {entityLabels[entity]}
            </option>
          ))}
        </select>
      </label>

      {(error ?? configurationQueryError) && (
        <ErrorNotice error={error ?? configurationQueryError} />
      )}
      {success && <Notice>{success}</Notice>}

      {loading && <p class="text-slate-500">Loading fields…</p>}
      {!loading && currentConfig && currentResolved && (
        <section class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-lg font-semibold text-slate-900">
                {entityLabels[entityType]} fields
              </h2>
              <p class="text-sm text-slate-600">
                Protected fields are required by the system. Built-in fields can be renamed or
                hidden, and configurable options can be adjusted where supported.
              </p>
            </div>
            <Button
              variant="primary"
              disabled={!isDirty || saving}
              onClick={() => void handleSave()}
              type="button"
            >
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>

          {currentResolved.fields.length === 0 ? (
            <p class="rounded-xl border border-slate-200 bg-white p-5 text-slate-600">
              No fields are defined for this record type.
            </p>
          ) : (
            <div class="space-y-3">
              {currentResolved.fields.map((field) => {
                const optionsManagedExternally = entityType === "user" && field.key === "role";
                return (
                  <FieldEditor
                    field={field}
                    isCustom={customKeys.has(field.key)}
                    key={field.key}
                    optionsManagedExternally={optionsManagedExternally}
                    onChange={(updated) => {
                      if (customKeys.has(field.key)) {
                        updateCustomField(field.key, (customField) => ({
                          ...customField,
                          label: updated.label,
                          options: updated.options,
                        }));
                      } else {
                        updateBuiltIn(field.key, {
                          label: updated.label,
                          isVisible: updated.isVisible,
                          ...(!optionsManagedExternally ? { options: updated.options } : {}),
                        });
                      }
                    }}
                  />
                );
              })}
            </div>
          )}

          {supportsCustomFields(entityType) ? (
            <AddCustomFieldForm
              existingKeys={new Set(currentResolved.fields.map((field) => field.key))}
              onAdd={(field) => {
                updateCurrentForm((form) => ({
                  ...form,
                  customFields: [...form.customFields, field],
                }));
              }}
            />
          ) : (
            <p class="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              Custom fields are not supported for this record type.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

export function FieldEditor({
  field,
  isCustom,
  optionsManagedExternally,
  onChange,
  customFieldActions,
}: {
  field: ResolvedField;
  isCustom: boolean;
  optionsManagedExternally: boolean;
  onChange: (field: ResolvedField) => void;
  customFieldActions?: {
    onChangeType: (type: CustomFieldDefinition["fieldType"]) => void;
    onRemove: () => void;
    focusLabel: boolean;
  };
}) {
  const labelInput = useRef<HTMLInputElement>(null);
  const focusLabel = customFieldActions?.focusLabel;
  const fieldLabel = field.label.trim() || "New custom field";

  useEffect(() => {
    if (focusLabel) {
      labelInput.current?.focus();
    }
  }, [focusLabel]);

  return (
    <article
      aria-label={fieldLabel}
      class="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
    >
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p class="text-xs font-medium uppercase tracking-wide text-slate-500">
            {isCustom ? "Custom field" : `Built-in · ${field.fieldType.replaceAll("_", " ")}`}
          </p>
          {!customFieldActions && <p class="mt-1 font-mono text-xs text-slate-500">{field.key}</p>}
        </div>
        {field.isProtected && (
          <span class="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            Protected · cannot be changed
          </span>
        )}
        {customFieldActions && (
          <Button
            type="button"
            variant="danger-text"
            size="icon"
            aria-label={`Remove field ${fieldLabel}`}
            title={`Remove field ${fieldLabel}`}
            onClick={customFieldActions.onRemove}
          >
            <Trash2 aria-hidden="true" size={18} />
          </Button>
        )}
        {!field.isProtected && isCustom && !customFieldActions && (
          <span class="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
            Custom
          </span>
        )}
        {!field.isProtected && !isCustom && (
          <label class="inline-flex min-h-11 items-center gap-2 text-sm font-medium">
            <input
              checked={field.isVisible}
              onChange={(event) => onChange({ ...field, isVisible: event.currentTarget.checked })}
              type="checkbox"
            />
            Show on forms
          </label>
        )}
      </div>

      {field.isProtected ? (
        <div>
          <h3 class="font-semibold text-slate-900">{field.label}</h3>
          <p class="text-sm text-slate-600">
            {(() => {
              if (optionsManagedExternally) {
                return "Role values are managed in Roles & permissions.";
              }
              if (field.options.length > 0) {
                return `Options: ${field.options.map((option) => option.label).join(", ")}`;
              }
              return "This built-in field is locked.";
            })()}
          </p>
        </div>
      ) : (
        <>
          <div
            class={
              customFieldActions ? "grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]" : "max-w-xl"
            }
          >
            <label class="block space-y-1 text-sm font-medium">
              <span>
                Label
                <RequiredIndicator />
              </span>
              <input
                ref={labelInput}
                class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                onInput={(event) => onChange({ ...field, label: event.currentTarget.value })}
                required
                value={field.label}
              />
            </label>
            {customFieldActions && (
              <CustomFieldTypePicker
                value={field.fieldType}
                onChange={customFieldActions.onChangeType}
              />
            )}
          </div>
          {field.fieldType === "income_expense" && (
            <>
              <OptionEditor
                legend={`${field.label} categories`}
                options={field.options}
                onChange={(options) => onChange({ ...field, options })}
              />
              <p class="text-sm text-slate-600">
                Existing client records keep their saved category values. Renamed or removed
                categories remain visible on those records as previously recorded entries.
              </p>
            </>
          )}
          {field.fieldType !== "income_expense" && optionsManagedExternally && (
            <p class="text-sm text-slate-600">Role values are managed in Roles & permissions.</p>
          )}
          {field.fieldType !== "income_expense" &&
            !optionsManagedExternally &&
            (field.options.length > 0 || field.fieldType === "select") && (
              <OptionEditor
                legend="Options"
                options={field.options}
                onChange={(options) => onChange({ ...field, options })}
              />
            )}
          {!field.isVisible && (
            <p class="text-sm text-slate-600">
              This field is hidden from forms; existing data is retained.
            </p>
          )}
        </>
      )}
    </article>
  );
}

function OptionEditor({
  legend,
  options,
  onChange,
}: {
  legend: string;
  options: FieldOption[];
  onChange: (options: FieldOption[]) => void;
}) {
  function moveOption(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= options.length) {
      return;
    }
    const next = [...options];
    const [movedOption] = next.splice(index, 1);
    if (movedOption) {
      next.splice(target, 0, movedOption);
      onChange(next);
    }
  }

  return (
    <fieldset class="space-y-3">
      <legend class="text-sm font-semibold text-slate-800">{legend}</legend>
      {options.map((option, index) => (
        <div class="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" key={`option-${index}`}>
          <label class="space-y-1 text-sm">
            <span class="sr-only">Option label</span>
            <input
              aria-label={`Option ${index + 1} label`}
              class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
              onInput={(event) => {
                const next = [...options];
                next[index] = { ...option, label: event.currentTarget.value };
                onChange(next);
              }}
              placeholder="Label"
              value={option.label}
            />
          </label>
          <label class="space-y-1 text-sm">
            <span class="sr-only">Option value</span>
            <input
              aria-label={`Option ${index + 1} value`}
              class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
              onInput={(event) => {
                const next = [...options];
                next[index] = { ...option, value: event.currentTarget.value };
                onChange(next);
              }}
              placeholder="Stored value"
              value={option.value}
            />
          </label>
          <div class="flex items-center gap-1">
            <Button
              variant="secondary"
              size="icon"
              aria-label={`Move option ${index + 1} up`}
              disabled={index === 0}
              onClick={() => moveOption(index, -1)}
              type="button"
            >
              <ArrowUp aria-hidden="true" size={18} />
            </Button>
            <Button
              variant="secondary"
              size="icon"
              aria-label={`Move option ${index + 1} down`}
              disabled={index === options.length - 1}
              onClick={() => moveOption(index, 1)}
              type="button"
            >
              <ArrowDown aria-hidden="true" size={18} />
            </Button>
            <Button
              variant="danger-outline"
              size="icon"
              aria-label={`Remove option ${index + 1}`}
              onClick={() => onChange(options.filter((_, optionIndex) => optionIndex !== index))}
              type="button"
            >
              <Trash2 aria-hidden="true" size={18} />
            </Button>
          </div>
        </div>
      ))}
      <Button
        variant="secondary"
        size="icon"
        aria-label="Add option"
        onClick={() => onChange([...options, { label: "", value: "" }])}
        type="button"
      >
        <Plus aria-hidden="true" size={18} />
      </Button>
    </fieldset>
  );
}

function CustomFieldTypePicker({
  value,
  onChange,
}: {
  value: FieldType;
  onChange: (type: CustomFieldDefinition["fieldType"]) => void;
}) {
  return (
    <label class="space-y-1 text-sm font-medium">
      <span>Field type</span>
      <select
        class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
        value={value}
        onChange={(event) => {
          const parsed = customFieldTypeSchema.safeParse(event.currentTarget.value);
          if (parsed.success) {
            onChange(parsed.data);
          }
        }}
      >
        {customFieldTypeSchema.options.map((type) => (
          <option key={type} value={type}>
            {type.replaceAll("_", " ")}
          </option>
        ))}
      </select>
    </label>
  );
}

function AddCustomFieldForm({
  existingKeys,
  onAdd,
}: {
  existingKeys: Set<string>;
  onAdd: (field: CustomFieldDefinition) => void;
}) {
  const [key, setKey] = useState("");
  const [label, setLabel] = useState("");
  const [fieldType, setFieldType] = useState<FieldType>("text");
  const [options, setOptions] = useState<FieldOption[]>([]);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    setError(null);
    const parsedKey = customFieldKeySchema.safeParse(key.trim());
    if (!parsedKey.success) {
      setError("Use a key starting with a letter, followed by letters, numbers, or underscores.");
      return;
    }
    if (existingKeys.has(parsedKey.data)) {
      setError("A field with this key already exists for this record type.");
      return;
    }
    const parsedType = customFieldTypeSchema.safeParse(fieldType);
    const parsedOptions = fieldOptionSchema.array().safeParse(options);
    if (!parsedType.success || !parsedOptions.success) {
      setError("Enter a label and valid options before adding the field.");
      return;
    }
    if (fieldType === "select" && options.length === 0) {
      setError("Select fields need at least one option.");
      return;
    }
    const parsedField = customFieldDefinitionSchema.safeParse({
      key: parsedKey.data,
      label,
      fieldType: parsedType.data,
      options: parsedOptions.data,
    });
    if (!parsedField.success) {
      setError("Enter a label and valid options before adding the field.");
      return;
    }
    onAdd(parsedField.data);
    setKey("");
    setLabel("");
    setFieldType("text");
    setOptions([]);
  }

  return (
    <form
      class="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      onSubmit={handleSubmit}
    >
      <div>
        <h3 class="font-semibold text-slate-900">Add a custom field</h3>
        <p class="text-sm text-slate-600">
          Custom fields are stored separately from built-in fields and use a stable key for their
          values.
        </p>
      </div>
      {error && (
        <p class="text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
      <div class="grid gap-3 sm:grid-cols-3">
        <label class="space-y-1 text-sm font-medium">
          <span>
            Field key
            <RequiredIndicator />
          </span>
          <input
            class="min-h-11 w-full rounded-lg border border-slate-300 px-3 font-mono"
            onInput={(event) => setKey(event.currentTarget.value)}
            pattern="[a-zA-Z][a-zA-Z0-9_]{0,63}"
            placeholder="preferred_name"
            required
            value={key}
          />
        </label>
        <label class="space-y-1 text-sm font-medium">
          <span>
            Label
            <RequiredIndicator />
          </span>
          <input
            class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
            onInput={(event) => setLabel(event.currentTarget.value)}
            required
            value={label}
          />
        </label>
        <CustomFieldTypePicker
          value={fieldType}
          onChange={(type) => {
            setFieldType(type);
            if (type !== "select") {
              setOptions([]);
            }
          }}
        />
      </div>
      {fieldType === "select" && (
        <OptionEditor legend="Options" options={options} onChange={setOptions} />
      )}
      <Button variant="secondary" size="icon" aria-label="Add field" type="submit">
        <Plus aria-hidden="true" size={18} />
      </Button>
    </form>
  );
}
