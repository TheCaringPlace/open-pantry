import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import { ActionLink, Notice, PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import type { PersonListItem } from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { SearchField } from "../components/SearchField.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { usePagedData } from "../components/usePagedData.js";
import { listPeopleByRolePage } from "../people/api.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";

export default function HouseholdPeopleList({ householdId }: { householdId: string }) {
  const { fields: filterFields } = useAdvancedFilterFields("person");
  const loadPage = useCallback(
    (query: Parameters<typeof listPeopleByRolePage>[0]) =>
      listPeopleByRolePage({ ...query, householdId }, "client"),
    [householdId],
  );
  const {
    items: people,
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
  } = usePagedData<PersonListItem>(
    loadPage,
    new URLSearchParams(window.location.search).get("search") ?? "",
  );

  return (
    <>
      <section aria-label="Household people list" class="space-y-5">
        <div class="flex justify-end">
          <PrimaryActionLink
            href={`/portal/people/new?role=client&householdId=${encodeURIComponent(householdId)}`}
          >
            <Plus aria-hidden="true" class="mr-2" size={18} />
            Add person
          </PrimaryActionLink>
        </div>
        {error && (
          <Notice role="alert" tone="warning">
            {error}
          </Notice>
        )}
        <AdvancedFilters
          searchControl={
            <SearchField label="household people" onSearchChange={setSearch} search={search} />
          }
          fields={filterFields}
          filters={filters}
          onApply={setFilters}
        />
        <Table>
          <TableHead>
            <tr>
              <TH>Person</TH>
              <TH>Email / phone</TH>
              <TH class="text-right">Manage</TH>
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {loading && people.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={3}>
                  Loading people…
                </td>
              </tr>
            ) : people.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={3}>
                  No people are assigned to this household yet.
                </td>
              </tr>
            ) : (
              people.map((person) => (
                <tr class="hover:bg-slate-50" key={person.id}>
                  <td class="px-4 py-4">
                    <a
                      class="font-semibold text-brand-primary underline-offset-2 hover:underline"
                      href={`/portal/people/${encodeURIComponent(person.id)}`}
                    >
                      {person.firstName} {person.middleName && `${person.middleName} `}
                      {person.lastName}
                    </a>
                  </td>
                  <td class="px-4 py-4 text-slate-700">
                    <div>{person.email || "—"}</div>
                    <div class="text-xs text-slate-500">{person.phone}</div>
                  </td>
                  <td class="px-4 py-4 text-right">
                    <ActionLink href={`/portal/people/${encodeURIComponent(person.id)}`}>
                      Manage
                    </ActionLink>
                  </td>
                </tr>
              ))
            )}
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
