import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import { ActionLink, Notice, PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import type { Household } from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { Table } from "../components/Table.js";
import { PageHeading } from "../components/PageHeading.js";
import { SearchField } from "../components/SearchField.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { usePagedData } from "../components/usePagedData.js";
import { listHouseholdsPage } from "./api.js";

export default function HouseholdsPage({ canWriteContent = true }: { canWriteContent?: boolean }) {
  const { fields: filterFields } = useAdvancedFilterFields("household");
  const loadPage = useCallback(
    (query: Parameters<typeof listHouseholdsPage>[0]) => listHouseholdsPage(query),
    [],
  );
  const {
    items: households,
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
  } = usePagedData<Household>(loadPage);

  return (
    <>
      <PageHeading
        title="Households"
        action={
          canWriteContent && (
            <PrimaryActionLink href="/portal/households/new">
              <Plus aria-hidden="true" class="mr-2" size={18} />
              Household
            </PrimaryActionLink>
          )
        }
      />
      <section aria-label="Households list" class="space-y-5">
        {error && (
          <Notice role="alert" tone="warning">
            {error}
          </Notice>
        )}
        <AdvancedFilters
          searchControl={
            <SearchField label="households" onSearchChange={setSearch} search={search} />
          }
          fields={filterFields}
          filters={filters}
          onApply={setFilters}
        />
        <Table>
          <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th class="px-4 py-3 font-semibold">Household</th>
              <th class="px-4 py-3 font-semibold">Members</th>
              <th class="px-4 py-3 font-semibold">Income band</th>
              <th class="px-4 py-3 text-right font-semibold">Manage</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            {loading && households.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={4}>
                  Loading households…
                </td>
              </tr>
            ) : households.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={4}>
                  No households have been added yet.
                </td>
              </tr>
            ) : (
              households.map((household) => (
                <tr class="hover:bg-slate-50" key={household.id}>
                  <td class="px-4 py-4">
                    {canWriteContent ? (
                      <a
                        class="font-semibold text-brand-primary underline-offset-2 hover:underline"
                        href={`/portal/households/${encodeURIComponent(household.id)}`}
                      >
                        {household.displayName}
                      </a>
                    ) : (
                      <div class="font-semibold text-slate-900">{household.displayName}</div>
                    )}
                    {household.homeless && (
                      <div class="text-xs text-slate-500">No fixed residence</div>
                    )}
                  </td>
                  <td class="px-4 py-4 text-slate-700">{household.totalIndividuals}</td>
                  <td class="px-4 py-4 text-slate-700">
                    {household.incomeBand?.label ?? "Unbanded"}
                  </td>
                  <td class="px-4 py-4 text-right">
                    {canWriteContent && (
                      <ActionLink href={`/portal/households/${encodeURIComponent(household.id)}`}>
                        Manage
                      </ActionLink>
                    )}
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
