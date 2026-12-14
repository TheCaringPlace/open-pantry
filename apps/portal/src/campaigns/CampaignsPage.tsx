import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import { ActionLink, PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import type { Campaign } from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { PageHeading } from "../components/PageHeading.js";
import { PagedDataError } from "../components/PagedDataError.js";
import { SearchField } from "../components/SearchField.js";
import { usePagedData } from "../components/usePagedData.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { listCampaignsPage } from "./api.js";

export default function CampaignsPage() {
  useRecentItem({ type: "page", link: "/portal/campaigns" });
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
  return (
    <>
      <PageHeading
        title="Campaigns"
        action={
          <PrimaryActionLink href="/portal/campaigns/new">
            <Plus aria-hidden="true" class="mr-2" size={18} />
            Campaign
          </PrimaryActionLink>
        }
      />
      <section aria-label="Campaigns list" class="space-y-5">
        {error && <PagedDataError error={error} onRetry={reload} />}
        <SearchField
          label="campaigns"
          onSearchChange={setSearch}
          search={search}
          disabled={loading}
        />
        <Table loading={loading}>
          <TableHead>
            <tr>
              <TH>Campaign</TH>
              <TH>Dates</TH>
              <TH>Target</TH>
              <TH class="text-right">Manage</TH>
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
                <tr class="hover:bg-slate-50" key={campaign.id}>
                  <td class="px-4 py-4">
                    <a
                      class="font-semibold text-brand-primary underline-offset-2 hover:underline"
                      href={`/portal/campaigns/${encodeURIComponent(campaign.id)}`}
                    >
                      {campaign.name}
                    </a>
                    {campaign.description && (
                      <p class="mt-1 text-sm text-slate-600">{campaign.description}</p>
                    )}
                  </td>
                  <td class="px-4 py-4 text-sm text-slate-700">
                    {formatDate(campaign.startDate)} – {formatDate(campaign.endDate)}
                  </td>
                  <td class="px-4 py-4 text-sm text-slate-700">
                    {campaign.target.toLocaleString()}
                  </td>
                  <td class="px-4 py-4 text-right">
                    <ActionLink href={`/portal/campaigns/${encodeURIComponent(campaign.id)}`}>
                      Manage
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

function formatDate(value: string | null) {
  if (value === null) {
    return "—";
  }
  return new Date(`${value}T00:00:00`).toLocaleDateString();
}
