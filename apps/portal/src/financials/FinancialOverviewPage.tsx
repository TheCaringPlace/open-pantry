import { useEffect, useState } from "preact/hooks";
import { ActionLink, Notice } from "@thecaringplace/open-pantry-ui";
import type { FinancialOverview, FinancialType } from "@thecaringplace/open-pantry-contracts";
import { PageHeading } from "../components/PageHeading.js";
import { AdminCard } from "../components/AdminCard.js";
import { getFinancialOverview } from "../reports/api.js";

const moneyFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const financialTypes: FinancialType[] = ["income", "expense"];

export default function FinancialOverviewPage() {
  const [overview, setOverview] = useState<FinancialOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getFinancialOverview()
      .then((response) => {
        if (active) {
          setOverview(response);
        }
        return undefined;
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : "Unable to load Financials overview.",
          );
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
  }, []);

  if (loading) {
    return <p class="text-sm text-slate-500">Loading Financials overview…</p>;
  }
  if (error || !overview) {
    return (
      <Notice tone="warning" role="alert">
        {error ?? "Financials overview is unavailable."}
      </Notice>
    );
  }

  return (
    <div class="space-y-6">
      <PageHeading title="Financials overview" />
      <p class="text-sm leading-6 text-slate-600">Budget year {overview.currentYear}</p>

      <div class="grid gap-5 sm:grid-cols-2">
        {financialTypes.map((type) => {
          const items = overview.items.filter((item) => item.type === type);
          const budgetTotal = sum(items.map((item) => item.budget));
          const actualTotal = sum(items.map((item) => item.actual));
          return (
            <AdminCard class="space-y-4" key={type}>
              <h2 class="text-xl font-semibold capitalize text-slate-900">
                {type === "expense" ? "Expenses" : "Income"}
              </h2>
              <dl class="grid grid-cols-2 gap-4">
                <div class="min-w-0 rounded-lg bg-slate-50 p-4">
                  <dt class="text-sm text-slate-600">Budget</dt>
                  <dd class="mt-1 text-md font-semibold tabular-nums tracking-tight text-slate-900">
                    {moneyFormat.format(budgetTotal)}
                  </dd>
                </div>
                <div class="min-w-0 rounded-lg bg-slate-50 p-4">
                  <dt class="text-sm text-slate-600">Actual</dt>
                  <dd class="mt-1 text-md font-semibold tabular-nums tracking-tight text-slate-900">
                    {moneyFormat.format(actualTotal)}
                  </dd>
                </div>
              </dl>
            </AdminCard>
          );
        })}
      </div>

      <section aria-labelledby="financial-tools-heading" class="space-y-4">
        <h2 class="text-xl font-semibold text-slate-900" id="financial-tools-heading">
          Financial tools
        </h2>
        <div class="grid gap-4 sm:grid-cols-3">
          <FinancialToolCard
            description="Set and manage annual income and expense targets."
            href="/portal/financials/budget"
            title="Annual budgets"
          />
          <FinancialToolCard
            description="Review, edit, and import income and expense actuals."
            href="/portal/financials/summaries"
            title="Income and expenses"
          />
          <FinancialToolCard
            description="Configure financial categories, names, and fiscal year settings."
            href="/portal/financials/settings"
            title="Financial settings"
          />
        </div>
      </section>
    </div>
  );
}

function FinancialToolCard({
  description,
  href,
  title,
}: {
  description: string;
  href: string;
  title: string;
}) {
  return (
    <AdminCard class="flex min-w-0 flex-col">
      <h3 class="font-semibold text-slate-900">{title}</h3>
      <p class="mt-2 flex-1 text-sm leading-6 text-slate-600">{description}</p>
      <div class="mt-5 self-start">
        <ActionLink href={href}>Open {title}</ActionLink>
      </div>
    </AdminCard>
  );
}

function sum(values: number[]): number {
  return Math.round(values.reduce((total, value) => total + value, 0) * 100) / 100;
}
