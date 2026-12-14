import { formatName, type Person } from "@thecaringplace/open-pantry-contracts";
import { getPerson, listPeopleByRolePage } from "../people/api.js";
import type { PageLoader } from "../shared/pagination.js";
import { EntityPicker, type EntitySelection } from "./EntityPicker.js";

const loadVolunteerPage: PageLoader<Person> = (query) => listPeopleByRolePage(query, "volunteer");

export function volunteerSelection(volunteer: Person): EntitySelection {
  return {
    id: volunteer.id,
    label: formatName(volunteer),
    ...(volunteer.email ? { description: volunteer.email } : {}),
  };
}

export function VolunteerPicker({
  label,
  selected,
  onSelect,
  onClear,
  disabled = false,
  required = false,
}: {
  label: string;
  selected: EntitySelection | null;
  onSelect: (volunteer: Person) => void;
  onClear?: () => void;
  disabled?: boolean;
  required?: boolean;
}) {
  return (
    <EntityPicker<Person>
      disabled={disabled}
      emptyMessage="No volunteers found."
      getDescription={(volunteer) => volunteer.email ?? ""}
      getId={(volunteer) => volunteer.id}
      getLabel={formatName}
      label={label}
      loadById={getPerson}
      loadPage={loadVolunteerPage}
      queryKey={["people", "volunteers"]}
      required={required}
      selected={selected}
      onSelect={onSelect}
      {...(onClear ? { onClear } : {})}
    />
  );
}
