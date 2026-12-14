import { useCallback, useState } from "preact/hooks";
import { Plus } from "lucide-preact";
import { personSchema, type Person, type PersonRole } from "@thecaringplace/open-pantry-contracts";
import {
  ActionLink,
  PrimaryActionLink,
  type AdvancedFilterField,
} from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import { PageHeading } from "../components/PageHeading.js";
import { PagedDataError } from "../components/PagedDataError.js";
import { PaginationControls } from "../components/PaginationControls.js";
import { SearchField } from "../components/SearchField.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { DataExportButton } from "../components/DataExportButton.js";
import { TableSortControl } from "../components/TableSort.js";
import { getSchemaExportColumns } from "../shared/table-csv.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { usePagedData } from "../components/usePagedData.js";
import { listPeoplePage } from "./api.js";

type PeoplePageProps = {
  canManageOperations: boolean;
  canManageFundraising: boolean;
  canWriteContent: boolean;
};

const peopleSortFields: AdvancedFilterField[] = [
  { key: "lastName", label: "Person" },
  { key: "updatedAt", label: "Updated", valueType: "datetime" },
];

function updateRoleQuery(role: PersonRole | "all") {
  const url = new URL(window.location.href);
  if (role === "all") {
    url.searchParams.delete("role");
  } else {
    url.searchParams.set("role", role);
  }
  window.history.replaceState(null, "", `${url.pathname}${url.search}`);
}

export default function PeoplePage({
  canManageOperations,
  canManageFundraising,
  canWriteContent,
}: PeoplePageProps) {
  const initialRole = new URLSearchParams(window.location.search).get("role");
  const roleFilter: PersonRole | undefined =
    initialRole === "client" || initialRole === "volunteer" || initialRole === "donor"
      ? initialRole
      : undefined;

  return (
    <PeopleDirectory
      canManageOperations={canManageOperations}
      canManageFundraising={canManageFundraising}
      canWriteContent={canWriteContent}
      key={`${canManageOperations}-${canManageFundraising}-${canWriteContent}`}
      initialRole={roleFilter}
    />
  );
}

function PeopleDirectory({
  canManageOperations,
  canManageFundraising,
  canWriteContent,
  initialRole,
}: PeoplePageProps & { initialRole?: PersonRole | undefined }) {
  const [roleFilter, setRoleFilter] = useState<PersonRole | "all">(initialRole ?? "all");
  const { fields: filterFields } = useAdvancedFilterFields("person");
  const loadPage = useCallback(
    (query: Parameters<typeof listPeoplePage>[0]) =>
      listPeoplePage({
        ...query,
        ...(roleFilter !== "all" ? { role: roleFilter } : {}),
      }),
    [roleFilter],
  );
  const {
    items,
    hasPrevious,
    hasNext,
    previous,
    next,
    search,
    setSearch,
    filters,
    setFilters,
    page,
    loading,
    error,
    reload,
    resetPage,
    loadAll,
    sorting,
    setSorting,
  } = usePagedData<Person>(["people", roleFilter], loadPage, "", {
    sortBy: "updatedAt",
    sortDirection: "desc",
    sortType: "text",
  });
  const canManagePeople = canWriteContent || canManageOperations || canManageFundraising;
  const roleControl =
    canManageOperations || canWriteContent || canManageFundraising ? (
      <select
        aria-label="Filter by role"
        class="min-h-11 w-auto max-w-full rounded-lg border border-slate-300 bg-white px-3 disabled:cursor-not-allowed disabled:opacity-60"
        onChange={(event) => {
          const { value } = event.currentTarget;
          if (value === "all" || value === "client" || value === "volunteer" || value === "donor") {
            setRoleFilter(value);
            updateRoleQuery(value);
            resetPage();
          }
        }}
        disabled={loading}
        value={roleFilter}
      >
        <option value="all">
          {canManageOperations || canWriteContent ? "All people" : "All donors"}
        </option>
        {(canManageOperations || canWriteContent) && <option value="client">Clients</option>}
        {canManageOperations && <option value="volunteer">Volunteers</option>}
        {(canManageOperations || canManageFundraising) && <option value="donor">Donors</option>}
      </select>
    ) : undefined;

  return (
    <>
      <PageHeading
        title="People"
        action={
          <div class="flex items-center gap-2">
            {canManagePeople && (
              <PrimaryActionLink href="/portal/people/new">
                <Plus aria-hidden="true" class="mr-2" size={18} />
                Person
              </PrimaryActionLink>
            )}
            <DataExportButton
              canManageOperations={canManageOperations}
              columns={getSchemaExportColumns<Person>(personSchema, filterFields)}
              disabled={loading || items.length === 0}
              filename="people"
              loadRows={loadAll}
            />
          </div>
        }
      />
      <section aria-label="People list" class="space-y-5">
        {error && <PagedDataError error={error} onRetry={reload} />}
        <AdvancedFilters
          searchControl={
            <SearchField
              label="people"
              onSearchChange={setSearch}
              search={search}
              disabled={loading}
              className="min-w-[min(100%,16rem)] flex-1"
            />
          }
          sortControl={
            sorting ? (
              <TableSortControl
                fields={peopleSortFields}
                sorting={sorting}
                onChange={setSorting}
                disabled={loading}
              />
            ) : undefined
          }
          {...(roleControl ? { roleControl } : {})}
          fields={filterFields}
          filters={filters}
          onApply={setFilters}
          disabled={loading}
        />
        <Table loading={loading}>
          <TableHead>
            <tr>
              <TH>Person</TH>
              <TH>Roles</TH>
              <TH>Contact</TH>
              <TH>Updated</TH>
              <TH class="text-right">Manage</TH>
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {loading && items.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={5}>
                  Loading people…
                </td>
              </tr>
            )}
            {!loading && !error && items.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={5}>
                  No people found.
                </td>
              </tr>
            )}
            {items.length > 0 &&
              items.map((person) => (
                <tr class="hover:bg-slate-50" key={person.id}>
                  <td class="px-4 py-4 font-semibold text-slate-900">
                    <a
                      class="text-brand-primary underline-offset-2 hover:underline"
                      href={`/portal/people/${encodeURIComponent(person.id)}`}
                    >
                      {person.firstName} {person.middleName && `${person.middleName} `}
                      {person.lastName}
                    </a>
                  </td>
                  <td class="px-4 py-4 capitalize text-slate-700">
                    {person.roles.join(" · ") || "Person"}
                  </td>
                  <td class="px-4 py-4 text-slate-700">
                    <div>{person.email || "—"}</div>
                    <div class="text-xs text-slate-500">{person.phone}</div>
                  </td>
                  <td class="px-4 py-4 text-slate-700">
                    {new Date(person.updatedAt).toLocaleDateString()}
                  </td>
                  <td class="px-4 py-4 text-right">
                    <ActionLink href={`/portal/people/${encodeURIComponent(person.id)}`}>
                      {canManagePeople ? "Manage" : "View"}
                    </ActionLink>
                  </td>
                </tr>
              ))}
          </tbody>
        </Table>
        <PaginationControls
          loading={loading}
          hasPrevious={hasPrevious}
          hasNext={hasNext}
          onPrevious={previous}
          onNext={next}
          page={page}
        />
      </section>
    </>
  );
}
