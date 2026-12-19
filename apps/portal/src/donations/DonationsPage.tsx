import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import { useQueryClient } from "@tanstack/preact-query";
import {
  ActionLink,
  ErrorNotice,
  MenuItemLink,
  Notice,
  PrimaryActionLink,
} from "@thecaringplace/open-pantry-ui";
import type { DonationListItem } from "@thecaringplace/open-pantry-contracts";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import { PageHeading } from "../components/PageHeading.js";
import { PagedDataError } from "../components/PagedDataError.js";
import { PaginationControls } from "../components/PaginationControls.js";
import { SearchField } from "../components/SearchField.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { usePagedData } from "../components/usePagedData.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { deleteDonation, listDonationsPage } from "./api.js";
import { formatLocalDate } from "../shared/formatting.js";
import { createCurrencyFormatter } from "../shared/currency.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";
import {
  SelectableTableRow,
  TableSelectionBar,
  TableSelectionCell,
  TableSelectionHeaderCell,
  TableSelectionMenu,
  useTableSelectionDelete,
  useTableSelection,
} from "../components/table-selection.js";

const currencyFormat = createCurrencyFormatter("USD");

export default function DonationsPage({
  campaignId,
  personId,
}: { campaignId?: string; personId?: string } = {}) {
  useRecentItem(campaignId || personId ? null : { type: "page", link: "/fundraising/donations" });
  const { hasPermission } = usePortalAuth();
  const canDeleteDonations = hasPermission("manageFundraising");
  const queryClient = useQueryClient();
  const {
    selectedItems: selectedDonations,
    selectedIds,
    updateSelection,
    updatePageSelection,
    removeSelected,
    clearSelection,
    isPageSelected,
  } = useTableSelection<DonationListItem>();
  const selectionDelete = useTableSelectionDelete({
    selectedItems: selectedDonations,
    removeSelected,
    deleteSelectedItems: (items) =>
      Promise.allSettled(
        items.map(async ({ id }) => {
          await deleteDonation(id);
          return id;
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["donations"] }),
    canDelete: canDeleteDonations,
    singularLabel: "donation",
    pluralLabel: "donations",
  });
  const { fields: filterFields } = useAdvancedFilterFields("donation");
  const typeLabels = Object.fromEntries(
    filterFields
      .find(({ key }) => key === "type")
      ?.options?.map(({ value, label }) => [value, label]) ?? [],
  );
  const loadPage = useCallback(
    (query: Parameters<typeof listDonationsPage>[0]) =>
      listDonationsPage(query, campaignId, personId),
    [campaignId, personId],
  );
  const {
    items: donations,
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
  } = usePagedData<DonationListItem>(["donations", campaignId, personId], loadPage);
  const selectedDonation = selectedDonations.length === 1 ? selectedDonations[0] : undefined;

  function updateDonationSelection(donation: DonationListItem, selected: boolean) {
    updateSelection(donation, selected);
    selectionDelete.clearMessages();
  }

  return (
    <>
      {!campaignId && !personId && (
        <PageHeading
          title="Donations"
          action={
            <PrimaryActionLink href="/fundraising/donations/new">
              <Plus aria-hidden="true" class="mr-2" size={18} />
              Donation
            </PrimaryActionLink>
          }
        />
      )}
      <section
        aria-label={(() => {
          if (campaignId) {
            return "Campaign donations";
          }
          if (personId) {
            return "Person donations";
          }
          return "Donations list";
        })()}
        class="space-y-5"
      >
        {error && <PagedDataError error={error} onRetry={reload} />}
        {selectionDelete.error && <ErrorNotice error={selectionDelete.error} />}
        {selectionDelete.notice && <Notice>{selectionDelete.notice}</Notice>}
        <AdvancedFilters
          searchControl={
            <SearchField
              label="donations"
              onSearchChange={setSearch}
              search={search}
              disabled={loading}
            />
          }
          fields={filterFields.filter((field) => !campaignId || field.key !== "campaignId")}
          filters={filters}
          onApply={setFilters}
          disabled={loading}
        />
        <TableSelectionBar
          count={selectedDonations.length}
          singularLabel="donation"
          pluralLabel="donations"
          onClear={() => {
            clearSelection();
            selectionDelete.clearMessages();
          }}
        >
          {selectedDonations.length > 0 && (
            <TableSelectionMenu
              selectedCount={selectedDonations.length}
              singleItemActions={
                selectedDonation && (
                  <MenuItemLink
                    href={`/fundraising/donations/${encodeURIComponent(selectedDonation.id)}`}
                  >
                    Manage
                  </MenuItemLink>
                )
              }
              canDelete={canDeleteDonations}
              isDeleting={selectionDelete.isPending}
              onDelete={() => void selectionDelete.deleteSelected()}
              disabledDeleteMessage="Fundraising access is required to delete donations."
            />
          )}
        </TableSelectionBar>
        <Table loading={loading}>
          <TableHead>
            <tr>
              <TableSelectionHeaderCell
                label="Select all donations on this page"
                checked={isPageSelected(donations)}
                disabled={loading || donations.length === 0}
                onChange={(selected) => updatePageSelection(donations, selected)}
              />
              <TH>Date</TH>
              <TH>Person</TH>
              {!campaignId && <TH>Campaign</TH>}
              <TH>Type</TH>
              <TH>Amount</TH>
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {loading && donations.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={campaignId ? 5 : 6}>
                  Loading donations…
                </td>
              </tr>
            )}
            {!loading && !error && donations.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={campaignId ? 5 : 6}>
                  {(() => {
                    if (campaignId) {
                      return "No donations have been recorded for this campaign yet.";
                    }
                    if (personId) {
                      return "No donations have been recorded for this person yet.";
                    }
                    return "No donations have been added yet.";
                  })()}
                </td>
              </tr>
            )}
            {donations.length > 0 &&
              donations.map((donation) => (
                <SelectableTableRow
                  selected={selectedIds.has(donation.id)}
                  onSelectionChange={(selected) => updateDonationSelection(donation, selected)}
                  key={donation.id}
                >
                  <TableSelectionCell
                    label={`Select donation from ${donation.personName || "unnamed person"} on ${formatLocalDate(donation.date)}`}
                    checked={selectedIds.has(donation.id)}
                    onChange={(selected) => updateDonationSelection(donation, selected)}
                  />
                  <td class="px-4 py-4 text-sm text-slate-700">{formatLocalDate(donation.date)}</td>
                  <td class="px-4 py-4">
                    <a
                      class="font-semibold text-brand-primary underline-offset-2 hover:underline"
                      href={`/people/${encodeURIComponent(donation.personId)}`}
                    >
                      {donation.personName || "Unnamed person"}
                    </a>
                  </td>
                  {!campaignId && (
                    <td class="px-4 py-4 text-sm text-slate-700">{donation.campaignName || "—"}</td>
                  )}
                  <td class="px-4 py-4 text-sm text-slate-700">
                    {typeLabels[donation.type] ?? donation.type}
                  </td>
                  <td class="px-4 py-4 text-sm text-slate-700">
                    {currencyFormat.format(donation.amount)}
                  </td>
                  <td class="px-4 py-4 text-right">
                    <ActionLink href={`/fundraising/donations/${encodeURIComponent(donation.id)}`}>
                      Manage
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
