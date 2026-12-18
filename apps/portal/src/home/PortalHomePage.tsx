import { useState } from "preact/hooks";
import { useQuery } from "@tanstack/preact-query";
import { getQueryError } from "@thecaringplace/open-pantry-query";
import type { RecentItem } from "@thecaringplace/open-pantry-contracts";
import { ActionLink, ActionMenu, ErrorNotice, MenuItemLink } from "@thecaringplace/open-pantry-ui";
import {
  BarChart3,
  Building2,
  CalendarDays,
  Clock3,
  FileText,
  HandCoins,
  Landmark,
  Megaphone,
  Settings,
  ShoppingBasket,
  ShieldCheck,
  Tags,
  UserRound,
  UserStar,
  Wrench,
} from "lucide-preact";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { PeopleSearch } from "../people/PeopleSearch.js";
import { PersonQuickActions } from "../people/PersonQuickActions.js";
import { getDailyActivity } from "../reports/api.js";
import { getRecentItems } from "./recent-items-api.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";
import { toLocalDateInput } from "../shared/formatting.js";

export default function PortalHomePage() {
  const { hasPermission } = usePortalAuth();
  const canManageFundraising = hasPermission("manageFundraising");
  const canReadPeople =
    hasPermission("readContent") ||
    hasPermission("writeContent") ||
    hasPermission("manageOperations") ||
    canManageFundraising;
  const canManagePeople =
    hasPermission("writeContent") || hasPermission("manageOperations") || canManageFundraising;
  const canWriteContent = hasPermission("writeContent");
  const canLogTime = canWriteContent && hasPermission("manageUsers");
  const canAccessAdmin =
    hasPermission("manageOperations") ||
    hasPermission("manageUsers") ||
    hasPermission("manageSettings");
  const canAccessReports = hasPermission("viewReports");
  const canAccessFinancials = hasPermission("manageFinancials");
  const canStartOrders = hasPermission("writeContent");
  const recentItemsQuery = useQuery({
    queryKey: ["recent-items"],
    queryFn: getRecentItems,
  });
  const [activityRange] = useState(() => {
    const now = new Date();
    const from = new Date(now);
    from.setDate(from.getDate() - 29);
    return { from: toLocalDateInput(from), to: toLocalDateInput(now) };
  });
  const activityQuery = useQuery({
    queryKey: ["daily-activity", activityRange],
    queryFn: () => getDailyActivity(activityRange),
    enabled: canAccessReports,
  });
  const recentItems = recentItemsQuery.data?.items ?? [];
  const recentItemsLoading = recentItemsQuery.isPending;
  const recentItemsError = getQueryError(
    recentItemsQuery.error,
    recentItemsQuery.isError,
    "Unable to load recent items.",
  );
  const activity = activityQuery.data ?? null;
  const activityLoading = canAccessReports && activityQuery.isPending;
  const activityError = getQueryError(
    activityQuery.error,
    activityQuery.isError,
    "Unable to load service activity.",
  );

  return (
    <>
      <PageHeading title="Welcome to Open Pantry" />
      {canAccessReports && (
        <section aria-labelledby="activity-heading" class="space-y-4">
          <div>
            <h2 class="text-xl font-semibold text-slate-900" id="activity-heading">
              Service activity
            </h2>
            <p class="mt-1 text-sm text-slate-600">last 30 days</p>
          </div>
          {activityLoading && (
            <output aria-live="polite" class="block text-sm text-slate-600">
              Loading service activity…
            </output>
          )}
          {activityError && <ErrorNotice error={activityError} />}
          {activity && !activityLoading && (
            <div class="grid gap-4 md:grid-cols-3">
              <ActivityMetric label="Unique clients served" value={activity.totals.clientsServed} />
              <ActivityMetric label="Completed visits" value={activity.totals.visits} />
              <ActivityMetric
                label="Volunteer hours"
                value={activity.totals.volunteerHours}
                fractionDigits={1}
              />
            </div>
          )}
        </section>
      )}

      {(canReadPeople ||
        canStartOrders ||
        canAccessAdmin ||
        canAccessReports ||
        canAccessFinancials) && (
        <section aria-labelledby="portal-welcome" class="space-y-5">
          <div>
            <h2 class="text-xl font-semibold text-slate-900" id="portal-welcome">
              Where would you like to start?
            </h2>
          </div>

          <div class="grid gap-4 sm:grid-cols-3">
            {canReadPeople && (
              <AdminCard class="flex flex-col">
                <h3 class="flex items-center gap-2 text-lg font-semibold text-slate-900">
                  <UserRound aria-hidden="true" size={20} />
                  People
                </h3>
                <p class="mt-2 flex-1 text-sm leading-6 text-slate-600">
                  Find and manage people, their household members, and visits.
                </p>
                <div class="mt-5 self-start">
                  <ActionLink href="/portal/people">Open People</ActionLink>
                </div>
              </AdminCard>
            )}
            {canStartOrders && (
              <AdminCard class="flex flex-col">
                <h3 class="flex items-center gap-2 text-lg font-semibold text-slate-900">
                  <ShoppingBasket aria-hidden="true" size={20} />
                  Start an order
                </h3>
                <p class="mt-2 flex-1 text-sm leading-6 text-slate-600">
                  Create an order for a client’s visit.
                </p>
                <div class="mt-5 self-start">
                  <ActionLink href="/portal/orders/new">Start order</ActionLink>
                </div>
              </AdminCard>
            )}
            {canAccessAdmin && (
              <AdminCard class="flex flex-col">
                <h3 class="flex items-center gap-2 text-lg font-semibold text-slate-900">
                  <ShieldCheck aria-hidden="true" size={20} />
                  Admin
                </h3>
                <p class="mt-2 flex-1 text-sm leading-6 text-slate-600">
                  Manage users, operations, and system settings.
                </p>
                <div class="mt-5 self-start">
                  <ActionLink href="/portal/admin">Open Admin</ActionLink>
                </div>
              </AdminCard>
            )}
            {canAccessReports && (
              <AdminCard class="flex flex-col">
                <h3 class="flex items-center gap-2 text-lg font-semibold text-slate-900">
                  <BarChart3 aria-hidden="true" size={20} />
                  Reports
                </h3>
                <p class="mt-2 flex-1 text-sm leading-6 text-slate-600">
                  Review service activity, visits, household-member patterns, and volunteer
                  operations.
                </p>
                <div class="mt-5 self-start">
                  <ActionLink href="/portal/reports">Open Reports</ActionLink>
                </div>
              </AdminCard>
            )}
            {canAccessFinancials && (
              <AdminCard class="flex flex-col">
                <h3 class="flex items-center gap-2 text-lg font-semibold text-slate-900">
                  <Landmark aria-hidden="true" size={20} />
                  Financials
                </h3>
                <p class="mt-2 flex-1 text-sm leading-6 text-slate-600">
                  Manage annual budgets and imported income and expense summaries.
                </p>
                <div class="mt-5 self-start">
                  <ActionLink href="/portal/financials">Open Financials</ActionLink>
                </div>
              </AdminCard>
            )}
          </div>
        </section>
      )}

      {recentItemsError && <ErrorNotice error={recentItemsError} />}
      {!recentItemsLoading && recentItems.length > 0 && (
        <section aria-labelledby="recent-items-heading" class="space-y-4">
          <div>
            <h2 class="text-xl font-semibold text-slate-900" id="recent-items-heading">
              Recently opened
            </h2>
          </div>
          <ul
            aria-label="Recently opened pages and records"
            class="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2"
          >
            {recentItems.map((item) => (
              <li class="w-28 shrink-0 snap-start" key={JSON.stringify(item)}>
                <a
                  aria-label={`Open ${item.label}`}
                  class="flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-center shadow-sm transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  href={item.link}
                >
                  <span
                    aria-hidden="true"
                    class="flex size-10 items-center justify-center rounded-full bg-slate-100 text-slate-700"
                  >
                    <RecentItemIcon type={item.type} />
                  </span>
                  <span class="line-clamp-2 w-full break-words text-sm font-medium leading-5 text-slate-900">
                    {item.label}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {canReadPeople && (
        <PeopleSearch
          title="Find people"
          description="Search people by name, email, or phone."
          placeholder="Enter a name"
          renderResultAction={({ id, roles }) => {
            const hasQuickActions =
              (roles.includes("client") && canWriteContent) ||
              (roles.includes("volunteer") && canLogTime) ||
              (roles.includes("donor") && canManageFundraising);
            if (!canManagePeople && !hasQuickActions) {
              return null;
            }
            return (
              <ActionMenu>
                {canManagePeople && (
                  <MenuItemLink href={`/portal/people/${encodeURIComponent(id)}`}>
                    Manage person
                  </MenuItemLink>
                )}
                {canManagePeople && hasQuickActions && (
                  <div class="my-1 border-t border-slate-200" />
                )}
                <PersonQuickActions
                  personId={id}
                  roles={roles}
                  canStartOrder={canWriteContent}
                  canCreateVisit={canWriteContent}
                  canLogTime={canLogTime}
                  canLogDonation={canManageFundraising}
                  presentation="menu"
                />
              </ActionMenu>
            );
          }}
        />
      )}
    </>
  );
}

function RecentItemIcon({ type }: { type: RecentItem["type"] }) {
  switch (type) {
    case "person":
      return <UserRound size={20} />;
    case "visit":
      return <CalendarDays size={20} />;
    case "facility":
      return <Building2 size={20} />;
    case "service":
      return <Wrench size={20} />;
    case "serviceCategory":
      return <Tags size={20} />;
    case "user":
      return <UserStar size={20} />;
    case "timeEntry":
      return <Clock3 size={20} />;
    case "report":
      return <BarChart3 size={20} />;
    case "campaign":
      return <Megaphone size={20} />;
    case "donation":
      return <HandCoins size={20} />;
    case "page":
      return <Settings size={20} />;
    default:
      return <FileText size={20} />;
  }
}

function ActivityMetric({
  label,
  value,
  fractionDigits = 0,
}: {
  label: string;
  value: number;
  fractionDigits?: number;
}) {
  const formattedValue = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: fractionDigits,
  }).format(value);
  return (
    <AdminCard class="space-y-2">
      <h3 class="text-sm font-medium text-slate-600">{label}</h3>
      <p class="text-4xl font-semibold tracking-tight text-slate-900">{formattedValue}</p>
    </AdminCard>
  );
}
