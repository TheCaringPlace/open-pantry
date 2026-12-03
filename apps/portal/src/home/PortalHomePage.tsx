import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import type {
  AccessPermission,
  ClientHouseholdSearchResponse,
  DailyActivityResponse,
} from "@thecaringplace/open-pantry-contracts";
import { ActionLink, Notice, Button } from "@thecaringplace/open-pantry-ui";
import {
  BarChart3,
  House,
  Landmark,
  Search,
  ShieldCheck,
  UserRound,
  UsersRound,
} from "lucide-preact";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { searchClientsAndHouseholdsByName } from "../clients/api.js";
import { getDailyActivity } from "../reports/api.js";

export default function PortalHomePage({ access }: { access: AccessPermission[] }) {
  const canReadClients = access.includes("readContent") || access.includes("writeContent");
  const canWriteClients = access.includes("writeContent");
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
  const [results, setResults] = useState<ClientHouseholdSearchResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (!canAccessReports) {
      setActivityLoading(false);
      return () => {};
    }
    let active = true;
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
    return () => {
      active = false;
    };
  }, [canAccessReports]);

  async function searchDirectory(event: JSX.TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    const search = query.trim();
    if (!search) {
      setSearchError("Enter a client or household name to search.");
      setResultQuery(null);
      setResults(null);
      return;
    }

    setSearching(true);
    setSearchError(null);
    setResultQuery(search);
    setResults(null);
    try {
      setResults(await searchClientsAndHouseholdsByName(search));
    } catch (reason) {
      setSearchError(
        reason instanceof Error ? reason.message : "Unable to search clients and households.",
      );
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
          {canReadClients && (
            <AdminCard class="flex flex-col">
              <h3 class="flex items-center gap-2 text-lg font-semibold text-slate-900">
                <UsersRound aria-hidden="true" size={20} />
                Clients
              </h3>
              <p class="mt-2 flex-1 text-sm leading-6 text-slate-600">
                Find and manage clients, households, and visits.
              </p>
              <div class="mt-5 self-start">
                <ActionLink href="/portal/clients">Open Clients</ActionLink>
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
                Review service activity, visits, households, and volunteer operations.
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
          {!canReadClients && !canAccessAdmin && !canAccessReports && !canAccessFinancials && (
            <p class="text-sm text-slate-600">
              Your account does not currently have access to the Clients, Reports, Financials, or
              Admin sections.
            </p>
          )}
        </div>
      </section>

      {canReadClients && (
        <section aria-labelledby="client-search-heading" class="space-y-4">
          <div>
            <h2 class="text-xl font-semibold text-slate-900" id="client-search-heading">
              Find clients and households
            </h2>
            <p class="mt-1 text-sm text-slate-600">Search for clients and households by name.</p>
          </div>
          <AdminCard>
            <form class="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={searchDirectory}>
              <label class="block flex-1 space-y-1 text-sm font-medium text-slate-700">
                <span>Client or household name</span>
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
                Searching clients and households…
              </output>
            )}
            {resultQuery !== null && results && !searching && !searchError && (
              <div aria-live="polite" class="mt-5 space-y-3">
                <h3 class="font-semibold text-slate-900">Results for “{resultQuery}”</h3>
                <SearchResults
                  canWrite={canWriteClients}
                  clients={results.clients.map((client) => ({
                    id: client.id,
                    name:
                      [client.firstName, client.middleName, client.lastName]
                        .filter(Boolean)
                        .join(" ") || "Unnamed client",
                  }))}
                  hasMoreClients={results.hasMoreClients}
                  hasMoreHouseholds={results.hasMoreHouseholds}
                  households={results.households.map((household) => ({
                    id: household.id,
                    name: household.displayName,
                  }))}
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
  canWrite,
  clients,
  hasMoreClients,
  hasMoreHouseholds,
  households,
  query,
}: {
  canWrite: boolean;
  clients: { id: string; name: string }[];
  hasMoreClients: boolean;
  hasMoreHouseholds: boolean;
  households: { id: string; name: string }[];
  query: string;
}) {
  const items = [
    ...clients.map((client) => ({ ...client, type: "Client" as const })),
    ...households.map((household) => ({ ...household, type: "Household" as const })),
  ].toSorted((a, b) => a.name.localeCompare(b.name));

  return (
    <section aria-label="Matching clients and households" class="space-y-3">
      {items.length === 0 ? (
        <p class="text-sm text-slate-600">No matching clients or households found.</p>
      ) : (
        <ul class="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {items.map((item) => (
            <li
              class="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 first:rounded-t-lg last:rounded-b-lg"
              key={`${item.type}-${item.id}`}
            >
              <div class="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  class="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700"
                >
                  {item.type === "Client" ? <UserRound size={18} /> : <House size={18} />}
                </span>
                <div class="min-w-0">
                  <p class="truncate font-semibold text-slate-900">{item.name}</p>
                  <p class="text-xs text-slate-600">{item.type}</p>
                </div>
              </div>
              {canWrite && (
                <ActionLink
                  href={`/portal/${item.type.toLowerCase()}s/${encodeURIComponent(item.id)}`}
                >
                  Manage
                </ActionLink>
              )}
            </li>
          ))}
        </ul>
      )}
      <div class="flex flex-wrap gap-x-5 gap-y-2">
        {hasMoreClients && (
          <ActionLink href={`/portal/clients?search=${encodeURIComponent(query)}`}>
            View all matching clients
          </ActionLink>
        )}
        {hasMoreHouseholds && (
          <ActionLink href={`/portal/households?search=${encodeURIComponent(query)}`}>
            View all matching households
          </ActionLink>
        )}
      </div>
    </section>
  );
}
