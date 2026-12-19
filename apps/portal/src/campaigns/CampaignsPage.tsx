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
import type { Campaign } from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { PageHeading } from "../components/PageHeading.js";
import { PagedDataError } from "../components/PagedDataError.js";
import { SearchField } from "../components/SearchField.js";
import { usePagedData } from "../components/usePagedData.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { deleteCampaign, listCampaignsPage } from "./api.js";
import { formatLocalDate } from "../shared/formatting.js";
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

export default function CampaignsPage() {
  useRecentItem({ type: "page", link: "/fundraising/campaigns" });
  const { hasPermission } = usePortalAuth();
  const canDeleteCampaigns = hasPermission("manageFundraising");
  const queryClient = useQueryClient();
  const {
    selectedItems: selectedCampaigns,
    selectedIds,
    updateSelection,
    updatePageSelection,
    removeSelected,
    clearSelection,
    isPageSelected,
  } = useTableSelection<Campaign>();
  const selectionDelete = useTableSelectionDelete({
    selectedItems: selectedCampaigns,
    removeSelected,
    deleteSelectedItems: (items) =>
      Promise.allSettled(
        items.map(async ({ id }) => {
          await deleteCampaign(id);
          return id;
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["campaigns"] }),
    canDelete: canDeleteCampaigns,
    singularLabel: "campaign",
    pluralLabel: "campaigns",
    getSingleTarget: ({ name }) => `campaign “${name}”`,
  });
  const loadPage = useCallback(
    (query: Parameters<typeof listCampaignsPage>[0]) => listCampaignsPage(query),
    [],
  );
  const {
    items: campaigns,
    hasPrevious,
    hasNext,
    previous,
    next,
    search,
    setSearch,
    page,
    loading,
    error,
    reload,
  } = usePagedData<Campaign>(["campaigns"], loadPage);
  const selectedCampaign = selectedCampaigns.length === 1 ? selectedCampaigns[0] : undefined;

  function updateCampaignSelection(campaign: Campaign, selected: boolean) {
    updateSelection(campaign, selected);
    selectionDelete.clearMessages();
  }

  return (
    <>
      <PageHeading
        title="Campaigns"
        action={
          <PrimaryActionLink href="/fundraising/campaigns/new">
            <Plus aria-hidden="true" class="mr-2" size={18} />
            Campaign
          </PrimaryActionLink>
        }
      />
      <section aria-label="Campaigns list" class="space-y-5">
        {error && <PagedDataError error={error} onRetry={reload} />}
        {selectionDelete.error && <ErrorNotice error={selectionDelete.error} />}
        {selectionDelete.notice && <Notice>{selectionDelete.notice}</Notice>}
        <SearchField
          label="campaigns"
          onSearchChange={setSearch}
          search={search}
          disabled={loading}
        />
        <TableSelectionBar
          count={selectedCampaigns.length}
          singularLabel="campaign"
          pluralLabel="campaigns"
          onClear={() => {
            clearSelection();
            selectionDelete.clearMessages();
          }}
        >
          {selectedCampaigns.length > 0 && (
            <TableSelectionMenu
              selectedCount={selectedCampaigns.length}
              singleItemActions={
                selectedCampaign && (
                  <MenuItemLink
                    href={`/fundraising/campaigns/${encodeURIComponent(selectedCampaign.id)}`}
                  >
                    Manage
                  </MenuItemLink>
                )
              }
              canDelete={canDeleteCampaigns}
              isDeleting={selectionDelete.isPending}
              onDelete={() => void selectionDelete.deleteSelected()}
              disabledDeleteMessage="Fundraising access is required to delete campaigns."
            />
          )}
        </TableSelectionBar>
        <Table loading={loading}>
          <TableHead>
            <tr>
              <TableSelectionHeaderCell
                label="Select all campaigns on this page"
                checked={isPageSelected(campaigns)}
                disabled={loading || campaigns.length === 0}
                onChange={(selected) => updatePageSelection(campaigns, selected)}
              />
              <TH>Campaign</TH>
              <TH>Dates</TH>
              <TH>Target</TH>
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {loading && campaigns.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={4}>
                  Loading campaigns…
                </td>
              </tr>
            )}
            {!loading && !error && campaigns.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={4}>
                  No campaigns have been added yet.
                </td>
              </tr>
            )}
            {campaigns.length > 0 &&
              campaigns.map((campaign) => (
                <SelectableTableRow
                  selected={selectedIds.has(campaign.id)}
                  onSelectionChange={(selected) => updateCampaignSelection(campaign, selected)}
                  key={campaign.id}
                >
                  <TableSelectionCell
                    label={`Select ${campaign.name}`}
                    checked={selectedIds.has(campaign.id)}
                    onChange={(selected) => updateCampaignSelection(campaign, selected)}
                  />
                  <td class="px-4 py-4">
                    <a
                      class="font-semibold text-brand-primary underline-offset-2 hover:underline"
                      href={`/fundraising/campaigns/${encodeURIComponent(campaign.id)}`}
                    >
                      {campaign.name}
                    </a>
                    {campaign.description && (
                      <p class="mt-1 text-sm text-slate-600">{campaign.description}</p>
                    )}
                  </td>
                  <td class="px-4 py-4 text-sm text-slate-700">
                    {campaign.startDate ? formatLocalDate(campaign.startDate) : "—"} –{" "}
                    {campaign.endDate ? formatLocalDate(campaign.endDate) : "—"}
                  </td>
                  <td class="px-4 py-4 text-sm text-slate-700">
                    {campaign.target.toLocaleString()}
                  </td>
                  <td class="px-4 py-4 text-right">
                    <ActionLink href={`/fundraising/campaigns/${encodeURIComponent(campaign.id)}`}>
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
