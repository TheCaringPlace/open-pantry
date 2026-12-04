import type { TimeEntry } from "@thecaringplace/open-pantry-contracts";
import { CircleCheck, Clock3, LogIn, LogOut, Search, UserRound } from "lucide-preact";
import { formatLocalDateTime } from "../local-time.js";
import { Button } from "@thecaringplace/open-pantry-ui";

export function ShiftCard({
  busy,
  currentEntry,
  displayName,
  onClockIn,
  onClockOut,
  onStartOver,
}: {
  busy: boolean;
  currentEntry: TimeEntry | null;
  displayName: string;
  onClockIn: () => void;
  onClockOut: () => void;
  onStartOver: () => void;
}) {
  return (
    <section
      aria-labelledby="shift-heading"
      class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div class="border-b border-slate-200 bg-slate-50 px-5 py-5 sm:px-7">
        <h2 class="flex items-center gap-3 text-2xl font-bold text-slate-900" id="shift-heading">
          <UserRound aria-hidden="true" class="shrink-0 text-slate-600" size={28} />
          {displayName}
        </h2>
      </div>

      <div class="space-y-6 p-5 sm:p-7">
        {currentEntry ? (
          <>
            <div class="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <CircleCheck aria-hidden="true" class="mt-0.5 shrink-0 text-emerald-700" size={20} />
              <div>
                <p class="font-semibold text-emerald-950">Your volunteer time is active</p>
                <p class="mt-1 text-sm text-emerald-900">
                  Started {formatLocalDateTime(currentEntry.clockedInAt)}
                </p>
                {currentEntry.autoClockOutAt && (
                  <p class="mt-1 text-sm text-emerald-900">
                    Scheduled end: {formatLocalDateTime(currentEntry.autoClockOutAt)}
                  </p>
                )}
              </div>
            </div>
            <Button
              variant="primary"
              size="full"
              disabled={busy}
              onClick={onClockOut}
              type="button"
            >
              <LogOut aria-hidden="true" class="mr-2" size={18} />
              {busy ? "Finishing…" : "Finish volunteering"}
            </Button>
          </>
        ) : (
          <>
            <div class="rounded-xl border border-slate-200 p-4">
              <p class="flex items-center gap-2 font-semibold text-slate-900">
                <Clock3 aria-hidden="true" size={18} />
                Ready to start volunteering?
              </p>
              <p class="mt-1 text-sm leading-6 text-slate-600">
                Your volunteer time ends when you finish volunteering. If it’s still active at
                closing time, we’ll end it automatically.
              </p>
            </div>
            <Button variant="primary" size="full" disabled={busy} onClick={onClockIn} type="button">
              <LogIn aria-hidden="true" class="mr-2" size={18} />
              {busy ? "Starting…" : "Start volunteering"}
            </Button>
          </>
        )}

        <Button variant="secondary" size="full" disabled={busy} onClick={onStartOver} type="button">
          <Search aria-hidden="true" class="mr-2" size={16} />
          Look up another account
        </Button>
      </div>
    </section>
  );
}
