import { createPersistence } from "@thecaringplace/open-pantry-persistence";
import { startAutoClockOutWorker } from "./auto-clockout.js";

const lockKey = 1_902_741_623;
const intervalMs = 5 * 60_000;
const isProduction = process.env.NODE_ENV === "production";
let databaseUrl = isProduction
  ? process.env.DATABASE_URL
  : process.env.DEV_DATABASE_URL || process.env.DATABASE_URL;

if (!isProduction && !process.env.DEV_DATABASE_URL?.trim() && databaseUrl) {
  const url = new URL(databaseUrl);
  if (url.hostname === "postgres" && url.port === "5432") {
    url.hostname = "127.0.0.1";
    url.port = "5433";
    databaseUrl = url.toString();
  }
}

if (!databaseUrl?.trim()) {
  throw new Error("DATABASE_URL or DEV_DATABASE_URL is required for the auto-clockout worker.");
}

const persistence = createPersistence(databaseUrl);
const workerLock = await persistence.timeEntryRepository.acquireWorkerLock(lockKey);
if (!workerLock) {
  await persistence.close();
  throw new Error("Another auto-clockout worker already owns the processing lock.");
}

const worker = startAutoClockOutWorker(
  () => persistence.timeEntryRepository.processDueEntries(),
  (error) => {
    process.stderr.write(
      `${JSON.stringify({ level: "error", event: "auto_clockout_failed", error: String(error) })}\n`,
    );
  },
  intervalMs,
);
process.stdout.write(
  `${JSON.stringify({ level: "info", event: "auto_clockout_started", intervalMs })}\n`,
);

let shuttingDown = false;
const shutdown = async () => {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  await worker.stop();
  await workerLock.release();
  await persistence.close();
  process.stdout.write(`${JSON.stringify({ level: "info", event: "auto_clockout_stopped" })}\n`);
};
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
