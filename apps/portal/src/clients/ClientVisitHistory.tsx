import { useEffect, useMemo, useState } from "preact/hooks";
import type { VisitListItem } from "@thecaringplace/open-pantry-contracts";
import { AdminCard } from "../components/AdminCard.js";
import { ReportChart } from "../reports/ReportChart.js";
import { fetchAllPages } from "../shared/pagination.js";
import { listVisits } from "../visits/api.js";

export function ClientVisitHistory({ clientId }: { clientId: string }) {
  const [visits, setVisits] = useState<VisitListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const serviceSummary = useMemo(() => {
    const totals = new Map<string, { name: string; quantity: number }>();
    for (const visit of visits) {
      if (visit.status !== "completed") {
        continue;
      }
      for (const administration of visit.administrations) {
        const existing = totals.get(administration.serviceId);
        totals.set(administration.serviceId, {
          name: administration.serviceName,
          quantity: (existing?.quantity ?? 0) + administration.quantity,
        });
      }
    }
    return [...totals.entries()]
      .filter(([, service]) => service.quantity > 0)
      .map(([serviceId, service]) => ({ serviceId, ...service }))
      .toSorted((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
  }, [visits]);
  const serviceTotal = serviceSummary.reduce((total, service) => total + service.quantity, 0);
  const serviceLabels = useMemo(() => serviceSummary.map(({ name }) => name), [serviceSummary]);
  const serviceDatasets = useMemo(
    () => [
      {
        label: "Quantity received",
        values: serviceSummary.map(({ quantity }) => quantity),
        color: "#d24700",
      },
    ],
    [serviceSummary],
  );
  let visitCountLabel = "Visit total unavailable";
  if (loading) {
    visitCountLabel = "Loading visit history…";
  } else if (!error) {
    visitCountLabel = `${visits.length} ${visits.length === 1 ? "visit" : "visits"} recorded`;
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void fetchAllPages((query) => listVisits({ ...query, clientId }))
      .then((loadedVisits) => {
        if (active) {
          setVisits(loadedVisits);
        }
        return loadedVisits;
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load visit history.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [clientId]);

  return (
    <div class="max-w-7xl space-y-4">
      <header class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 class="text-lg font-semibold text-slate-900">Visit history</h2>
        <p class="text-sm text-slate-600">{visitCountLabel}</p>
      </header>
      {!loading && !error && serviceSummary.length > 0 && (
        <section
          aria-label="Services received summary"
          class="grid items-center gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
        >
          <div class="space-y-2">
            <ReportChart
              title="Services received"
              labels={serviceLabels}
              datasets={serviceDatasets}
              type="pie"
            />
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <caption class="sr-only">Service quantities and share of completed services</caption>
              <thead>
                <tr class="border-b border-slate-200 text-xs text-slate-600">
                  <th class="py-2 pr-3 font-semibold" scope="col">
                    Service
                  </th>
                  <th class="py-2 pr-3 text-right font-semibold" scope="col">
                    Quantity
                  </th>
                  <th class="py-2 text-right font-semibold" scope="col">
                    Share
                  </th>
                </tr>
              </thead>
              <tbody>
                {serviceSummary.map((service) => (
                  <tr class="border-b border-slate-100 last:border-0" key={service.serviceId}>
                    <th class="py-2 pr-3 font-medium text-slate-800" scope="row">
                      {service.name}
                    </th>
                    <td class="py-2 pr-3 text-right tabular-nums text-slate-700">
                      {service.quantity.toLocaleString()}
                    </td>
                    <td class="py-2 text-right tabular-nums text-slate-700">
                      {serviceTotal > 0
                        ? `${((service.quantity / serviceTotal) * 100).toFixed(1)}%`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <AdminCard>
        {loading && <output class="text-slate-600">Loading visit history…</output>}
        {!loading && error && (
          <p class="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800" role="alert">
            {error}
          </p>
        )}
        {!loading && !error && visits.length === 0 && (
          <p class="text-slate-600">No visit history.</p>
        )}
        {!loading && !error && visits.length > 0 && (
          <ol
            aria-label="Visit history"
            class="relative before:absolute before:bottom-3 before:left-[7px] before:top-2 before:w-px before:bg-slate-300"
          >
            {visits.map((visit) => (
              <li class="relative pb-6 last:pb-0" key={visit.id}>
                <span
                  aria-hidden="true"
                  class="absolute left-0 top-1 h-4 w-4 rounded-full border-4 border-brand-primary bg-white"
                />
                <div class="pl-8">
                  <time class="font-semibold text-slate-900" dateTime={visit.occurredAt}>
                    {new Date(visit.occurredAt).toLocaleDateString()}
                  </time>
                  {visit.administrations.length > 0 && (
                    <ul class="mt-1 space-y-1 text-slate-700">
                      {visit.administrations.map((administration, index) => (
                        <li key={`${administration.serviceId}-${index}`}>
                          {administration.serviceName}
                          {administration.quantity !== 1 && ` ×${administration.quantity}`}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </AdminCard>
    </div>
  );
}
