import { useCallback } from "preact/hooks";
import { Copy, Plus } from "lucide-preact";
import { Button, ErrorNotice, MenuItemLink, Notice } from "@thecaringplace/open-pantry-ui";
import { useQueryClient } from "@tanstack/preact-query";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import { visitListItemSchema, type VisitListItem } from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { DataExportButton } from "../components/DataExportButton.js";
import { TableSortControl } from "../components/TableSort.js";
import { getSchemaExportColumns } from "../shared/table-csv.js";
import { formatVisitStatus } from "../shared/formatting.js";
import { PageHeading } from "../components/PageHeading.js";
import { PagedDataError } from "../components/PagedDataError.js";
import { SearchField } from "../components/SearchField.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { usePagedData } from "../components/usePagedData.js";
import { deleteVisit, listVisits } from "./api.js";
import type { AdvancedFilterField } from "@thecaringplace/open-pantry-ui";
import { usePortalAuth } from "../auth/PortalAuthContext.js";
import {
  SelectableTableRow,
  TableSelectionBar,
  TableSelectionCell,
  TableSelectionHeaderCell,
  TableSelectionMenu,
  useTableSelection,
  useTableSelectionDelete,
} from "../components/table-selection.js";

const visitSortFields: AdvancedFilterField[] = [
  { key: "occurredAt", label: "Visit date", valueType: "datetime" },
  { key: "createdAt", label: "Created date", valueType: "datetime" },
  { key: "clientName", label: "Client" },
  { key: "performedByName", label: "Performed By" },
  { key: "status", label: "Status" },
];
const clientVisitSortFields: AdvancedFilterField[] = [
  { key: "occurredAt", label: "Visit date", valueType: "datetime" },
];

export default function VisitsPage({
  clientId,
  selectedVisitId = null,
  copyingVisit = false,
  savingVisit = false,
  onSelectVisit,
  onCreateVisit,
  onCopyVisit,
}: {
  clientId?: string;
  selectedVisitId?: string | null;
  copyingVisit?: boolean;
  savingVisit?: boolean;
  onSelectVisit?: (visitId: string) => void;
  onCreateVisit?: () => void;
  onCopyVisit?: (visitId: string) => void;
}) {
  const { hasPermission } = usePortalAuth();
  const queryClient = useQueryClient();
  const selection = useTableSelection<VisitListItem>();
  const canManageOperations = hasPermission("manageOperations");
  const canWriteContent = hasPermission("writeContent");
  const { fields: filterFields } = useAdvancedFilterFields("visit");
  const canSelectVisit = clientId && onSelectVisit && !copyingVisit;
  const copyDisabled = copyingVisit || savingVisit;
  const loadPage = useCallback(
    (query: Parameters<typeof listVisits>[0]) =>
      listVisits({ ...query, ...(clientId ? { clientId } : {}) }),
    [clientId],
  );
  const {
    items: visits,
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
    loadAll,
    sorting,
    setSorting,
  } = usePagedData<VisitListItem>(["visits", clientId], loadPage, "", {
    sortBy: "occurredAt",
    sortDirection: "desc",
    sortType: "text",
  });
  const selectionDelete = useTableSelectionDelete({
    selectedItems: selection.selectedItems,
    removeSelected: selection.removeSelected,
    deleteSelectedItems: async (selected) =>
      Promise.allSettled(
        selected.map(async ({ id }) => {
          await deleteVisit(id);
          return id;
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["visits", clientId] }),
    canDelete: canWriteContent,
    singularLabel: "visit",
    pluralLabel: "visits",
    getSingleTarget: (visit) => `visit from ${new Date(visit.occurredAt).toLocaleDateString()}`,
  });
  const selectedVisit =
    selection.selectedItems.length === 1 ? selection.selectedItems[0] : undefined;
  return (
    <>
      {!clientId && (
        <PageHeading
          title="Visits"
          action={
            <DataExportButton
              columns={getSchemaExportColumns<VisitListItem>(visitListItemSchema, filterFields)}
              disabled={loading || visits.length === 0}
              filename="visits"
              loadRows={loadAll}
            />
          }
        />
      )}
      <section aria-label={clientId ? "Client visits list" : "Visits list"} class="space-y-5">
        {clientId && (
          <div class="flex flex-wrap items-center justify-between gap-2">
            {canWriteContent && onCreateVisit && (
              <button
                class="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand-primary px-4 py-2 font-semibold text-white hover:bg-brand-primary/90"
                disabled={copyingVisit}
                onClick={onCreateVisit}
                type="button"
              >
                <Plus aria-hidden="true" size={18} />
                Add visit
              </button>
            )}
            <DataExportButton
              columns={getSchemaExportColumns<VisitListItem>(visitListItemSchema, filterFields)}
              disabled={loading || visits.length === 0}
              filename="visit-history"
              loadRows={loadAll}
            />
          </div>
        )}
        {error && <PagedDataError error={error} onRetry={reload} />}
        {!clientId && selectionDelete.error && <ErrorNotice error={selectionDelete.error} />}
        {!clientId && selectionDelete.notice && <Notice>{selectionDelete.notice}</Notice>}
        {!clientId && (
          <AdvancedFilters
            searchControl={
              <SearchField
                label="visits"
                onSearchChange={setSearch}
                search={search}
                disabled={loading}
                className="min-w-[min(100%,16rem)] flex-1"
              />
            }
            sortControl={
              sorting ? (
                <TableSortControl
                  fields={visitSortFields}
                  sorting={sorting}
                  onChange={setSorting}
                  disabled={loading}
                />
              ) : undefined
            }
            fields={filterFields}
            filters={filters}
            onApply={setFilters}
            disabled={loading}
          />
        )}
        {!clientId && selection.selectedItems.length > 0 && (
          <TableSelectionBar
            count={selection.selectedItems.length}
            singularLabel="visit"
            pluralLabel="visits"
            onClear={() => {
              selection.clearSelection();
              selectionDelete.clearMessages();
            }}
          >
            <TableSelectionMenu
              selectedCount={selection.selectedItems.length}
              singleItemActions={
                selectedVisit ? (
                  <MenuItemLink href={`/portal/visits/${encodeURIComponent(selectedVisit.id)}`}>
                    {canWriteContent ? "Manage" : "View"}
                  </MenuItemLink>
                ) : undefined
              }
              canDelete={canWriteContent}
              isDeleting={selectionDelete.isPending}
              onDelete={() => void selectionDelete.deleteSelected()}
              disabledDeleteMessage="Content write access is required to delete visits."
            />
          </TableSelectionBar>
        )}
        {clientId && sorting && (
          <TableSortControl
            fields={clientVisitSortFields}
            sorting={sorting}
            onChange={setSorting}
            disabled={loading}
          />
        )}
        <Table loading={loading}>
          <TableHead>
            <tr>
              {!clientId && (
                <TableSelectionHeaderCell
                  checked={selection.isPageSelected(visits)}
                  disabled={loading || visits.length === 0}
                  label="Select all visits on this page"
                  onChange={(checked) => selection.updatePageSelection(visits, checked)}
                />
              )}
              <TH>
                {clientId
                  ? "Visit history"
                  : (filterFields.find(({ key }) => key === "occurredAt")?.label ?? "Visit date")}
              </TH>
              {!clientId && (
                <>
                  <TH>{filterFields.find(({ key }) => key === "clientId")?.label ?? "Client"}</TH>
                  <TH>
                    {filterFields.find(({ key }) => key === "performedByVolunteerId")?.label ??
                      "Performed By"}
                  </TH>
                  <TH>
                    {filterFields.find(({ key }) => key === "administrations")?.label ??
                      "Administrations"}
                  </TH>
                  <TH>{filterFields.find(({ key }) => key === "status")?.label ?? "Status"}</TH>
                </>
              )}
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {loading && visits.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={clientId ? 1 : 6}>
                  Loading visits…
                </td>
              </tr>
            )}
            {!loading && !error && visits.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={clientId ? 1 : 6}>
                  {clientId
                    ? "No visits have been recorded for this person yet."
                    : "No visits have been recorded yet."}
                </td>
              </tr>
            )}
            {visits.length > 0 &&
              visits.map((visit) => {
                const cells = clientId ? (
                  <td class="px-4 py-3 font-medium">
                    <div class="flex items-center justify-between gap-2">
                      {onSelectVisit ? (
                        <button
                          aria-pressed={selectedVisitId === visit.id}
                          class={`text-left underline-offset-2 hover:underline ${selectedVisitId === visit.id ? "font-bold text-brand-primary" : "text-brand-primary"}`}
                          disabled={copyingVisit}
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelectVisit(visit.id);
                          }}
                          type="button"
                        >
                          {new Date(visit.occurredAt).toLocaleDateString()}
                        </button>
                      ) : (
                        <a
                          class="text-brand-primary underline-offset-2 hover:underline"
                          href={`/portal/visits/${encodeURIComponent(visit.id)}`}
                        >
                          {new Date(visit.occurredAt).toLocaleDateString()}
                        </a>
                      )}
                      {canWriteContent && onCopyVisit && (
                        <Button
                          aria-disabled={copyDisabled || undefined}
                          aria-label={`Copy visit from ${new Date(visit.occurredAt).toLocaleDateString()}`}
                          class="shrink-0 text-sm aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
                          onClick={(event) => {
                            event.stopPropagation();
                            if (!copyDisabled) {
                              onCopyVisit(visit.id);
                            }
                          }}
                          title="Start a new visit using these details. Nothing is saved until you select Create visit."
                          type="button"
                          variant="primary-outline"
                        >
                          <Copy aria-hidden="true" size={16} />
                          Copy
                        </Button>
                      )}
                    </div>
                  </td>
                ) : (
                  <>
                    <TableSelectionCell
                      checked={selection.selectedIds.has(visit.id)}
                      label={`Select visit from ${new Date(visit.occurredAt).toLocaleDateString()}`}
                      onChange={(checked) => selection.updateSelection(visit, checked)}
                    />
                    <td class="px-4 py-4 font-medium">
                      <a
                        class="text-brand-primary underline-offset-2 hover:underline"
                        href={`/portal/visits/${encodeURIComponent(visit.id)}`}
                      >
                        {new Date(visit.occurredAt).toLocaleString()}
                      </a>
                    </td>
                    <td class="px-4 py-4 text-slate-700">
                      <a
                        class="text-brand-primary underline-offset-2 hover:underline"
                        href={`/portal/people/${encodeURIComponent(visit.clientId)}`}
                      >
                        {visit.clientName}
                      </a>
                    </td>
                    <td class="px-4 py-4 text-slate-700">
                      {visit.performedByName ?? "Unassigned"}
                    </td>
                    <td class="px-4 py-4 text-slate-700">
                      {visit.administrations.length > 0 ? (
                        <ul class="space-y-1">
                          {visit.administrations.map((administration, index) => (
                            <li key={`${administration.serviceId}-${index}`}>
                              {canManageOperations ? (
                                <a
                                  class="text-brand-primary underline-offset-2 hover:underline"
                                  href={`/portal/services/${encodeURIComponent(administration.serviceId)}`}
                                >
                                  {administration.serviceName}
                                </a>
                              ) : (
                                administration.serviceName
                              )}
                              {administration.quantity > 1 && ` × ${administration.quantity}`}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td class="px-4 py-4 text-slate-700">{formatVisitStatus(visit.status)}</td>
                  </>
                );

                return clientId ? (
                  <tr
                    class={`hover:bg-slate-50 ${canSelectVisit ? "cursor-pointer" : ""}`}
                    key={visit.id}
                    onClick={canSelectVisit ? () => onSelectVisit(visit.id) : undefined}
                  >
                    {cells}
                  </tr>
                ) : (
                  <SelectableTableRow
                    key={visit.id}
                    selected={selection.selectedIds.has(visit.id)}
                    onSelectionChange={(selected) => selection.updateSelection(visit, selected)}
                  >
                    {cells}
                  </SelectableTableRow>
                );
              })}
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
