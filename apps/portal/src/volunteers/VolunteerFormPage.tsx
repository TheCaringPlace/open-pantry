import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import {
  volunteerCreateSchema,
  type VolunteerCreateInput,
} from "@thecaringplace/open-pantry-contracts";
import {
  getVolunteer,
  createVolunteer,
  updateVolunteer,
  getMyVolunteer,
  updateMyVolunteer,
  type Volunteer,
} from "./api.js";
import { PageHeading } from "../components/PageHeading.js";
import { AdminCard } from "../components/AdminCard.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { VolunteerTimeEntries } from "./VolunteerTimeEntries.js";

const emptyVolunteer: VolunteerCreateInput = {
  firstName: "",
  middleName: "",
  lastName: "",
  birthday: null,
  address1: null,
  address2: null,
  city: null,
  region: null,
  postalCode: null,
  email: null,
  phone: null,
  emergencyContactName: null,
  emergencyContactPhone: null,
  status: "active",
  languages: [],
  customFields: {},
};

type VolunteerTextFieldKey = Exclude<
  keyof VolunteerCreateInput,
  "languages" | "customFields" | "status"
>;

export default function VolunteerFormPage({
  canManageOperations = false,
  canManageUsers = false,
  canReadContent = false,
  canWriteContent = false,
  volunteerId,
  self = false,
}: {
  canManageOperations?: boolean;
  canManageUsers?: boolean;
  canReadContent?: boolean;
  canWriteContent?: boolean;
  volunteerId?: string;
  self?: boolean;
}) {
  const [values, setValues] = useState<VolunteerCreateInput>(emptyVolunteer);
  const [volunteer, setVolunteer] = useState<Volunteer | null>(null);
  const [loading, setLoading] = useState(Boolean(volunteerId) || self);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"profile" | "time-entries">("profile");
  const canViewTimeEntries = Boolean(
    volunteerId && canManageUsers && canReadContent && canWriteContent,
  );

  useEffect(() => {
    setActiveTab("profile");
  }, [volunteerId]);

  useEffect(() => {
    let active = true;
    if (volunteerId || self) {
      void (async () => {
        try {
          const record = self ? await getMyVolunteer() : await getVolunteer(volunteerId!);
          if (!record) {
            throw new Error(
              "Your account is not associated with a volunteer record. Ask an administrator to link it.",
            );
          }
          if (active) {
            setVolunteer(record);
            const {
              id: _id,
              userId: _userId,
              createdBy: _createdBy,
              createdAt: _createdAt,
              updatedBy: _updatedBy,
              updatedAt: _updatedAt,
              birthdayMonth: _month,
              birthdayDay: _day,
              ...profile
            } = record;
            setValues(profile);
          }
        } catch (reason) {
          if (active) {
            setError(reason instanceof Error ? reason.message : "Unable to load volunteer.");
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      })();
    }
    return () => {
      active = false;
    };
  }, [self, volunteerId]);

  function setField<K extends keyof VolunteerCreateInput>(key: K, value: VolunteerCreateInput[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function setTextField(key: VolunteerTextFieldKey, value: string) {
    setValues((current) => ({
      ...current,
      [key]: key === "middleName" ? value : value || null,
    }));
  }

  async function submit(event: JSX.TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const input = volunteerCreateSchema.parse(values);
      const saved = self
        ? await updateMyVolunteer(input)
        : volunteerId
          ? await updateVolunteer(volunteerId, input)
          : await createVolunteer(input);
      if (!self && !volunteerId) {
        window.location.assign(`/portal/volunteers/${encodeURIComponent(saved.id)}`);
      } else {
        setVolunteer(saved);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save volunteer.");
    } finally {
      setBusy(false);
    }
  }

  const textField = (key: VolunteerTextFieldKey, label: string, type = "text") => (
    <label class="block space-y-1.5 text-sm font-medium" key={key}>
      <span>{label}</span>
      <input
        class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
        type={type}
        value={values[key] ?? ""}
        onInput={(event) => setTextField(key, event.currentTarget.value)}
      />
    </label>
  );

  return (
    <>
      <PageHeading
        title={self ? "My volunteer profile" : volunteerId ? "Volunteer details" : "Add volunteer"}
      />
      {!self && (
        <a
          class="text-sm font-semibold text-brand-primary hover:underline"
          href="/portal/volunteers"
        >
          ← All volunteers
        </a>
      )}
      {canViewTimeEntries && (
        <div aria-label="Volunteer sections" class="border-b border-slate-200" role="tablist">
          <Button
            variant="tab"
            aria-controls="volunteer-profile-panel"
            aria-selected={activeTab === "profile"}
            id="volunteer-profile-tab"
            onClick={() => setActiveTab("profile")}
            role="tab"
            type="button"
          >
            Volunteer profile
          </Button>
          <Button
            variant="tab"
            aria-controls="volunteer-time-entries-panel"
            aria-selected={activeTab === "time-entries"}
            id="volunteer-time-entries-tab"
            onClick={() => setActiveTab("time-entries")}
            role="tab"
            type="button"
          >
            Time entries
          </Button>
        </div>
      )}
      <div
        aria-labelledby={canViewTimeEntries ? "volunteer-profile-tab" : undefined}
        class={canViewTimeEntries ? "space-y-6" : ""}
        hidden={canViewTimeEntries && activeTab !== "profile"}
        id={canViewTimeEntries ? "volunteer-profile-panel" : undefined}
        role={canViewTimeEntries ? "tabpanel" : undefined}
      >
        <AdminCard class="max-w-4xl space-y-5">
          {error && (
            <Notice role="alert" tone="warning">
              {error}
            </Notice>
          )}
          {loading ? (
            <output>Loading volunteer…</output>
          ) : (
            <form class="space-y-5" onSubmit={(event) => void submit(event)}>
              <section class="space-y-3">
                <h2 class="text-lg font-semibold">Volunteer details</h2>
                <div class="grid gap-4 sm:grid-cols-3">
                  {textField("firstName", "First name")}
                  {textField("middleName", "Middle name")}
                  {textField("lastName", "Last name")}
                </div>
                <div class="grid gap-4 sm:grid-cols-3">
                  {textField("birthday", "Birthday", "date")}
                  {textField("email", "Email", "email")}
                  {textField("phone", "Phone", "tel")}
                </div>
                {!self && (
                  <label class="block space-y-1.5 text-sm font-medium">
                    <span>Status</span>
                    <select
                      class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                      value={values.status}
                      onChange={(event) => setField("status", event.currentTarget.value)}
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                      <option value="suspended">Suspended</option>
                    </select>
                  </label>
                )}
              </section>
              <section class="space-y-3">
                <h2 class="text-lg font-semibold">Address</h2>
                <div class="grid gap-4 sm:grid-cols-2">
                  {textField("address1", "Street address")}
                  {textField("address2", "Apartment / suite")}
                  {textField("city", "City")}
                  {textField("region", "State / region")}
                  {textField("postalCode", "Postal code")}
                </div>
              </section>
              <section class="space-y-3">
                <h2 class="text-lg font-semibold">Emergency contact</h2>
                <div class="grid gap-4 sm:grid-cols-2">
                  {textField("emergencyContactName", "Name")}
                  {textField("emergencyContactPhone", "Phone", "tel")}
                </div>
              </section>
              <Button variant="primary" disabled={busy}>
                {busy ? "Saving…" : self ? "Save my profile" : "Save volunteer"}
              </Button>
            </form>
          )}
          {volunteer && <AuditMetadata audit={volunteer} />}
        </AdminCard>
      </div>
      {canViewTimeEntries && (
        <div
          aria-labelledby="volunteer-time-entries-tab"
          hidden={activeTab !== "time-entries"}
          id="volunteer-time-entries-panel"
          role="tabpanel"
        >
          {activeTab === "time-entries" && volunteerId && (
            <VolunteerTimeEntries
              canManageOperations={canManageOperations}
              canWriteContent={canWriteContent}
              volunteerId={volunteerId}
            />
          )}
        </div>
      )}
    </>
  );
}
