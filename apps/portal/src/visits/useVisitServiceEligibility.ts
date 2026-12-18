import { getQueryError } from "@thecaringplace/open-pantry-query";
import type {
  ServiceDefinition,
  VisitEligibilityResponse,
} from "@thecaringplace/open-pantry-contracts";
import { useQuery } from "@tanstack/preact-query";
import { listServiceDefinitions } from "../services/api.js";
import { getVisitEligibility } from "./api.js";

export type IneligibleCategory = VisitEligibilityResponse["ineligibleCategories"][number];

export type VisitServiceEligibilityItem = {
  service: ServiceDefinition;
  ineligibleCategory: IneligibleCategory | undefined;
};

export function useVisitServiceEligibility(clientId: string, occurredAt: string) {
  const servicesQuery = useQuery({
    queryKey: ["service-definitions", "active"],
    queryFn: async () => (await listServiceDefinitions()).filter((service) => service.active),
  });
  const services = servicesQuery.data ?? [];
  const serviceIds = services.map(({ id }) => id);
  const eligibilityQuery = useQuery({
    queryKey: ["visit-eligibility", clientId, occurredAt, serviceIds],
    queryFn: () =>
      serviceIds.length
        ? getVisitEligibility({ clientId, occurredAt, serviceIds })
        : Promise.resolve({ ineligibleCategories: [] }),
    enabled: servicesQuery.isSuccess,
  });
  const categoriesById = new Map(
    (eligibilityQuery.data?.ineligibleCategories ?? []).map((category) => [
      category.categoryId,
      category,
    ]),
  );
  const items = services.map((service) => ({
    service,
    ineligibleCategory: categoriesById.get(service.categoryId),
  }));
  const errorQuery = servicesQuery.isError ? servicesQuery : eligibilityQuery;

  return {
    services,
    items,
    isLoading: servicesQuery.isPending || (servicesQuery.isSuccess && eligibilityQuery.isPending),
    error: getQueryError(
      errorQuery.error,
      errorQuery.isError,
      "Unable to check service eligibility.",
    ),
  };
}

export function frequencyLimitReason(category: IneligibleCategory): string {
  const allowedUses = `${category.times} ${category.times === 1 ? "use" : "uses"}`;
  const period = `${category.per} ${category.periodUnit}${category.per === 1 ? "" : "s"}`;
  return `Frequency limit reached (${allowedUses} per ${period}; ${category.previousUses} already used).`;
}
