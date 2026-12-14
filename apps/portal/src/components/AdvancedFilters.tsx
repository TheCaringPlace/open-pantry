import type { ComponentChildren } from "preact";
import type { AdvancedFilter, PersonRole } from "@thecaringplace/open-pantry-contracts";
import { formatName } from "@thecaringplace/open-pantry-contracts";
import {
  AdvancedFilters as BaseAdvancedFilters,
  type AdvancedFilterField,
} from "@thecaringplace/open-pantry-ui";
import { EntityPicker } from "./EntityPicker.js";
import type { PageLoader } from "../shared/pagination.js";
import { getFacility, listFacilitiesPage } from "../facilities/api.js";
import { getPerson, listPeopleByRolePage } from "../people/api.js";
import {
  getServiceCategory,
  getServiceDefinition,
  listServiceCategoriesPage,
  listServiceDefinitionsPage,
} from "../services/api.js";
import { getUser, listUsersPage } from "../accounts/api.js";
import { getCampaign, listCampaignsPage } from "../campaigns/api.js";

interface ReferenceEntity {
  id: string;
  label: string;
}

interface ReferenceDefinition {
  loadPage: PageLoader<ReferenceEntity>;
  getById: (id: string) => Promise<ReferenceEntity>;
  getLabel: (item: ReferenceEntity) => string;
}

function referenceDefinition<T extends { id: string }>(
  loadPage: PageLoader<T>,
  getById: (id: string) => Promise<T>,
  getLabel: (item: T) => string,
): ReferenceDefinition {
  const toReference = (item: T): ReferenceEntity => ({ id: item.id, label: getLabel(item) });
  return {
    loadPage: async (query) => {
      const page = await loadPage(query);
      return { ...page, items: page.items.map(toReference) };
    },
    getById: async (id) => toReference(await getById(id)),
    getLabel: (item) => item.label,
  };
}

const personReferenceDefinition = (role: PersonRole) =>
  referenceDefinition(
    (query) => listPeopleByRolePage(query, role),
    getPerson,
    (person) => formatName(person),
  );

const volunteerReferenceDefinition = personReferenceDefinition("volunteer");
const volunteerReferenceFieldKeys = new Set(["performedByVolunteerId", "personId"]);

const referenceDefinitions: Record<string, ReferenceDefinition> = {
  facilities: referenceDefinition(
    listFacilitiesPage,
    getFacility,
    (facility) => facility.name || facility.id,
  ),
  people: personReferenceDefinition("client"),
  serviceCategories: referenceDefinition(
    listServiceCategoriesPage,
    getServiceCategory,
    (category) => category.name || category.id,
  ),
  serviceDefinitions: referenceDefinition(
    listServiceDefinitionsPage,
    getServiceDefinition,
    (service) => service.name || service.id,
  ),
  campaigns: referenceDefinition(
    listCampaignsPage,
    getCampaign,
    (campaign) => campaign.name || campaign.id,
  ),
  user: referenceDefinition(listUsersPage, getUser, (user) => user.name || user.email || user.id),
};
export function AdvancedFilters({
  searchControl,
  sortControl,
  roleControl,
  fields,
  filters,
  onApply,
  disabled,
}: {
  searchControl: ComponentChildren;
  sortControl?: ComponentChildren;
  roleControl?: ComponentChildren;
  fields: AdvancedFilterField[];
  filters: AdvancedFilter[];
  onApply: (filters: AdvancedFilter[]) => void;
  disabled?: boolean;
}) {
  return (
    <BaseAdvancedFilters
      searchControl={<div class="min-w-[min(100%,16rem)] flex-1">{searchControl}</div>}
      {...(roleControl !== undefined ? { roleControl } : {})}
      {...(sortControl !== undefined ? { trailingControl: sortControl } : {})}
      fields={fields}
      filters={filters}
      onApply={onApply}
      {...(disabled !== undefined ? { disabled } : {})}
      renderValue={(field, value, onChange, disabledValue) => {
        let reference: ReferenceDefinition | null = null;
        if (volunteerReferenceFieldKeys.has(field.key)) {
          reference = volunteerReferenceDefinition;
        } else if (field.referenceTarget) {
          reference = referenceDefinitions[field.referenceTarget] ?? null;
        }
        if (!reference || field.options?.length) {
          return undefined;
        }
        return (
          <ReferenceFilterPicker
            key={field.key}
            field={field}
            value={value}
            onChange={onChange}
            reference={reference}
            disabled={disabledValue}
          />
        );
      }}
    />
  );
}

function ReferenceFilterPicker({
  field,
  value,
  onChange,
  reference,
  disabled,
}: {
  field: AdvancedFilterField;
  value: string;
  onChange: (value: string) => void;
  reference: ReferenceDefinition;
  disabled: boolean;
}) {
  return (
    <EntityPicker<ReferenceEntity>
      emptyMessage={`No ${field.label.toLowerCase()} references found.`}
      queryKey={["references", field.referenceTarget]}
      getId={(item) => item.id}
      getLabel={reference.getLabel}
      label={field.label}
      loadById={reference.getById}
      loadPage={reference.loadPage}
      unavailableLabel="Reference unavailable"
      disabled={disabled}
      showLabel={false}
      onClear={() => {
        onChange("");
      }}
      onSelect={(item) => {
        onChange(item.id);
      }}
      selected={value ? { id: value, label: "Resolving reference…" } : null}
    />
  );
}
