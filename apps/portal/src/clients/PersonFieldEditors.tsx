import type { HouseholdMemberDetailsInput } from "@thecaringplace/open-pantry-contracts";
import { Plus, Trash2 } from "lucide-preact";
import { Button } from "@thecaringplace/open-pantry-ui";
import { Table, TableHead, TH } from "../components/Table.js";
import { ConfiguredFieldRenderer } from "../fields/ConfiguredFields.js";
import type { FormField } from "../fields/api.js";

export type EditableHouseholdMember = HouseholdMemberDetailsInput & {
  memberId?: string | null;
};

export function IncomeExpenseEditor({
  entries,
  field,
  onChange,
}: {
  entries: Array<{ label: string; amount: number }>;
  field: FormField;
  onChange: (entries: Array<{ label: string; amount: number }>) => void;
}) {
  const amounts = new Map(entries.map(({ label, amount }) => [label, amount]));
  const configuredValues = new Set(field.options.map(({ value }) => value));
  const options = [
    ...field.options.map((option) => ({ ...option, isPreviouslyRecorded: false })),
    ...Array.from(new Set(entries.map(({ label }) => label)))
      .filter((value) => !configuredValues.has(value))
      .map((value) => ({ label: value, value, isPreviouslyRecorded: true })),
  ];
  return (
    <fieldset class="space-y-2 rounded-lg border border-slate-200 p-3">
      <legend class="px-1 font-semibold">{field.label}</legend>
      <div class="grid gap-y-2">
        {options.map((option) => (
          <label
            class="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_7rem]"
            key={option.value}
          >
            <span class="text-sm font-medium">
              {option.isPreviouslyRecorded ? `Previously recorded: ${option.label}` : option.label}
            </span>
            <input
              aria-label={`${option.isPreviouslyRecorded ? "Previously recorded " : ""}${option.label} amount`}
              class="min-h-9 w-full rounded-md border border-slate-300 px-2 py-1"
              min={field.min}
              onInput={(event) => {
                const amount = Number(event.currentTarget.value || 0);
                const next = new Map(amounts);
                next.set(option.value, amount);
                onChange(Array.from(next, ([label, value]) => ({ label, amount: value })));
              }}
              step={field.step}
              type="number"
              value={amounts.get(option.value) ?? 0}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function HouseholdMembersEditor({
  fields,
  members,
  onChange,
}: {
  fields: FormField[];
  members: EditableHouseholdMember[];
  onChange: (members: EditableHouseholdMember[]) => void;
}) {
  const visibleFields = fields.flatMap((field) => {
    const key = householdMemberFieldKey(field.key);
    return field.isVisible && key ? [{ field, key }] : [];
  });

  function updateMember(
    index: number,
    key: keyof HouseholdMemberDetailsInput,
    value: string | number | boolean | null,
  ) {
    const member = members[index];
    if (!member) {
      return;
    }
    onChange(
      members.map((current, currentIndex) =>
        currentIndex === index ? { ...current, [key]: value } : current,
      ),
    );
  }

  return (
    <section aria-label="Household members" class="space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-base font-semibold text-slate-900">Household members</h2>
        <Button
          aria-label="Add household member"
          size="icon"
          type="button"
          variant="primary-outline"
          onClick={() =>
            onChange([
              ...members,
              {
                name: "",
                dateOfBirth: null,
                gender: null,
                nationalityRace: null,
                relation: null,
                active: true,
              },
            ])
          }
        >
          <Plus aria-hidden="true" size={18} />
        </Button>
      </div>
      {members.length === 0 ? (
        <p class="text-sm text-slate-600">No additional household members recorded.</p>
      ) : (
        <Table
          class="min-w-[44rem] table-fixed"
          wrapperClass="overflow-x-auto rounded-md border border-slate-200 bg-white"
        >
          <colgroup>
            {visibleFields.map(({ field, key }) => (
              <col class={householdMemberColumnWidth(key)} key={field.key} />
            ))}
            <col class="w-[6%]" />
          </colgroup>
          <TableHead>
            <tr>
              {visibleFields.map(({ field, key }) => (
                <TH
                  class={key === "active" ? "px-1 py-2 text-center" : "px-2 py-2"}
                  key={field.key}
                >
                  {field.label}
                </TH>
              ))}
              <TH aria-hidden="true" class="px-1 py-2">
                {null}
              </TH>
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {members.map((member, index) => (
              <tr class="align-top" key={index}>
                {visibleFields.map(({ field, key }) => {
                  const rawValue = member[key];
                  const value =
                    typeof rawValue === "string" ||
                    typeof rawValue === "number" ||
                    typeof rawValue === "boolean"
                      ? rawValue
                      : null;
                  if (field.fieldType === "boolean") {
                    return (
                      <td class="px-1 py-1.5 text-center align-middle" key={field.key}>
                        <input
                          aria-label={`${field.label} for member ${index + 1}`}
                          checked={value === true}
                          class="mx-auto block h-4 w-4 accent-brand-primary"
                          type="checkbox"
                          onChange={(event) =>
                            updateMember(index, key, event.currentTarget.checked)
                          }
                        />
                      </td>
                    );
                  }
                  return (
                    <td class="px-2 py-1.5" key={field.key}>
                      <div class="min-w-0 [&_label>span]:sr-only [&_label]:space-y-0 [&_input]:!min-h-9 [&_input]:!px-2 [&_input]:!py-1 [&_select]:!min-h-9 [&_select]:!px-2 [&_select]:!py-1">
                        <ConfiguredFieldRenderer
                          field={field}
                          value={value}
                          onChange={(next) => {
                            if (!Array.isArray(next)) {
                              updateMember(index, key, next);
                            }
                          }}
                        />
                      </div>
                    </td>
                  );
                })}
                <td class="px-1 py-1.5 text-center align-middle">
                  <Button
                    aria-label={`Remove household member ${index + 1}`}
                    size="icon"
                    type="button"
                    variant="danger-outline"
                    onClick={() =>
                      onChange(members.filter((_, memberIndex) => memberIndex !== index))
                    }
                  >
                    <Trash2 aria-hidden="true" size={16} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </section>
  );
}

function householdMemberFieldKey(value: string): keyof HouseholdMemberDetailsInput | null {
  switch (value) {
    case "name":
    case "dateOfBirth":
    case "gender":
    case "nationalityRace":
    case "relation":
    case "active":
      return value;
    default:
      return null;
  }
}

function householdMemberColumnWidth(key: keyof HouseholdMemberDetailsInput): string {
  switch (key) {
    case "name":
      return "w-[29%]";
    case "dateOfBirth":
      return "w-[13%]";
    case "gender":
      return "w-[13%]";
    case "nationalityRace":
      return "w-[15%]";
    case "relation":
      return "w-[17%]";
    case "active":
      return "w-[7%]";
    default:
      return "w-auto";
  }
}
