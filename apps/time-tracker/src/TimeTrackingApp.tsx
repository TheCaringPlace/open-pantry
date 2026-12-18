import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQueryClient } from "@tanstack/preact-query";
import {
  ErrorContent,
  BrandLockup,
  Button,
  listenForBadgeScans,
  Notice,
} from "@thecaringplace/open-pantry-ui";
import { Clock3, MapPin, Settings2 } from "lucide-preact";
import {
  type TimeTrackerSetupResponse,
  timeTrackerSetupResponseSchema,
  type PersonLookupResponse,
  type VolunteerRegistrationRequest,
} from "@thecaringplace/open-pantry-contracts";
import {
  clockIn,
  clockOut,
  initializeTimeTracker,
  lookupVolunteer,
  lookupVolunteerByBadge,
  registerVolunteer,
} from "./api.js";
import { ShiftCard } from "./components/ShiftCard.js";
import { TrackerSetupForm } from "./components/TrackerSetupForm.js";
import { UserLookupForm } from "./components/UserLookupForm.js";
import { VolunteerRegistrationForm } from "./components/VolunteerRegistrationForm.js";
import { formatLocalDateTime } from "./local-time.js";

const trackerStorageKey = "pantry-time-tracker";
const clockInConfirmationDurationMs = 5_000;
const clockInConfirmation = "You’re clocked in.";
const volunteerIdleTimeoutMs = 60_000;

function formatIdleCountdown(secondsRemaining: number): string {
  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = String(secondsRemaining % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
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

export function TimeTrackingApp() {
  const [volunteer, setVolunteer] = useState<PersonLookupResponse | null>(null);
  const [registering, setRegistering] = useState(false);
  const [tracker, setTracker] = useState(readTrackerConfig());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [idleSecondsRemaining, setIdleSecondsRemaining] = useState<number | null>(null);
  const [scannerDebugInput, setScannerDebugInput] = useState("");
  const queryClient = useQueryClient();
  const lookupVolunteerMutation = useMutation({ mutationFn: lookupVolunteer, gcTime: 0 });
  const registrationMutation = useMutation({ mutationFn: registerVolunteer, gcTime: 0 });
  const lookupBadgeMutation = useMutation({ mutationFn: lookupVolunteerByBadge, gcTime: 0 });
  const lookupBadge = lookupBadgeMutation.mutateAsync;
  const setupMutation = useMutation({ mutationFn: initializeTimeTracker, gcTime: 0 });
  const clockInMutation = useMutation({ mutationFn: clockIn, gcTime: 0 });
  const clockOutMutation = useMutation({ mutationFn: clockOut, gcTime: 0 });
  const badgeLookupRef = useRef<(badgeToken: string) => void>(() => undefined);
  const accountHeadingRef = useRef<HTMLHeadingElement>(null);
  const previousRegistrationModeRef = useRef(registering);
  const registrationPending = registering && busy;
  const scannerDebugEnabled =
    new URLSearchParams(window.location.search).get("scannerDebug") === "1";

  async function handleLookup(lastName: string, birthday: string) {
    if (!tracker) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setVolunteer(
        await lookupVolunteerMutation.mutateAsync({
          facilityId: tracker.facility.id,
          lastName,
          birthday,
          trackerToken: tracker.token,
        }),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to verify those details.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(
    details: Pick<VolunteerRegistrationRequest, "firstName" | "lastName" | "birthday">,
  ) {
    if (!tracker || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const session = await registrationMutation.mutateAsync({
        ...details,
        facilityId: tracker.facility.id,
        trackerToken: tracker.token,
      });
      setVolunteer(session);
      setRegistering(false);
      if (session.currentEntry) {
        setNotice(clockInConfirmation);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to complete volunteer registration.");
    } finally {
      registrationMutation.reset();
      setBusy(false);
    }
  }

  const handleBadgeLookup = useCallback(
    async (badgeToken: string) => {
      if (!tracker || busy || registering) {
        return;
      }
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        setVolunteer(
          await lookupBadge({
            facilityId: tracker.facility.id,
            badgeToken,
            trackerToken: tracker.token,
          }),
        );
      } catch (reason) {
        setError(reason instanceof Error ? reason : "Unable to verify that volunteer badge.");
      } finally {
        setBusy(false);
      }
    },
    [lookupBadge, tracker, busy, registering],
  );

  useEffect(() => {
    badgeLookupRef.current = handleBadgeLookup;
  }, [handleBadgeLookup]);

  useEffect(() => {
    if (previousRegistrationModeRef.current !== registering) {
      accountHeadingRef.current?.focus();
      previousRegistrationModeRef.current = registering;
    }
  }, [registering]);

  useEffect(() => {
    if (notice !== clockInConfirmation) {
      return undefined;
    }
    const timeoutId = window.setTimeout(() => {
      setVolunteer(null);
      setNotice(null);
    }, clockInConfirmationDurationMs);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  useEffect(() => {
    if ((!volunteer && !registering) || registrationPending) {
      setIdleSecondsRemaining(null);
      return undefined;
    }

    const expireLookup = () => {
      setIdleSecondsRemaining(null);
      setVolunteer(null);
      setRegistering(false);
      setError(null);
      setNotice(
        registering
          ? "For privacy, we cleared the registration form after a minute of inactivity."
          : "For privacy, your lookup expired. Scan your badge to continue.",
      );
    };
    let deadline = Date.now() + volunteerIdleTimeoutMs;
    setIdleSecondsRemaining(Math.ceil(volunteerIdleTimeoutMs / 1000));
    let timeoutId = window.setTimeout(expireLookup, volunteerIdleTimeoutMs);
    const intervalId = window.setInterval(() => {
      setIdleSecondsRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    }, 1_000);
    const resetTimeout = () => {
      deadline = Date.now() + volunteerIdleTimeoutMs;
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(expireLookup, volunteerIdleTimeoutMs);
      setIdleSecondsRemaining(Math.ceil(volunteerIdleTimeoutMs / 1000));
    };
    const activityEvents = ["pointerdown", "keydown", "input"] as const;
    for (const eventName of activityEvents) {
      document.addEventListener(eventName, resetTimeout, true);
    }

    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
      for (const eventName of activityEvents) {
        document.removeEventListener(eventName, resetTimeout, true);
      }
    };
  }, [volunteer, registering, registrationPending]);

  useEffect(() => {
    if (!tracker && !scannerDebugEnabled) {
      return undefined;
    }
    return listenForBadgeScans({
      prefix: "~OP1:",
      onScan: (badgeToken) => {
        badgeLookupRef.current(badgeToken);
      },
      target: document,
      ...(scannerDebugEnabled
        ? {
            onKey: (key: string) => {
              const visibleKey = key.length === 1 ? key : `[${key}]`;
              setScannerDebugInput((current) => `${current}${visibleKey}`.slice(-256));
            },
          }
        : {}),
    });
  }, [tracker, scannerDebugEnabled]);

  async function handleInitialize(facilityId: string, setupCode: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const initialized = await setupMutation.mutateAsync({ facilityId, setupCode });
      localStorage.setItem(trackerStorageKey, JSON.stringify(initialized));
      setTracker(initialized);
      setNotice(`This tracker is set up for ${initialized.facility.name}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to set up this time tracker.");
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
      const { timeEntry, sessionToken } = await clockInMutation.mutateAsync(volunteer.sessionToken);
      setVolunteer((current) =>
        current ? { ...current, currentEntry: timeEntry, sessionToken } : current,
      );
      setNotice(clockInConfirmation);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to start your volunteer time.");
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
      const { clockedOutAt } = await clockOutMutation.mutateAsync(volunteer.sessionToken);
      setVolunteer(null);
      queryClient.clear();
      setNotice(`Your volunteer time ended at ${formatLocalDateTime(clockedOutAt)}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to finish your volunteer time.");
    } finally {
      setBusy(false);
    }
  }

  function handleStartOver() {
    setVolunteer(null);
    setError(null);
    setNotice(null);
    lookupVolunteerMutation.reset();
    lookupBadgeMutation.reset();
  }

  function showRegistration(show: boolean) {
    setError(null);
    setNotice(null);
    setRegistering(show);
  }

  function handleReconfigureTracker() {
    if (
      volunteer?.currentEntry &&
      !window.confirm("Your volunteer time is active. Change this location anyway?")
    ) {
      return;
    }
    localStorage.removeItem(trackerStorageKey);
    queryClient.clear();
    setTracker(null);
    setRegistering(false);
    setVolunteer(null);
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
              {(volunteer || registering) &&
                notice !== clockInConfirmation &&
                idleSecondsRemaining !== null && (
                  <div
                    aria-label={`Returning to badge scan in ${formatIdleCountdown(idleSecondsRemaining)}`}
                    class="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700"
                    role="timer"
                  >
                    <Clock3 aria-hidden="true" size={16} />
                    <span class="hidden sm:inline">Back to scan in</span>
                    <span class="tabular-nums">{formatIdleCountdown(idleSecondsRemaining)}</span>
                  </div>
                )}
              <details class="relative">
                <summary
                  aria-label="Kiosk settings"
                  class="flex size-11 cursor-pointer list-none items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                >
                  <Settings2 aria-hidden="true" size={20} />
                  <span class="sr-only">Kiosk settings</span>
                </summary>
                <div class="absolute right-0 top-full z-20 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-lg sm:w-80">
                  <h2 class="font-semibold text-slate-900">Kiosk settings</h2>
                  <p class="mt-2 text-sm leading-5 text-slate-600">
                    Changing the location clears this kiosk’s saved setup. You’ll need to select a
                    location and enter the setup code again before the kiosk can be used.
                  </p>
                  <Button
                    class="mt-4"
                    disabled={registrationPending}
                    onClick={handleReconfigureTracker}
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
          <h1 class="mt-1 text-3xl font-bold tracking-tight text-slate-900">Time Tracker</h1>
          {tracker && (
            <div class="mt-2">
              <p class="flex items-center gap-2 text-sm font-medium text-slate-600">
                <MapPin aria-hidden="true" size={16} />
                Location: {tracker.facility.name}
              </p>
            </div>
          )}
        </div>

        {error && (
          <div class="mb-5">
            <Notice tone="warning" role="alert">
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
          <TrackerSetupForm
            busy={busy}
            onSetup={(facilityId, code) => void handleInitialize(facilityId, code)}
          />
        )}
        {tracker && volunteer && (
          <ShiftCard
            busy={busy}
            currentEntry={volunteer.currentEntry}
            displayName={volunteer.displayName}
            onClockIn={() => void handleClockIn()}
            onClockOut={() => void handleClockOut()}
            onStartOver={handleStartOver}
          />
        )}
        {tracker && !volunteer && (
          <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2
              class="mb-3 text-xl font-semibold text-slate-900"
              ref={accountHeadingRef}
              tabIndex={-1}
            >
              {registering ? "Register to volunteer" : "Find your account"}
            </h2>
            {registering ? (
              <>
                <p class="mb-5 text-sm text-slate-600">
                  If we find your existing record, we’ll clock you in. If you’re new, you’ll start
                  your shift on the next screen.
                </p>
                <VolunteerRegistrationForm
                  busy={busy}
                  onRegister={(details) => void handleRegister(details)}
                  onCancel={() => showRegistration(false)}
                />
              </>
            ) : (
              <>
                <p class="mb-5 text-sm text-slate-600">
                  Scan your volunteer badge, or enter your details below.
                </p>
                <UserLookupForm
                  busy={busy}
                  onLookup={(name, birthday) => void handleLookup(name, birthday)}
                />
                <Button
                  class="mt-4"
                  size="full"
                  type="button"
                  variant="text"
                  disabled={busy}
                  onClick={() => showRegistration(true)}
                >
                  Register to volunteer
                </Button>
              </>
            )}
          </section>
        )}

        {scannerDebugEnabled && (
          <section class="mt-6 rounded-xl border border-slate-200 bg-white p-4">
            <div class="mb-3 flex items-center justify-between gap-3">
              <h2 class="text-base font-semibold text-slate-900">Scanner input debug</h2>
              <Button type="button" variant="text" onClick={() => setScannerDebugInput("")}>
                Clear
              </Button>
            </div>
            <p class="mb-3 text-sm text-slate-600">
              Shows the last 256 keys received by this page. This can include the badge token.
            </p>
            <output class="block min-h-12 break-all rounded-lg bg-slate-100 p-3 font-mono text-sm text-slate-900">
              {scannerDebugInput || "Waiting for keyboard input…"}
            </output>
          </section>
        )}
      </main>
    </div>
  );
}
