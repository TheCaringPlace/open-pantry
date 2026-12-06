import type { TargetedEvent } from "preact";
import { useEffect, useState } from "preact/hooks";
import type {
  AccessPermission,
  DailyActivityResponse,
  PeopleSearchResponse,
  RecentItem,
  PersonRole,
} from "@thecaringplace/open-pantry-contracts";
import { ActionLink, Notice, Button } from "@thecaringplace/open-pantry-ui";
import {
  BarChart3,
  Building2,
  CalendarDays,
  Clock3,
  FileText,
  HandCoins,
  Landmark,
  Megaphone,
  Search,
  Settings,
  ShieldCheck,
  Tags,
  UserRound,
  UserStar,
  Wrench,
} from "lucide-preact";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { searchPeople } from "../people/api.js";
import { getDailyActivity } from "../reports/api.js";
import { getRecentItems } from "./recent-items-api.js";

export default function PortalHomePage({ access }: { access: AccessPermission[] }) {
  const canManageFundraising = access.includes("manageFundraising");
  const canReadPeople =
    access.includes("readContent") ||
    access.includes("writeContent") ||
    access.includes("manageOperations") ||
    canManageFundraising;
  const canWritePeople = access.includes("writeContent") || canManageFundraising;
  const canSearchPeople = canReadPeople;
  const canAccessAdmin =
    access.includes("manageOperations") ||
    access.includes("manageUsers") ||
    access.includes("manageSettings");
  const canAccessReports = access.includes("viewReports");
  const canAccessFinancials = access.includes("manageFinancials");
  const [activity, setActivity] = useState<DailyActivityResponse | null>(null);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [resultQuery, setResultQuery] = useState<string | null>(null);
  const [results, setResults] = useState<PeopleSearchResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [recentItems, setRecentItems] = useState<RecentItem[]>([]);
  const [recentItemsLoading, setRecentItemsLoading] = useState(true);
  const [recentItemsError, setRecentItemsError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getRecentItems()
      .then(({ items }) => {
        if (active) {
          setRecentItems(items);
        }
        return items;
      })
      .catch((reason: unknown) => {
        if (active) {
          setRecentItemsError(
            reason instanceof Error ? reason.message : "Unable to load recent items.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setRecentItemsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!canAccessReports) {
      setActivityLoading(false);
    } else {
      const now = new Date();
      const from = new Date(now);
      from.setDate(from.getDate() - 29);
      void getDailyActivity({ from: localDate(from), to: localDate(now) })
        .then((response) => {
          if (active) {
            setActivity(response);
          }
          return response;
        })
        .catch((reason: unknown) => {
          if (active) {
            setActivityError(
              reason instanceof Error ? reason.message : "Unable to load service activity.",
            );
          }
        })
        .finally(() => {
          if (active) {
            setActivityLoading(false);
          }
        });
    }
    return () => {
      active = false;
    };
  }, [canAccessReports]);

  async function searchDirectory(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    const search = query.trim();
    if (!search) {
      setSearchError("Enter a person's name to search.");
      setResultQuery(null);
      setResults(null);
      return;
    }

    setSearching(true);
    setSearchError(null);
    setResultQuery(search);
    setResults(null);
    try {
      setResults(await searchPeople(search));
    } catch (reason) {
      setSearchError(reason instanceof Error ? reason.message : "Unable to search people.");
      setResultQuery(null);
    } finally {
      setSearching(false);
    }
  }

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
          {activityError && (
            <Notice role="alert" tone="warning">
              {activityError}
            </Notice>
          )}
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
          {!canReadPeople && !canAccessAdmin && !canAccessReports && !canAccessFinancials && (
            <p class="text-sm text-slate-600">
              Your account does not currently have access to People, Reports, Financials, or Admin
              sections.
            </p>
          )}
        </div>
      </section>

      {recentItemsError && (
        <Notice role="alert" tone="warning">
          {recentItemsError}
        </Notice>
      )}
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

      {canSearchPeople && (
        <section aria-labelledby="people-search-heading" class="space-y-4">
          <div>
            <h2 class="text-xl font-semibold text-slate-900" id="people-search-heading">
              Find people
            </h2>
            <p class="mt-1 text-sm text-slate-600">Search people by name, email, or phone.</p>
          </div>
          <AdminCard>
            <form class="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={searchDirectory}>
              <label class="block flex-1 space-y-1 text-sm font-medium text-slate-700">
                <span>Person</span>
                <input
                  autoComplete="off"
                  class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                  onInput={(event) => setQuery(event.currentTarget.value)}
                  placeholder="Enter a name"
                  type="search"
                  value={query}
                />
              </label>
              <Button variant="primary" disabled={searching} type="submit">
                <Search aria-hidden="true" class="mr-2" size={16} />
                {searching ? "Searching…" : "Search"}
              </Button>
            </form>
            {searchError && (
              <div class="mt-4">
                <Notice role="alert" tone="warning">
                  {searchError}
                </Notice>
              </div>
            )}
            {searching && (
              <output aria-live="polite" class="mt-4 block text-sm text-slate-600">
                Searching people…
              </output>
            )}
            {resultQuery !== null && results && !searching && !searchError && (
              <div aria-live="polite" class="mt-5 space-y-3">
                <h3 class="font-semibold text-slate-900">Results for “{resultQuery}”</h3>
                <SearchResults
                  canManagePeople={canWritePeople || access.includes("manageOperations")}
                  people={results.people.map((person) => ({
                    id: person.id,
                    name:
                      [person.firstName, person.middleName, person.lastName]
                        .filter(Boolean)
                        .join(" ") || "Unnamed person",
                    roles: person.roles,
                  }))}
                  hasMore={results.hasMore}
                  query={resultQuery}
                />
              </div>
            )}
          </AdminCard>
        </section>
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

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function SearchResults({
  canManagePeople,
  people,
  hasMore,
  query,
}: {
  canManagePeople: boolean;
  people: { id: string; name: string; roles: PersonRole[] }[];
  hasMore: boolean;
  query: string;
}) {
  return (
    <section aria-label="Matching people" class="space-y-3">
      {people.length === 0 ? (
        <p class="text-sm text-slate-600">No matching people found.</p>
      ) : (
        <ul class="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {people.map((person) => (
            <li
              class="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 first:rounded-t-lg last:rounded-b-lg"
              key={person.id}
            >
              <div class="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  class="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700"
                >
                  {person.roles.includes("client") && <UserRound size={18} />}
                  {person.roles.includes("volunteer") && <UserStar size={18} />}
                  {person.roles.includes("donor") && <HandCoins size={18} />}
                  {person.roles.length === 0 && <UserRound size={18} />}
                </span>
                <div class="min-w-0">
                  <p class="truncate font-semibold text-slate-900">{person.name}</p>
                  <p class="text-xs text-slate-600">
                    {person.roles.length ? person.roles.join(" · ") : "Person"}
                  </p>
                </div>
              </div>
              <div class="flex gap-4">
                {canManagePeople && (
                  <ActionLink href={`/portal/people/${encodeURIComponent(person.id)}`}>
                    Manage person
                  </ActionLink>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {hasMore && <p class="text-sm text-slate-600">Showing the first 20 matches for “{query}”.</p>}
    </section>
  );
}
