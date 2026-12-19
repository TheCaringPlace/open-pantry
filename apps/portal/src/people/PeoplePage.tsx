import { useCallback, useState } from "preact/hooks";
import { useQueryClient } from "@tanstack/preact-query";
import { Plus } from "lucide-preact";
import { personSchema, type Person, type PersonRole } from "@thecaringplace/open-pantry-contracts";
import {
  ActionLink,
  ErrorNotice,
  MenuItemLink,
  Notice,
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
import {
  SelectableTableRow,
  TableSelectionBar,
  TableSelectionCell,
  TableSelectionHeaderCell,
  TableSelectionMenu,
  useTableSelectionDelete,
  useTableSelection,
} from "../components/table-selection.js";
import { deletePerson, listPeoplePage } from "./api.js";
import { PersonQuickActions } from "./PersonQuickActions.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";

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

export default function PeoplePage() {
  const initialRole = new URLSearchParams(window.location.search).get("role");
  const roleFilter: PersonRole | undefined =
    initialRole === "client" || initialRole === "volunteer" || initialRole === "donor"
      ? initialRole
      : undefined;

  return <PeopleDirectory initialRole={roleFilter} />;
}

function PeopleDirectory({ initialRole }: { initialRole?: PersonRole | undefined }) {
  const { hasPermission } = usePortalAuth();
  const canManageOperations = hasPermission("manageOperations");
  const canManageFundraising = hasPermission("manageFundraising");
  const canWriteContent = hasPermission("writeContent");
  const canManageUsers = hasPermission("manageUsers");
  const queryClient = useQueryClient();
  const {
    selectedItems: selectedPeople,
    selectedIds,
    updateSelection,
    updatePageSelection,
    removeSelected,
    clearSelection,
    isPageSelected,
  } = useTableSelection<Person>();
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
  const selectedPerson = selectedPeople.length === 1 ? selectedPeople[0] : undefined;
  const canDeleteSelected = selectedPeople.every(
    (person) => canManageOperations || (canWriteContent && person.roles.includes("client")),
  );
  const selectionDelete = useTableSelectionDelete({
    selectedItems: selectedPeople,
    removeSelected,
    deleteSelectedItems: (people) =>
      Promise.allSettled(
        people.map(async ({ id }) => {
          await deletePerson(id);
          return id;
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["people"] }),
    canDelete: canDeleteSelected,
    singularLabel: "person",
    pluralLabel: "people",
    getSingleTarget: personName,
  });

  function updatePersonSelection(person: Person, selected: boolean) {
    updateSelection(person, selected);
    selectionDelete.clearMessages();
  }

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
            clearSelection();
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
              <PrimaryActionLink href="/people/new">
                <Plus aria-hidden="true" class="mr-2" size={18} />
                Person
              </PrimaryActionLink>
            )}
            <DataExportButton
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
        {selectionDelete.error && <ErrorNotice error={selectionDelete.error} />}
        {selectionDelete.notice && <Notice>{selectionDelete.notice}</Notice>}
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
        <TableSelectionBar
          count={selectedPeople.length}
          singularLabel="person"
          pluralLabel="people"
          onClear={() => {
            clearSelection();
            selectionDelete.clearMessages();
          }}
        >
          {selectedPeople.length > 0 && (
            <TableSelectionMenu
              selectedCount={selectedPeople.length}
              {...(selectedPerson
                ? {
                    singleItemActions: (
                      <>
                        <MenuItemLink href={`/people/${encodeURIComponent(selectedPerson.id)}`}>
                          {canManagePeople ? "Manage" : "View"}
                        </MenuItemLink>
                        <PersonQuickActions
                          personId={selectedPerson.id}
                          roles={selectedPerson.roles}
                          canStartOrder={canWriteContent}
                          canCreateVisit={canWriteContent}
                          canLogTime={canWriteContent && canManageUsers}
                          canLogDonation={canManageFundraising}
                          presentation="menu"
                        />
                      </>
                    ),
                  }
                : {})}
              canDelete={canDeleteSelected}
              isDeleting={selectionDelete.isPending}
              onDelete={() => void selectionDelete.deleteSelected()}
              {...(selectedPeople.length > 1 && !canDeleteSelected
                ? {
                    disabledDeleteMessage:
                      "Your permissions don’t allow deleting every selected person.",
                  }
                : {})}
            />
          )}
        </TableSelectionBar>
        <Table loading={loading}>
          <TableHead>
            <tr>
              <TableSelectionHeaderCell
                label="Select all people on this page"
                checked={isPageSelected(items)}
                disabled={loading || items.length === 0}
                onChange={(selected) => updatePageSelection(items, selected)}
              />
              <TH>Person</TH>
              <TH>Roles</TH>
              <TH>Contact</TH>
              <TH>Updated</TH>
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
                <SelectableTableRow
                  selected={selectedIds.has(person.id)}
                  onSelectionChange={(selected) => updatePersonSelection(person, selected)}
                  key={person.id}
                >
                  <TableSelectionCell
                    label={`Select ${personName(person)}`}
                    checked={selectedIds.has(person.id)}
                    onChange={(selected) => updatePersonSelection(person, selected)}
                  />
                  <td class="px-4 py-4 font-semibold text-slate-900">
                    <a
                      class="text-brand-primary underline-offset-2 hover:underline"
                      href={`/people/${encodeURIComponent(person.id)}`}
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
                    <ActionLink href={`/people/${encodeURIComponent(person.id)}`}>
                      {canManagePeople ? "Manage" : "View"}
                    </ActionLink>
                  </td>
                </SelectableTableRow>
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

function personName(person: Person | undefined): string {
  if (!person) {
    return "selected person";
  }
  return (
    [person.firstName, person.middleName, person.lastName].filter(Boolean).join(" ") ||
    "Unnamed person"
  );
}
