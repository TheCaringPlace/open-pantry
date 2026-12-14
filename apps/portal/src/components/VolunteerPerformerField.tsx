import type { Person } from "@thecaringplace/open-pantry-contracts";
import type { EntitySelection } from "./EntityPicker.js";
import { VolunteerPicker } from "./VolunteerPicker.js";

export function VolunteerPerformerField({
  label,
  canManageOperations,
  selected,
  unassignedLabel,
  onSelect,
}: {
  label: string;
  canManageOperations: boolean;
  selected: EntitySelection | null;
  unassignedLabel: string;
  onSelect: (volunteer: Person) => void;
}) {
  if (!canManageOperations) {
    return (
      <section aria-label="Volunteer performer" class="space-y-1.5">
        <span class="block text-sm font-semibold text-slate-700">{label}</span>
        <p class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {selected?.label ?? unassignedLabel}
        </p>
      </section>
    );
  }

  return <VolunteerPicker label={label} onSelect={onSelect} selected={selected} />;
}
