import { useCallback } from "preact/hooks";
import type { Facility } from "@thecaringplace/open-pantry-contracts";
import { getFacility, listFacilitiesPage } from "../facilities/api.js";
import { EntityPicker, type EntitySelection } from "./EntityPicker.js";

export function FacilityPickerField({
  label,
  required = false,
  selected,
  onSelect,
  onClear,
}: {
  label: string;
  required?: boolean;
  selected: EntitySelection | null;
  onSelect: (facility: Facility) => void;
  onClear?: () => void;
}) {
  const loadPage = useCallback(
    (query: Parameters<typeof listFacilitiesPage>[0]) => listFacilitiesPage(query),
    [],
  );

  return (
    <EntityPicker<Facility>
      emptyMessage="No facilities found."
      queryKey={["facilities"]}
      getId={(facility) => facility.id}
      getLabel={(facility) => facility.name || facility.id}
      label={label}
      loadById={getFacility}
      loadPage={loadPage}
      {...(onClear ? { onClear } : {})}
      onSelect={onSelect}
      required={required}
      selected={selected}
    />
  );
}
