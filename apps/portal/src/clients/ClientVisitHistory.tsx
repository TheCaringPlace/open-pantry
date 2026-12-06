import { useEffect, useState } from "preact/hooks";
import type { VisitListItem } from "@thecaringplace/open-pantry-contracts";
import { AdminCard } from "../components/AdminCard.js";
import { fetchAllPages } from "../shared/pagination.js";
import { listVisits } from "../visits/api.js";

export function ClientVisitHistory({ clientId }: { clientId: string }) {
  const [visits, setVisits] = useState<VisitListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
    <AdminCard class="max-w-7xl">
      {loading && <output class="text-slate-600">Loading visit history…</output>}
      {!loading && error && (
        <p class="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800" role="alert">
          {error}
        </p>
      )}
      {!loading && !error && visits.length === 0 && <p class="text-slate-600">No visit history.</p>}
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
  );
}
