import type { Pool } from "pg";

const autoClockOutQuery = `
  UPDATE "timeEntries"
  SET "clockedOutAt" = "autoClockOutAt",
      "loggedTime" = GREATEST(
        0,
        EXTRACT(EPOCH FROM ("autoClockOutAt" - "clockedInAt")) / 3600.0
      ),
      "autoClockOutAt" = NULL,
      "updatedAt" = NOW(),
      "updatedBy" = NULL
  WHERE "clockedOutAt" IS NULL
    AND "autoClockOutAt" IS NOT NULL
    AND "autoClockOutAt" <= NOW()
`;

export function startAutoClockOutWorker(
  pool: Pool,
  onError: (error: unknown) => void,
  intervalMs = 30_000,
): { stop: () => Promise<void>; lastSuccessfulRun: () => Date | null } {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let lastSuccess: Date | null = null;
  let currentRun: Promise<void> | undefined;
  const run = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    currentRun = (async () => {
      try {
        await pool.query(autoClockOutQuery);
        lastSuccess = new Date();
      } catch (error) {
        onError(error);
      }
    })();
    await currentRun;
    currentRun = undefined;
    if (!stopped) {
      timer = setTimeout(() => void run(), intervalMs);
      timer.unref();
    }
  };

  void run();
  return {
    stop: async () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
      }
      await currentRun;
    },
    lastSuccessfulRun: () => lastSuccess,
  };
}
