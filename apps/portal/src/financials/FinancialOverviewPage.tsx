import { useQuery } from "@tanstack/preact-query";
import { getQueryError } from "@thecaringplace/open-pantry-query";
import { ActionLink, ErrorContent, Notice } from "@thecaringplace/open-pantry-ui";
import type { FinancialType } from "@thecaringplace/open-pantry-contracts";
import { PageHeading } from "../components/PageHeading.js";
import { AdminCard } from "../components/AdminCard.js";
import { getFinancialOverview } from "../reports/api.js";
import { createCurrencyFormatter } from "../shared/currency.js";

const moneyFormat = createCurrencyFormatter("USD", "en-US");
const financialTypes: FinancialType[] = ["income", "expense"];

export default function FinancialOverviewPage() {
  const overviewQuery = useQuery({
    queryKey: ["financial-overview"],
    queryFn: getFinancialOverview,
  });
  const overview = overviewQuery.data;
  const loading = overviewQuery.isPending;
  const error = getQueryError(
    overviewQuery.error,
    overviewQuery.isError,
    "Unable to load Financials overview.",
  );

  if (loading) {
    return <p class="text-sm text-slate-500">Loading Financials overview…</p>;
  }
  if (error || !overview) {
    return (
      <Notice tone="warning" role="alert">
        <ErrorContent error={error ?? "Financials overview is unavailable."} />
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
