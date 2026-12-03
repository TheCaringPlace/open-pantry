import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import { ActionLink, Notice, PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import type { AdvancedFilterField } from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import type { ServiceCategory } from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { Table } from "../components/Table.js";
import { PageHeading } from "../components/PageHeading.js";
import { SearchField } from "../components/SearchField.js";
import { usePagedData } from "../components/usePagedData.js";
import { listServiceCategoriesPage } from "./api.js";

const categoryFilterFields: AdvancedFilterField[] = [
  { key: "name", label: "Name" },
  { key: "times", label: "Times" },
  { key: "per", label: "Per" },
  {
    key: "periodUnit",
    label: "Period unit",
    options: [
      { label: "Day", value: "day" },
      { label: "Week", value: "week" },
      { label: "Month", value: "month" },
      { label: "Year", value: "year" },
    ],
  },
  {
    key: "recordBy",
    label: "Record by",
    options: [
      { label: "Client", value: "client" },
      { label: "Household", value: "household" },
    ],
  },
  ...["photoId", "proofOfAddress", "signature"].map((key) => ({
    key: `requirements.${key}`,
    label: `Requirement: ${key === "photoId" ? "Photo ID" : key === "proofOfAddress" ? "Proof of address" : "Signature"}`,
    options: [
      { label: "Required", value: "true" },
      { label: "Not required", value: "false" },
    ],
  })),
  { key: "customFields", label: "Custom fields" },
  { key: "id", label: "Record ID" },
  { key: "createdAt", label: "Created at" },
  { key: "createdBy", label: "Created by" },
  { key: "updatedAt", label: "Updated at" },
  { key: "updatedBy", label: "Updated by" },
];

export default function ServiceCategoriesPage({
  canManageOperations,
}: {
  canManageOperations: boolean;
}) {
  const loadPage = useCallback(
    (query: Parameters<typeof listServiceCategoriesPage>[0]) => listServiceCategoriesPage(query),
    [],
  );
  const {
    items: categories,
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
  } = usePagedData<ServiceCategory>(loadPage);

  return (
    <>
      <PageHeading
        title="Service categories"
        action={
          canManageOperations && (
            <PrimaryActionLink href="/portal/service-categories/new">
              <Plus aria-hidden="true" class="mr-2" size={18} />
              Service category
            </PrimaryActionLink>
          )
        }
      />
      <section aria-label="Service categories list" class="space-y-5">
        {error && (
          <Notice role="alert" tone="warning">
            {error}
          </Notice>
        )}
        <AdvancedFilters
          searchControl={
            <SearchField label="service categories" onSearchChange={setSearch} search={search} />
          }
          fields={categoryFilterFields}
          filters={filters}
          onApply={setFilters}
        />
        <Table>
          <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th class="px-4 py-3 font-semibold">Category</th>
              <th class="px-4 py-3 font-semibold">Record by</th>
              <th class="px-4 py-3 font-semibold">Frequency limit</th>
              <th class="px-4 py-3 text-right font-semibold">Manage</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            {loading && categories.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={4}>
                  Loading service categories…
                </td>
              </tr>
            ) : categories.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={4}>
                  No service categories have been added yet.
                </td>
              </tr>
            ) : (
              categories.map((category) => (
                <tr class="hover:bg-slate-50" key={category.id}>
                  <td class="px-4 py-4 font-semibold">
                    {canManageOperations ? (
                      <a
                        class="text-brand-primary underline-offset-2 hover:underline"
                        href={`/portal/service-categories/${encodeURIComponent(category.id)}`}
                      >
                        {category.name}
                      </a>
                    ) : (
                      <span class="text-slate-900">{category.name}</span>
                    )}
                  </td>
                  <td class="px-4 py-4 text-slate-700">
                    {category.recordBy === "client" ? "Client" : "Household"}
                  </td>
                  <td class="px-4 py-4 text-slate-700">
                    {category.times} {category.times === 1 ? "time" : "times"} per {category.per}{" "}
                    {category.periodUnit}
                    {category.per === 1 ? "" : "s"}
                  </td>
                  <td class="px-4 py-4 text-right">
                    {canManageOperations && (
                      <ActionLink
                        href={`/portal/service-categories/${encodeURIComponent(category.id)}`}
                      >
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
