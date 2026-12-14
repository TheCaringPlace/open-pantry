import type { TargetedEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { route } from "preact-router";
import { useToast } from "../components/ToastProvider.js";
import { campaignDetailsSchema, type Campaign } from "@thecaringplace/open-pantry-contracts";
import { ErrorContent, Button, Notice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { DangerZone } from "../components/DangerZone.js";
import { PageHeading } from "../components/PageHeading.js";
import { useRecentItem } from "../home/useRecentItem.js";
import DonationsPage from "../donations/DonationsPage.js";
import { EntityNotesPanel } from "../notes/EntityNotesPanel.js";
import { createCampaign, deleteCampaign, getCampaign, updateCampaign } from "./api.js";

type CampaignFormValues = Pick<
  Campaign,
  "name" | "description" | "startDate" | "endDate" | "target"
>;

const emptyCampaign: CampaignFormValues = {
  name: "",
  description: "",
  startDate: null,
  endDate: null,
  target: 0,
};

export default function CampaignFormPage({ campaignId }: { campaignId?: string }) {
  const showToast = useToast();
  const isEditing = campaignId !== undefined;
  const [activeTab, setActiveTab] = useState<"details" | "donations">("details");
  const [campaign, setCampaign] = useState<CampaignFormValues>(emptyCampaign);
  const queryClient = useQueryClient();
  const campaignQuery = useQuery({
    queryKey: ["campaigns", campaignId],
    queryFn: () => getCampaign(campaignId ?? ""),
    enabled: Boolean(campaignId),
  });
  const loadedCampaign = campaignQuery.data ?? null;
  const initializedCampaignIdRef = useRef<string | null>(null);
  const loading = Boolean(campaignId) && campaignQuery.isPending;
  const saveMutation = useMutation({
    mutationFn: async (body: CampaignFormValues) =>
      campaignId ? updateCampaign(campaignId, body) : createCampaign(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: deleteCampaign,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    },
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  useRecentItem(
    campaignId && loadedCampaign?.id === campaignId
      ? {
          type: "campaign",
          id: loadedCampaign.id,
          link: `/portal/campaigns/${encodeURIComponent(loadedCampaign.id)}`,
        }
      : null,
  );

  useEffect(() => {
    if (loadedCampaign && initializedCampaignIdRef.current !== loadedCampaign.id) {
      initializedCampaignIdRef.current = loadedCampaign.id;
      setCampaign(campaignDetailsSchema.parse(loadedCampaign));
    }
  }, [loadedCampaign]);

  function updateField<K extends keyof CampaignFormValues>(key: K, value: CampaignFormValues[K]) {
    setCampaign((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = campaignDetailsSchema.parse(campaign);
      await saveMutation.mutateAsync(body);
      showToast(isEditing ? "Campaign saved." : "Campaign created.");
      route("/portal/campaigns");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save this campaign.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (
      !campaignId ||
      !window.confirm(`Delete ${loadedCampaign?.name ?? campaign.name}? This cannot be undone.`)
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteMutation.mutateAsync(campaignId);
      showToast("Campaign deleted.");
      route("/portal/campaigns");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to delete this campaign.");
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading title={isEditing ? "Edit campaign" : "Add campaign"} />
      {isEditing && loadedCampaign && (
        <div
          aria-label="Campaign sections"
          class="flex gap-2 border-b border-slate-200"
          role="tablist"
        >
          <button
            id="campaign-details-tab"
            aria-controls="campaign-details-panel"
            aria-selected={activeTab === "details"}
            class={`border-b-2 px-4 py-3 text-sm font-semibold ${activeTab === "details" ? "border-brand-primary text-slate-950" : "border-transparent text-slate-600 hover:text-slate-950"}`}
            onClick={() => setActiveTab("details")}
            role="tab"
            type="button"
          >
            Campaign details
          </button>
          <button
            id="campaign-donations-tab"
            aria-controls="campaign-donations-panel"
            aria-selected={activeTab === "donations"}
            class={`border-b-2 px-4 py-3 text-sm font-semibold ${activeTab === "donations" ? "border-brand-primary text-slate-950" : "border-transparent text-slate-600 hover:text-slate-950"}`}
            onClick={() => setActiveTab("donations")}
            role="tab"
            type="button"
          >
            Donations
          </button>
        </div>
      )}
      <section
        aria-labelledby={isEditing ? "campaign-details-tab" : undefined}
        class="space-y-6"
        hidden={isEditing && activeTab !== "details"}
        id={isEditing ? "campaign-details-panel" : undefined}
        role={isEditing ? "tabpanel" : undefined}
      >
        <AdminCard class="max-w-3xl space-y-6">
          <a
            class="text-sm font-semibold text-brand-primary hover:underline"
            href="/portal/campaigns"
          >
            ← All campaigns
          </a>
          {(error || campaignQuery.isError) && (
            <Notice role="alert" tone="warning">
              <ErrorContent
                error={
                  error ??
                  (campaignQuery.error instanceof Error
                    ? campaignQuery.error
                    : "Unable to load this campaign.")
                }
              />
            </Notice>
          )}
          {loading ? (
            <p class="text-slate-500">Loading campaign…</p>
          ) : (
            <form class="space-y-5" onSubmit={(event) => void handleSubmit(event)}>
              <label class="block space-y-1.5">
                <span class="text-sm font-semibold text-slate-700">Name</span>
                <input
                  class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                  onInput={(event) => updateField("name", event.currentTarget.value)}
                  required
                  value={campaign.name}
                />
              </label>
              <label class="block space-y-1.5">
                <span class="text-sm font-semibold text-slate-700">Description</span>
                <textarea
                  class="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2"
                  onInput={(event) => updateField("description", event.currentTarget.value)}
                  value={campaign.description}
                />
              </label>
              <div class="grid gap-4 sm:grid-cols-2">
                <label class="block space-y-1.5">
                  <span class="text-sm font-semibold text-slate-700">Start date</span>
                  <input
                    class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                    onInput={(event) => updateField("startDate", event.currentTarget.value || null)}
                    type="date"
                    value={campaign.startDate ?? ""}
                  />
                </label>
                <label class="block space-y-1.5">
                  <span class="text-sm font-semibold text-slate-700">End date</span>
                  <input
                    class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                    onInput={(event) => updateField("endDate", event.currentTarget.value || null)}
                    type="date"
                    value={campaign.endDate ?? ""}
                  />
                </label>
              </div>
              <label class="block space-y-1.5">
                <span class="text-sm font-semibold text-slate-700">Target</span>
                <input
                  class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                  min="0"
                  onInput={(event) => updateField("target", Number(event.currentTarget.value))}
                  required
                  type="number"
                  value={campaign.target}
                />
              </label>
              <Button variant="primary" disabled={busy} type="submit">
                {(() => {
                  if (busy) {
                    return "Saving…";
                  }
                  if (isEditing) {
                    return "Save changes";
                  }
                  return "Add campaign";
                })()}
              </Button>
            </form>
          )}
        </AdminCard>
        {campaignId && loadedCampaign && (
          <div class="max-w-3xl">
            <AuditMetadata audit={loadedCampaign} />
          </div>
        )}
        {campaignId && loadedCampaign && (
          <EntityNotesPanel entityId={loadedCampaign.id} entityType="campaign" />
        )}
        {campaignId && loadedCampaign && (
          <DangerZone
            buttonLabel="Delete campaign"
            className="mt-6 max-w-3xl"
            description="Deleting a campaign cannot be undone."
            disabled={busy}
            onDelete={() => void handleDelete()}
          />
        )}
      </section>
      {campaignId && loadedCampaign && (
        <section
          aria-labelledby="campaign-donations-tab"
          class="space-y-6"
          hidden={activeTab !== "donations"}
          id="campaign-donations-panel"
          role="tabpanel"
        >
          {activeTab === "donations" && <DonationsPage campaignId={campaignId} />}
        </section>
      )}
    </>
  );
}
