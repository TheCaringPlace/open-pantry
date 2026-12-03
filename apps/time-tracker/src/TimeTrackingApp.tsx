import { useState } from "preact/hooks";
import { BrandLockup, Notice, Button } from "@thecaringplace/open-pantry-ui";
import { MapPin, Settings2 } from "lucide-preact";
import {
  type TimeTrackerSetupResponse,
  timeTrackerSetupResponseSchema,
  type VolunteerLookupResponse,
} from "@thecaringplace/open-pantry-contracts";
import { clockIn, clockOut, initializeTimeTracker, lookupVolunteer } from "./api.js";
import { ShiftCard } from "./components/ShiftCard.js";
import { TrackerSetupForm } from "./components/TrackerSetupForm.js";
import { UserLookupForm } from "./components/UserLookupForm.js";
import { formatLocalDateTime } from "./local-time.js";

const trackerStorageKey = "pantry-time-tracker";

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

export function TimeTrackingApp() {
  const [volunteer, setVolunteer] = useState<VolunteerLookupResponse | null>(null);
  const [tracker, setTracker] = useState(readTrackerConfig());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleLookup(lastName: string, birthday: string) {
    if (!tracker) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setVolunteer(
        await lookupVolunteer({
          facilityId: tracker.facility.id,
          lastName,
          birthday,
          trackerToken: tracker.token,
        }),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to verify those details.");
    } finally {
      setBusy(false);
    }
  }

  async function handleInitialize(facilityId: string, setupCode: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const initialized = await initializeTimeTracker({ facilityId, setupCode });
      localStorage.setItem(trackerStorageKey, JSON.stringify(initialized));
      setTracker(initialized);
      setNotice(`This tracker is set up for ${initialized.facility.name}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to set up this time tracker.");
    } finally {
      setBusy(false);
    }
  }

  async function handleClockIn() {
    if (!volunteer) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { timeEntry, sessionToken } = await clockIn(volunteer.sessionToken);
      setVolunteer((current) =>
        current ? { ...current, currentEntry: timeEntry, sessionToken } : current,
      );
      setNotice("You’re clocked in.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to clock in.");
    } finally {
      setBusy(false);
    }
  }

  async function handleClockOut() {
    if (!volunteer) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { clockedOutAt } = await clockOut(volunteer.sessionToken);
      setVolunteer(null);
      setNotice(`You’re clocked out as of ${formatLocalDateTime(clockedOutAt)}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to clock out.");
    } finally {
      setBusy(false);
    }
  }

  function handleStartOver() {
    setVolunteer(null);
    setError(null);
    setNotice(null);
  }

  function handleReconfigureTracker() {
    if (
      volunteer?.currentEntry &&
      !window.confirm("You are clocked in. Reconfigure this tracker anyway?")
    ) {
      return;
    }
    localStorage.removeItem(trackerStorageKey);
    setTracker(null);
    setVolunteer(null);
    setError(null);
    setNotice(null);
  }

  return (
    <div class="min-h-screen bg-slate-100 text-slate-800">
      <header class="border-b border-slate-200 bg-white">
        <div class="mx-auto flex min-h-20 max-w-5xl items-center px-4 sm:px-6">
          <BrandLockup />
        </div>
      </header>

      <main class="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
        <div class="mb-7">
          <h1 class="mt-1 text-3xl font-bold tracking-tight text-slate-900">Time Tracker</h1>
          {tracker && (
            <div class="mt-2 flex items-center justify-between gap-3">
              <p class="flex items-center gap-2 text-sm font-medium text-slate-600">
                <MapPin aria-hidden="true" size={16} />
                Location: {tracker.facility.name}
              </p>
              <Button variant="text" class="gap-1" onClick={handleReconfigureTracker} type="button">
                <Settings2 aria-hidden="true" size={14} />
                Change location
              </Button>
            </div>
          )}
        </div>

        {error && (
          <div class="mb-5">
            <Notice tone="warning" role="alert">
              {error}
            </Notice>
          </div>
        )}
        {notice && (
          <div class="mb-5">
            <Notice>{notice}</Notice>
          </div>
        )}

        {!tracker ? (
          <TrackerSetupForm
            busy={busy}
            onSetup={(facilityId, code) => void handleInitialize(facilityId, code)}
          />
        ) : volunteer ? (
          <ShiftCard
            busy={busy}
            currentEntry={volunteer.currentEntry}
            displayName={volunteer.displayName}
            onClockIn={() => void handleClockIn()}
            onClockOut={() => void handleClockOut()}
            onStartOver={handleStartOver}
          />
        ) : (
          <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 class="mb-5 text-xl font-semibold text-slate-900">Find your account</h2>
            <UserLookupForm
              busy={busy}
              onLookup={(name, birthday) => void handleLookup(name, birthday)}
            />
          </section>
        )}
      </main>
    </div>
  );
}
