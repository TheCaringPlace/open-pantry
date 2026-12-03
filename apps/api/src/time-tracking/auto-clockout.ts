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
): () => void {
  let running = false;
  const run = async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      await pool.query(autoClockOutQuery);
    } catch (error) {
      onError(error);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void run(), intervalMs);
  timer.unref();
  void run();
  return () => clearInterval(timer);
}
