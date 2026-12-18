import { ErrorContent } from "@thecaringplace/open-pantry-ui";
import { Check, Info, X } from "lucide-preact";
import {
  frequencyLimitReason,
  useVisitServiceEligibility,
} from "../visits/useVisitServiceEligibility.js";

export function OrderVisitEligibility({
  clientId,
  occurredAt,
}: {
  clientId: string;
  occurredAt: string;
}) {
  const { services, items, isLoading, error } = useVisitServiceEligibility(clientId, occurredAt);

  if (isLoading) {
    return <output class="text-sm text-slate-600">Checking eligibility…</output>;
  }

  if (error) {
    return (
      <output class="text-sm text-red-800">
        Eligibility unavailable: <ErrorContent error={error} />
      </output>
    );
  }

  if (services.length === 0) {
    return <span class="text-sm text-slate-600">No active services</span>;
  }

  const eligibleCount = items.filter(({ ineligibleCategory }) => !ineligibleCategory).length;
  const allEligible = eligibleCount === services.length;
  const tooltipId = `visit-service-eligibility-${encodeURIComponent(clientId)}`;

  return (
    <span class="group relative inline-flex shrink-0">
      <button
        aria-describedby={tooltipId}
        aria-label={`Visit eligibility: ${eligibleCount} of ${services.length} active services eligible`}
        class="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 outline-offset-2 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary"
        type="button"
      >
        {allEligible ? (
          <Check aria-hidden="true" class="text-emerald-700" size={16} />
        ) : (
          <X
            aria-hidden="true"
            class={eligibleCount === 0 ? "text-red-700" : "text-amber-700"}
            size={16}
          />
        )}
        {eligibleCount}/{services.length} eligible
        <Info aria-hidden="true" class="text-slate-500" size={14} />
      </button>
      <span class="invisible absolute right-0 top-full z-30 w-80 max-w-[calc(100vw-2rem)] pt-2 opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
        <span
          class="block rounded-lg border border-slate-200 bg-white p-3 text-left text-sm font-normal leading-5 text-slate-700 shadow-lg"
          id={tooltipId}
          role="tooltip"
        >
          <span class="block font-semibold text-slate-900">Visit eligibility</span>
          <span class="mt-1 block text-slate-600">
            Based on this client’s recorded frequency limits. Other service requirements, such as
            documentation, may also apply.
          </span>
          <ul class="mt-2 max-h-80 divide-y divide-slate-200 overflow-y-auto">
            {items.map(({ service, ineligibleCategory }) => (
              <li class="flex items-start gap-2 py-2" key={service.id}>
                {ineligibleCategory ? (
                  <X aria-hidden="true" class="mt-0.5 shrink-0 text-red-700" size={16} />
                ) : (
                  <Check aria-hidden="true" class="mt-0.5 shrink-0 text-green-700" size={16} />
                )}
                <span class="min-w-0">
                  <span class="block font-medium text-slate-900">{service.name}</span>
                  <span class="block text-slate-600">
                    {ineligibleCategory ? frequencyLimitReason(ineligibleCategory) : "Eligible"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </span>
      </span>
    </span>
  );
}
