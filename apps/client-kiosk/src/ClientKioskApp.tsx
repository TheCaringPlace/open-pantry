import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { TargetedEvent } from "preact";
import {
  type ClientKioskLookupResponse,
  type ClientKioskServicesResponse,
  type TimeTrackerFacilityOption,
  type TimeTrackerSetupResponse,
  timeTrackerSetupResponseSchema,
} from "@thecaringplace/open-pantry-contracts";
import {
  BrandLockup,
  Button,
  ErrorContent,
  listenForBadgeScans,
  Notice,
  VisitEntryFields,
  type VisitEntryValues,
} from "@thecaringplace/open-pantry-ui";
import { Clock3, MapPin, Settings2, UserRound } from "lucide-preact";
import {
  completeVisit,
  listFacilities,
  listServices,
  lookupClient,
  setupKiosk,
  startVisit,
} from "./api.js";

const trackerStorageKey = "pantry-client-kiosk";
const clientIdleTimeoutMs = 5 * 60 * 1000;
const completionNoticeMs = 5_000;

function emptyVisitDraft(): VisitEntryValues {
  return { occurredAt: localDateTimeValue(), legacyId: "", customFields: {}, administrations: [] };
}

function readTrackerConfig(): TimeTrackerSetupResponse | null {
  try {
    const stored = localStorage.getItem(trackerStorageKey);
    if (!stored) {
      return null;
    }
    const parsed = timeTrackerSetupResponseSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function localDateTimeValue() {
  const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000);
  return date.toISOString().slice(0, 16);
}

function displayDate(value: string) {
  return new Date(value).toLocaleString();
}

export function ClientKioskApp() {
  const [tracker, setTracker] = useState(readTrackerConfig);
  const [client, setClient] = useState<ClientKioskLookupResponse | null>(null);
  const [services, setServices] = useState<ClientKioskServicesResponse["services"]>([]);
  const [formFields, setFormFields] = useState<ClientKioskServicesResponse["forms"]>({
    visit: [],
    service_administration: [],
  });
  const [facilities, setFacilities] = useState<TimeTrackerFacilityOption[]>([]);
  const [facilitiesLoading, setFacilitiesLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [idleSeconds, setIdleSeconds] = useState<number | null>(null);
  const [showVisitForm, setShowVisitForm] = useState(false);
  const [visitDraft, setVisitDraft] = useState<VisitEntryValues>(emptyVisitDraft);
  const scanRef = useRef<(token: string) => void>(() => undefined);

  const scanBadge = useCallback(
    async (badgeToken: string) => {
      if (!tracker || busy) {
        return;
      }
      setBusy(true);
      setError(null);
      setNotice(null);
      setShowVisitForm(false);
      try {
        const result = await lookupClient({
          facilityId: tracker.facility.id,
          badgeToken,
          trackerToken: tracker.token,
        });
        setClient(result);
      } catch (reason) {
        setError(reason instanceof Error ? reason : "Unable to verify that client badge.");
      } finally {
        setBusy(false);
      }
    },
    [tracker, busy],
  );

  useEffect(() => {
    scanRef.current = (token) => void scanBadge(token);
  }, [scanBadge]);

  useEffect(() => {
    if (!tracker) {
      const request = { active: true };
      void (async () => {
        try {
          const items = await listFacilities();
          if (request.active) {
            setFacilities(items);
          }
        } catch (reason) {
          if (request.active) {
            setError(reason instanceof Error ? reason : "Unable to load locations.");
          }
        } finally {
          if (request.active) {
            setFacilitiesLoading(false);
          }
        }
      })();
      return () => {
        request.active = false;
      };
    }
    const request = { active: true };
    void (async () => {
      try {
        const result = await listServices(tracker.facility.id, tracker.token);
        if (request.active) {
          setServices(result.services);
          setFormFields(result.forms);
        }
      } catch (reason) {
        if (request.active) {
          setError(reason instanceof Error ? reason : "Unable to load visit services.");
        }
      }
    })();
    return () => {
      request.active = false;
    };
  }, [tracker]);

  useEffect(
    () =>
      listenForBadgeScans({
        prefix: "~OP2:",
        onScan: (token) => scanRef.current(token),
        target: document,
      }),
    [],
  );

  useEffect(() => {
    if (!client) {
      setIdleSeconds(null);
      return undefined;
    }
    let deadline = Date.now() + clientIdleTimeoutMs;
    setIdleSeconds(Math.ceil(clientIdleTimeoutMs / 1000));
    const expire = () => {
      setClient(null);
      setShowVisitForm(false);
      setNotice("For privacy, this client session expired. Scan the client badge to continue.");
    };
    let timeout = window.setTimeout(expire, clientIdleTimeoutMs);
    const interval = window.setInterval(() => {
      setIdleSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    }, 1000);
    const reset = () => {
      deadline = Date.now() + clientIdleTimeoutMs;
      window.clearTimeout(timeout);
      timeout = window.setTimeout(expire, clientIdleTimeoutMs);
      setIdleSeconds(Math.ceil(clientIdleTimeoutMs / 1000));
    };
    for (const eventName of ["pointerdown", "keydown", "input"] as const) {
      document.addEventListener(eventName, reset, true);
    }
    return () => {
      window.clearTimeout(timeout);
      window.clearInterval(interval);
      for (const eventName of ["pointerdown", "keydown", "input"] as const) {
        document.removeEventListener(eventName, reset, true);
      }
    };
  }, [client]);

  useEffect(() => {
    if (notice !== "The visit has been completed.") {
      return undefined;
    }
    const timeout = window.setTimeout(() => setNotice(null), completionNoticeMs);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  async function initialize(facilityId: string, setupCode: string) {
    setBusy(true);
    setError(null);
    try {
      const initialized = await setupKiosk({ facilityId, setupCode });
      localStorage.setItem(trackerStorageKey, JSON.stringify(initialized));
      setTracker(initialized);
      setNotice(`This kiosk is set up for ${initialized.facility.name}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to set up this kiosk.");
    } finally {
      setBusy(false);
    }
  }

  async function submitVisit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    if (!client) {
      return;
    }
    const date = new Date(visitDraft.occurredAt);
    if (!Number.isFinite(date.getTime())) {
      setError("Enter a valid visit date and time.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { visit, sessionToken } = await startVisit({
        sessionToken: client.sessionToken,
        occurredAt: date.toISOString(),
        legacyId: visitDraft.legacyId.trim(),
        customFields: visitDraft.customFields,
        administrations: visitDraft.administrations.map((item) => {
          const service = services.find(({ id }) => id === item.serviceId);
          return {
            ...item,
            serviceName: service?.name ?? item.serviceName,
            quantity: item.quantity,
            comments: item.comments ?? "",
            customFields: item.customFields,
          };
        }),
      });
      setClient((current) =>
        current ? { ...current, sessionToken, currentVisit: visit } : current,
      );
      setShowVisitForm(false);
      setNotice("The visit has started. Complete it when the client is ready to leave.");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to start the visit.");
    } finally {
      setBusy(false);
    }
  }

  async function finishVisit() {
    if (!client) {
      return;
    }
    if (!window.confirm("Complete this visit now?")) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await completeVisit(client.sessionToken);
      setClient(null);
      setShowVisitForm(false);
      setNotice("The visit has been completed.");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to complete this visit.");
    } finally {
      setBusy(false);
    }
  }

  function changeLocation() {
    if (client && !window.confirm("A client session is active. Change this location anyway?")) {
      return;
    }
    localStorage.removeItem(trackerStorageKey);
    setTracker(null);
    setClient(null);
    setError(null);
    setNotice(null);
  }

  return (
    <div class="min-h-screen bg-slate-100 text-slate-800">
      <header class="border-b border-slate-200 bg-white">
        <div class="mx-auto flex min-h-20 max-w-5xl items-center px-4 sm:px-6">
          <BrandLockup />
          {tracker && (
            <div class="ml-auto flex items-center gap-2">
              {client && idleSeconds !== null && (
                <span
                  class="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-2 text-sm"
                  role="timer"
                >
                  <Clock3 aria-hidden="true" size={16} /> Back to scan in{" "}
                  {Math.floor(idleSeconds / 60)}:{String(idleSeconds % 60).padStart(2, "0")}
                </span>
              )}
              <details class="relative">
                <summary
                  aria-label="Kiosk settings"
                  class="flex size-11 cursor-pointer list-none items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  <Settings2 aria-hidden="true" size={20} />
                </summary>
                <div class="absolute right-0 top-full z-20 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
                  <h2 class="font-semibold">Kiosk settings</h2>
                  <p class="mt-2 text-sm text-slate-600">
                    Changing the location clears this kiosk’s saved setup.
                  </p>
                  <Button
                    class="mt-4"
                    onClick={changeLocation}
                    size="full"
                    type="button"
                    variant="secondary"
                  >
                    Change location
                  </Button>
                </div>
              </details>
            </div>
          )}
        </div>
      </header>
      <main class="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
        <div class="mb-7">
          <h1 class="text-3xl font-bold tracking-tight text-slate-900">Client Visit Kiosk</h1>
          {tracker && (
            <p class="mt-2 flex items-center gap-2 text-sm font-medium text-slate-600">
              <MapPin aria-hidden="true" size={16} /> Location: {tracker.facility.name}
            </p>
          )}
        </div>
        {error && (
          <div class="mb-5">
            <Notice role="alert" tone="warning">
              <ErrorContent error={error} />
            </Notice>
          </div>
        )}
        {notice && (
          <div class="mb-5">
            <Notice>{notice}</Notice>
          </div>
        )}
        {!tracker && (
          <SetupForm
            busy={busy}
            facilities={facilities}
            loading={facilitiesLoading}
            onSetup={(facilityId, code) => void initialize(facilityId, code)}
          />
        )}
        {tracker && client && (
          <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div class="border-b border-slate-200 bg-slate-50 px-5 py-5 sm:px-7">
              <h2 class="flex items-center gap-3 text-2xl font-bold text-slate-900">
                <UserRound aria-hidden="true" size={28} />
                {client.displayName}
              </h2>
            </div>
            <div class="space-y-5 p-5 sm:p-7">
              {client.currentVisit && (
                <VisitSummary
                  busy={busy}
                  visit={client.currentVisit}
                  onComplete={() => void finishVisit()}
                />
              )}
              {!client.currentVisit && showVisitForm && (
                <form class="space-y-5" onSubmit={(event) => void submitVisit(event)}>
                  <h3 class="text-xl font-semibold">Start a visit</h3>
                  <VisitEntryFields
                    administrationFields={formFields.service_administration}
                    onChange={(patch) => setVisitDraft((current) => ({ ...current, ...patch }))}
                    services={services}
                    value={visitDraft}
                    visitFields={formFields.visit}
                  />
                  <div class="flex flex-col gap-3 sm:flex-row">
                    <Button
                      disabled={busy || services.length === 0}
                      size="full"
                      type="submit"
                      variant="primary"
                    >
                      {busy ? "Starting visit…" : "Start visit"}
                    </Button>
                    <Button
                      disabled={busy}
                      onClick={() => setShowVisitForm(false)}
                      size="full"
                      type="button"
                      variant="secondary"
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
              {!client.currentVisit && !showVisitForm && (
                <>
                  <div class="rounded-xl border border-slate-200 p-4">
                    <p class="font-semibold text-slate-900">Would you like to start a visit?</p>
                    <p class="mt-1 text-sm text-slate-600">
                      Enter the services provided and visit details before starting.
                    </p>
                  </div>
                  <Button
                    disabled={busy}
                    onClick={() => {
                      setVisitDraft(emptyVisitDraft());
                      setShowVisitForm(true);
                    }}
                    size="full"
                    type="button"
                    variant="primary"
                  >
                    Start a visit
                  </Button>
                </>
              )}
              <Button
                disabled={busy}
                onClick={() => {
                  setClient(null);
                  setShowVisitForm(false);
                  setError(null);
                  setNotice(null);
                }}
                size="full"
                type="button"
                variant="secondary"
              >
                Return to badge scan
              </Button>
            </div>
          </section>
        )}
        {tracker && !client && (
          <section class="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-10">
            <h2 class="text-xl font-semibold text-slate-900">Scan your client badge</h2>
            <p class="mt-3 text-slate-600">Use your client badge to start or complete a visit.</p>
            {busy && <output class="mt-4 block">Checking badge…</output>}
          </section>
        )}
      </main>
    </div>
  );
}

function SetupForm({
  busy,
  facilities,
  loading,
  onSetup,
}: {
  busy: boolean;
  facilities: TimeTrackerFacilityOption[];
  loading: boolean;
  onSetup: (facilityId: string, code: string) => void;
}) {
  function submit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const facilityId = data.get("facilityId");
    const setupCode = data.get("setupCode");
    if (typeof facilityId === "string" && typeof setupCode === "string") {
      onSetup(facilityId, setupCode.trim());
    }
  }
  return (
    <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <h2 class="mb-2 text-xl font-semibold text-slate-900">Set up this client kiosk</h2>
      <p class="mb-5 text-sm leading-6 text-slate-600">
        Choose a location and enter the setup code generated by an administrator.
      </p>
      <form autoComplete="off" class="space-y-5" onSubmit={submit}>
        <label class="block space-y-2 font-semibold">
          Location
          <select
            class="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
            disabled={loading || !facilities.length}
            name="facilityId"
            required
          >
            <option value="">{loading ? "Loading locations…" : "Choose a location"}</option>
            {facilities.map((facility) => (
              <option key={facility.id} value={facility.id}>
                {facility.name}
              </option>
            ))}
          </select>
        </label>
        <label class="block space-y-2 font-semibold">
          Setup code
          <input
            class="min-h-12 w-full rounded-lg border border-slate-300 px-3 font-normal"
            autoCapitalize="none"
            autoCorrect="off"
            name="setupCode"
            required
            type="password"
          />
        </label>
        <Button
          disabled={busy || loading || !facilities.length}
          size="full"
          type="submit"
          variant="primary"
        >
          {busy ? "Setting up…" : "Set up kiosk"}
        </Button>
      </form>
    </section>
  );
}

function VisitSummary({
  visit,
  busy,
  onComplete,
}: {
  visit: NonNullable<ClientKioskLookupResponse["currentVisit"]>;
  busy: boolean;
  onComplete: () => void;
}) {
  return (
    <div class="space-y-4">
      <div class="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <p class="font-semibold text-amber-950">This client has a visit in progress</p>
        <p class="mt-1 text-sm text-amber-900">Started {displayDate(visit.occurredAt)}</p>
      </div>
      <ul class="space-y-2">
        {visit.administrations.map((item, index) => (
          <li class="rounded-lg bg-slate-50 p-3" key={`${item.serviceId}-${index}`}>
            <p class="font-medium">
              {item.serviceName} · {item.quantity}
            </p>
            {item.comments && <p class="mt-1 text-sm text-slate-600">{item.comments}</p>}
          </li>
        ))}
      </ul>
      <Button disabled={busy} onClick={onComplete} size="full" type="button" variant="primary">
        {busy ? "Completing…" : "Complete this visit"}
      </Button>
    </div>
  );
}
