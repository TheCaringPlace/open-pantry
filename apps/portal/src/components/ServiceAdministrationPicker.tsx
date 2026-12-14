import { useCallback } from "preact/hooks";
import type { ServiceDefinition, Visit } from "@thecaringplace/open-pantry-contracts";
import { EntityPicker } from "./EntityPicker.js";
import { getServiceDefinition, listServiceDefinitionsPage } from "../services/api.js";

export function ServiceAdministrationPicker({
  label,
  pendingService,
  administrations,
  servicesById,
  onSelect,
}: {
  label: string;
  pendingService: ServiceDefinition | undefined;
  administrations: Visit["administrations"];
  servicesById: ReadonlyMap<string, ServiceDefinition>;
  onSelect: (service: ServiceDefinition) => void;
}) {
  const loadPage = useCallback(
    (query: Parameters<typeof listServiceDefinitionsPage>[0]) => listServiceDefinitionsPage(query),
    [],
  );

  return (
    <EntityPicker<ServiceDefinition>
      emptyMessage="No services found."
      queryKey={["service-definitions"]}
      getId={(service) => service.id}
      getLabel={serviceLabel}
      label={label}
      loadById={getServiceDefinition}
      loadPage={loadPage}
      onSelect={onSelect}
      selected={
        pendingService ? { id: pendingService.id, label: serviceLabel(pendingService) } : null
      }
      selectedItems={administrations.map((administration) => ({
        id: administration.serviceId,
        label: servicesById.get(administration.serviceId)?.name ?? administration.serviceName,
      }))}
    />
  );
}

function serviceLabel(service: ServiceDefinition) {
  return `${service.name}${service.active ? "" : " · inactive"}`;
}
