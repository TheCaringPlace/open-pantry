import type { TargetedEvent } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { route } from "preact-router";
import { useToast } from "../components/ToastProvider.js";
import {
  donationFieldsSchema,
  type Campaign,
  type Donation,
  type Person,
} from "@thecaringplace/open-pantry-contracts";
import { Button, ErrorNotice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { DangerZone } from "../components/DangerZone.js";
import { EntityPicker, type EntitySelection } from "../components/EntityPicker.js";
import { PageHeading } from "../components/PageHeading.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { EntityNotesPanel } from "../notes/EntityNotesPanel.js";
import { listCampaignsPage, getCampaign } from "../campaigns/api.js";
import { useFormFields } from "../fields/useFormFields.js";
import { getPerson, listPeoplePage } from "../people/api.js";
import { createDonation, deleteDonation, getDonation, updateDonation } from "./api.js";

type DonationFormValues = Pick<Donation, "personId" | "campaignId" | "date" | "amount" | "type">;
const emptyDonation: DonationFormValues = {
  personId: "",
  campaignId: null,
  date: "",
  amount: 0,
  type: "",
};

export default function DonationFormPage({ donationId }: { donationId?: string }) {
  const showToast = useToast();
  const isEditing = donationId !== undefined;
  const initialPersonId = isEditing
    ? null
    : new URLSearchParams(window.location.search).get("personId");
  const [donation, setDonation] = useState<DonationFormValues>(() => ({
    ...emptyDonation,
    personId: initialPersonId ?? "",
  }));
  const [loadedDonation, setLoadedDonation] = useState<Donation | null>(null);
  const [personSelection, setPersonSelection] = useState<EntitySelection | null>(() =>
    initialPersonId ? { id: initialPersonId, label: "Loading person…" } : null,
  );
  const [campaignSelection, setCampaignSelection] = useState<EntitySelection | null>(null);
  const [loading, setLoading] = useState(isEditing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const {
    fields: donationFields,
    loading: fieldsLoading,
    error: fieldsError,
  } = useFormFields("donation");
  const queryClient = useQueryClient();
  const donationQuery = useQuery({
    queryKey: ["donations", donationId],
    queryFn: () => getDonation(donationId ?? ""),
    enabled: Boolean(donationId),
  });
  const initializedForRef = useRef<string | null>(null);
  const saveMutation = useMutation({
    mutationFn: async ({ id, body }: { id?: string; body: DonationFormValues }) =>
      id ? updateDonation(id, body) : createDonation(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["donations"] });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: deleteDonation,
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ["donations"] }),
  });
  useRecentItem(
    donationId && loadedDonation?.id === donationId
      ? {
          type: "donation",
          id: loadedDonation.id,
          link: `/fundraising/donations/${encodeURIComponent(loadedDonation.id)}`,
        }
      : null,
  );

  const typeOptions = useMemo(
    () => donationFields.find(({ key }) => key === "type")?.options ?? [],
    [donationFields],
  );
  useEffect(() => {
    const key = donationId ?? "new";
    if (
      initializedForRef.current === key ||
      fieldsLoading ||
      (donationId && donationQuery.isLoading)
    ) {
      return;
    }
    if (fieldsError || donationQuery.isError) {
      setError(
        fieldsError ??
          (donationQuery.error instanceof Error
            ? donationQuery.error
            : "Unable to load donation details."),
      );
      setLoading(false);
      initializedForRef.current = key;
    } else {
      const loaded = donationQuery.data;
      initializedForRef.current = key;
      if (loaded) {
        setLoadedDonation(loaded);
        setDonation(
          donationFieldsSchema.parse({
            personId: loaded.personId,
            campaignId: loaded.campaignId,
            date: loaded.date,
            amount: loaded.amount,
            type: loaded.type,
          }),
        );
        setPersonSelection({ id: loaded.personId, label: "Loading person…" });
        setCampaignSelection(
          loaded.campaignId ? { id: loaded.campaignId, label: "Loading campaign…" } : null,
        );
      } else {
        setDonation((current) => ({ ...current, type: typeOptions[0]?.value ?? "" }));
      }
      setLoading(false);
    }
  }, [
    donationId,
    donationQuery.data,
    donationQuery.error,
    donationQuery.isError,
    donationQuery.isLoading,
    fieldsError,
    fieldsLoading,
    typeOptions,
  ]);

  function updateField<K extends keyof DonationFormValues>(key: K, value: DonationFormValues[K]) {
    setDonation((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = donationFieldsSchema.parse(donation);
      if (donationId) {
        await saveMutation.mutateAsync({ id: donationId, body });
      } else {
        await saveMutation.mutateAsync({ body });
      }
      showToast(isEditing ? "Donation saved." : "Donation created.");
      route("/fundraising/donations");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save this donation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!donationId || !window.confirm("Delete this donation? This cannot be undone.")) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteMutation.mutateAsync(donationId);
      showToast("Donation deleted.");
      route("/fundraising/donations");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to delete this donation.");
      setBusy(false);
    }
  }

  const selectedTypeUnavailable =
    donation.type && !typeOptions.some(({ value }) => value === donation.type);
  return (
    <>
      <PageHeading title={isEditing ? "Edit donation" : "Add donation"} />
      <AdminCard class="max-w-3xl space-y-6">
        <a
          class="text-sm font-semibold text-brand-primary hover:underline"
          href="/fundraising/donations"
        >
          ← All donations
        </a>
        {error && <ErrorNotice error={error} />}
        {loading ? (
          <p class="text-slate-500">Loading donation…</p>
        ) : (
          <form class="space-y-5" onSubmit={(event) => void handleSubmit(event)}>
            <EntityPicker<Person>
              label="Person"
              queryKey={["people", "donors"]}
              loadPage={(query) => listPeoplePage({ ...query, role: "donor" })}
              loadById={getPerson}
              getId={(person) => person.id}
              getLabel={(person) =>
                [person.firstName, person.middleName, person.lastName].filter(Boolean).join(" ") ||
                "Unnamed person"
              }
              required
              selected={personSelection}
              onSelect={(person) => {
                updateField("personId", person.id);
                setPersonSelection({
                  id: person.id,
                  label:
                    [person.firstName, person.middleName, person.lastName]
                      .filter(Boolean)
                      .join(" ") || "Unnamed person",
                });
              }}
            />
            <EntityPicker<Campaign>
              label="Campaign (optional)"
              queryKey={["campaigns"]}
              loadPage={listCampaignsPage}
              loadById={getCampaign}
              getId={(campaign) => campaign.id}
              getLabel={(campaign) => campaign.name}
              selected={campaignSelection}
              onSelect={(campaign) => {
                updateField("campaignId", campaign.id);
                setCampaignSelection({ id: campaign.id, label: campaign.name });
              }}
              onClear={() => {
                updateField("campaignId", null);
                setCampaignSelection(null);
              }}
              emptyMessage="No campaigns found."
            />
            <label class="block space-y-1.5">
              <span class="text-sm font-semibold text-slate-700">Date</span>
              <input
                class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                onInput={(event) => updateField("date", event.currentTarget.value)}
                required
                type="date"
                value={donation.date}
              />
            </label>
            <label class="block space-y-1.5">
              <span class="text-sm font-semibold text-slate-700">Amount</span>
              <input
                class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                min="0"
                onInput={(event) => updateField("amount", Number(event.currentTarget.value))}
                required
                step="0.01"
                type="number"
                value={donation.amount}
              />
            </label>
            <label class="block space-y-1.5">
              <span class="text-sm font-semibold text-slate-700">Type</span>
              <select
                class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                onChange={(event) => updateField("type", event.currentTarget.value)}
                required
                value={donation.type}
              >
                <option value="">Select a type</option>
                {typeOptions.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
                {selectedTypeUnavailable && (
                  <option disabled value={donation.type}>
                    {donation.type} (no longer configured)
                  </option>
                )}
              </select>
            </label>
            {typeOptions.length === 0 && (
              <p class="text-sm text-amber-800">
                No donation types are configured. Add options to the Type field under Donation in
                Fields.
              </p>
            )}
            <Button variant="primary" disabled={busy} type="submit">
              {(() => {
                if (busy) {
                  return "Saving…";
                }
                if (isEditing) {
                  return "Save changes";
                }
                return "Add donation";
              })()}
            </Button>
          </form>
        )}
      </AdminCard>
      {donationId && loadedDonation && (
        <div class="max-w-3xl">
          <AuditMetadata audit={loadedDonation} />
        </div>
      )}
      {donationId && loadedDonation && (
        <EntityNotesPanel entityId={loadedDonation.id} entityType="donation" />
      )}
      {donationId && loadedDonation && (
        <div class="max-w-3xl">
          <DangerZone
            buttonLabel="Delete donation"
            className="mt-6"
            description="Deleting a donation cannot be undone."
            disabled={busy}
            onDelete={() => void handleDelete()}
          />
        </div>
      )}
    </>
  );
}
