import {
  calculateMonthlyTotal,
  serviceRequirementOptions,
  type Visit,
} from "@thecaringplace/open-pantry-contracts";
import { Check, X } from "lucide-preact";

const foodStampStatusLabels: Record<string, string> = {
  yes: "Yes",
  no: "No",
  pending: "Pending",
  not_applicable: "Not applicable",
};

export function PreviousVisitSummary({ visit }: { visit: Visit }) {
  const snapshot = visit.clientSnapshot;
  const activeMembers = snapshot?.householdMembers.filter((member) => member.active) ?? [];
  const householdCount = activeMembers.length + 1;
  const currencyFormatter = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
  });
  const details = snapshot
    ? [
        {
          label: "Household",
          value: `${householdCount} ${householdCount === 1 ? "person" : "people"}${activeMembers.length ? ` · ${activeMembers.map(({ name }) => name).join(", ")}` : ""}`,
        },
        {
          label: "Monthly income",
          value: currencyFormatter.format(
            calculateMonthlyTotal(snapshot.income.map(({ amount }) => amount)),
          ),
        },
        {
          label: "Monthly expenses",
          value: currencyFormatter.format(
            calculateMonthlyTotal(snapshot.expense.map(({ amount }) => amount)),
          ),
        },
        {
          label: "Food-stamp status",
          value: snapshot.foodStampStatus
            ? (foodStampStatusLabels[snapshot.foodStampStatus] ?? snapshot.foodStampStatus)
            : null,
        },
      ].filter((detail) => detail.value !== null)
    : [];

  return (
    <section aria-label="Previous visit summary" class="border-t border-slate-200 pt-4">
      <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h4 class="font-medium">Previous visit summary</h4>
        <time class="text-sm text-slate-600" dateTime={visit.occurredAt}>
          {new Date(visit.occurredAt).toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
          })}
        </time>
      </div>
      {snapshot ? (
        <>
          <p class="mt-1 text-sm text-slate-600">Client details captured at that visit</p>
          <dl class="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {details.map(({ label, value }) => (
              <div key={label}>
                <dt class="font-medium">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div class="mt-3 space-y-2">
            <h5 class="text-sm font-medium">Documentation</h5>
            <div class="grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {serviceRequirementOptions.map(({ label, value }) => {
                const provided = snapshot.documentation.includes(value);

                return (
                  <div class="flex items-center gap-2 text-sm" key={value}>
                    {provided ? (
                      <Check aria-hidden="true" class="text-emerald-700" size={16} />
                    ) : (
                      <X aria-hidden="true" class="text-slate-500" size={16} />
                    )}
                    <span>
                      {label}
                      <span class="sr-only">: {provided ? "Provided" : "Not provided"}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <p class="mt-1 text-sm text-slate-600">No client details were saved with this visit.</p>
      )}
      <div class="mt-4 space-y-2">
        <h5 class="text-sm font-medium">Services received</h5>
        {visit.administrations.length > 0 ? (
          <ul class="list-inside list-disc space-y-1 text-sm">
            {visit.administrations.map((service, index) => (
              <li key={`${service.serviceId}-${index}`}>
                {service.serviceName}
                {service.quantity > 1 ? ` × ${service.quantity}` : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p class="text-sm text-slate-600">No services recorded.</p>
        )}
      </div>
    </section>
  );
}
