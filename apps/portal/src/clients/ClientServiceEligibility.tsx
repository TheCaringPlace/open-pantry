import { useEffect, useState } from "preact/hooks";
import { Check, X } from "lucide-preact";
import type {
  ServiceDefinition,
  VisitEligibilityResponse,
} from "@thecaringplace/open-pantry-contracts";
import { AdminCard } from "../components/AdminCard.js";
import { listServiceDefinitions } from "../services/api.js";
import { getVisitEligibility } from "../visits/api.js";

type IneligibleCategory = VisitEligibilityResponse["ineligibleCategories"][number];

export function ClientServiceEligibility({ clientId }: { clientId: string }) {
  const [services, setServices] = useState<ServiceDefinition[]>([]);
  const [ineligibleCategories, setIneligibleCategories] = useState<IneligibleCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const request = { active: true };
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const activeServices = (await listServiceDefinitions()).filter((service) => service.active);
        const eligibility = activeServices.length
          ? await getVisitEligibility({
              clientId,
              occurredAt: new Date().toISOString(),
              serviceIds: activeServices.map(({ id }) => id),
            })
          : { ineligibleCategories: [] };

        if (request.active) {
          setServices(activeServices);
          setIneligibleCategories(eligibility.ineligibleCategories);
        }
      } catch (reason) {
        if (request.active) {
          setError(
            reason instanceof Error ? reason.message : "Unable to check service eligibility.",
          );
        }
      } finally {
        if (request.active) {
          setLoading(false);
        }
      }
    })();

    return () => {
      request.active = false;
    };
  }, [clientId]);

  const ineligibleByCategory = new Map(
    ineligibleCategories.map((category) => [category.categoryId, category]),
  );

  return (
    <AdminCard class="min-w-0 w-full max-w-none">
      <section aria-labelledby="client-service-eligibility-heading" aria-live="polite">
        <h2 class="text-lg font-semibold text-slate-900" id="client-service-eligibility-heading">
          Service eligibility
        </h2>
        <p class="mt-1 text-sm text-slate-600">
          Based on this client’s recorded frequency limits. Other service requirements, such as
          documentation, may also apply.
        </p>

        {loading && (
          <output class="mt-4 block text-sm text-slate-600">Checking service eligibility…</output>
        )}
        {!loading && error && (
          <p
            class="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            role="alert"
          >
            Unable to check service eligibility. {error}
          </p>
        )}
        {!loading && !error && services.length === 0 && (
          <p class="mt-4 text-sm text-slate-600">There are no active services to display.</p>
        )}
        {!loading && !error && services.length > 0 && (
          <ul class="mt-4 divide-y divide-slate-200">
            {services.map((service) => {
              const ineligibleCategory = ineligibleByCategory.get(service.categoryId);
              return (
                <li class="py-3" key={service.id}>
                  <div class="flex items-center gap-2">
                    {ineligibleCategory ? (
                      <>
                        <span class="sr-only">Not eligible</span>
                        <span aria-hidden="true" class="shrink-0 text-red-700">
                          <X size={18} />
                        </span>
                      </>
                    ) : (
                      <>
                        <span class="sr-only">Eligible</span>
                        <span aria-hidden="true" class="shrink-0 text-green-700">
                          <Check size={16} />
                        </span>
                      </>
                    )}
                    <span class="break-words font-medium text-slate-900">{service.name}</span>
                  </div>
                  {ineligibleCategory && (
                    <span class="ml-6 mt-1 block text-sm text-slate-700">
                      {frequencyLimitReason(ineligibleCategory)}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </AdminCard>
  );
}

function frequencyLimitReason(category: IneligibleCategory): string {
  const allowedUses = `${category.times} ${category.times === 1 ? "use" : "uses"}`;
  const period = `${category.per} ${category.periodUnit}${category.per === 1 ? "" : "s"}`;
  return `Frequency limit reached (${allowedUses} per ${period}; ${category.previousUses} already used).`;
}
