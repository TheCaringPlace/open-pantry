import type { TargetedEvent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { route } from "preact-router";
import {
  donationFieldsSchema,
  type Campaign,
  type Donation,
  type FieldOption,
  type Person,
} from "@thecaringplace/open-pantry-contracts";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { DangerZone } from "../components/DangerZone.js";
import { EntityPicker, type EntitySelection } from "../components/EntityPicker.js";
import { PageHeading } from "../components/PageHeading.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { EntityNotesPanel } from "../notes/EntityNotesPanel.js";
import { listCampaignsPage, getCampaign } from "../campaigns/api.js";
import { listFieldDefinitions } from "../fields/api.js";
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
  const isEditing = donationId !== undefined;
  const [donation, setDonation] = useState<DonationFormValues>(emptyDonation);
  const [loadedDonation, setLoadedDonation] = useState<Donation | null>(null);
  const [personSelection, setPersonSelection] = useState<EntitySelection | null>(null);
  const [campaignSelection, setCampaignSelection] = useState<EntitySelection | null>(null);
  const [typeOptions, setTypeOptions] = useState<FieldOption[]>([]);
  const [loading, setLoading] = useState(isEditing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useRecentItem(
    donationId && loadedDonation?.id === donationId
      ? {
          type: "donation",
          id: loadedDonation.id,
          link: `/portal/donations/${encodeURIComponent(loadedDonation.id)}`,
        }
      : null,
  );

  useEffect(() => {
    let active = true;
    const donationRequest = donationId ? getDonation(donationId) : Promise.resolve(null);
    void Promise.all([donationRequest, listFieldDefinitions("donation")])
      .then(([loaded, fields]) => {
        if (!active) {
          return undefined;
        }
        const options = fields.find(({ key }) => key === "type")?.options ?? [];
        setTypeOptions(options);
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
          setDonation((current) => ({
            ...current,
            type: options[0]?.value ?? "",
          }));
        }
        return undefined;
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Unable to load donation details.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [donationId]);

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
        await updateDonation(donationId, body);
      } else {
        await createDonation(body);
      }
      route("/portal/donations");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save this donation.");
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
      await deleteDonation(donationId);
      route("/portal/donations");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete this donation.");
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
          href="/portal/donations"
        >
          ← All donations
        </a>
        {error && (
          <Notice role="alert" tone="warning">
            {error}
          </Notice>
        )}
        {loading ? (
          <p class="text-slate-500">Loading donation…</p>
        ) : (
          <form class="space-y-5" onSubmit={(event) => void handleSubmit(event)}>
            <EntityPicker<Person>
              label="Person"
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
