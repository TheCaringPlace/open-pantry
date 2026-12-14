import type { Person } from "@thecaringplace/open-pantry-contracts";
import type { QueryKey } from "@tanstack/preact-query";
import { formatName } from "@thecaringplace/open-pantry-contracts";
import { EntityPicker, type EntitySelection } from "./EntityPicker.js";
import type { PageLoader } from "../shared/pagination.js";

export function VolunteerPerformerField({
  label,
  canManageOperations,
  selected,
  unassignedLabel,
  loadById,
  loadPage,
  queryKey,
  onSelect,
}: {
  label: string;
  canManageOperations: boolean;
  selected: EntitySelection | null;
  unassignedLabel: string;
  loadById: (id: string) => Promise<Person>;
  loadPage: PageLoader<Person>;
  queryKey: QueryKey;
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

  return (
    <EntityPicker<Person>
      emptyMessage="No volunteers found."
      getDescription={(volunteer) => volunteer.email ?? ""}
      getId={(volunteer) => volunteer.id}
      getLabel={formatName}
      label={label}
      queryKey={queryKey}
      loadById={loadById}
      loadPage={loadPage}
      onSelect={onSelect}
      selected={selected}
    />
  );
}
