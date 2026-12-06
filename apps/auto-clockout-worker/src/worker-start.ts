import { createServer } from "node:http";
import { createPersistence } from "@thecaringplace/open-pantry-persistence";
import { startAutoClockOutWorker } from "./auto-clockout.js";

const lockKey = 1_902_741_623;
const intervalMs = 30_000;
const healthPort = Number(process.env.WORKER_HEALTH_PORT ?? 3001);
const isProduction = process.env.NODE_ENV === "production";
if (!Number.isInteger(healthPort) || healthPort < 1 || healthPort > 65_535) {
  throw new Error("WORKER_HEALTH_PORT must be an integer between 1 and 65535.");
}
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
const lockConnection = await persistence.pool.connect();
const lockResult = await lockConnection.query<{ locked: boolean }>(
  "SELECT pg_try_advisory_lock($1) AS locked",
  [lockKey],
);
if (!lockResult.rows[0]?.locked) {
  lockConnection.release();
  await persistence.close();
  throw new Error("Another auto-clockout worker already owns the processing lock.");
}

let lastErrorAt: string | null = null;
const worker = startAutoClockOutWorker(
  persistence.pool,
  (error) => {
    lastErrorAt = new Date().toISOString();
    process.stderr.write(
      `${JSON.stringify({ level: "error", event: "auto_clockout_failed", error: String(error) })}\n`,
    );
  },
  intervalMs,
);
const healthServer = createServer((request, response) => {
  if (request.url !== "/health/ready") {
    response.writeHead(404).end();
    return;
  }
  const lastSuccessfulRun = worker.lastSuccessfulRun();
  const healthy = Boolean(
    lastSuccessfulRun && Date.now() - lastSuccessfulRun.getTime() < intervalMs * 3,
  );
  response.writeHead(healthy ? 200 : 503, { "content-type": "application/json" });
  response.end(
    JSON.stringify({
      status: healthy ? "ok" : "degraded",
      lastSuccessfulRun: lastSuccessfulRun?.toISOString() ?? null,
      lastErrorAt,
    }),
  );
});

healthServer.listen(healthPort, "0.0.0.0");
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
  await new Promise<void>((resolve, reject) =>
    healthServer.close((error) => (error ? reject(error) : resolve())),
  );
  await lockConnection.query("SELECT pg_advisory_unlock($1)", [lockKey]);
  lockConnection.release();
  await persistence.close();
  process.stdout.write(`${JSON.stringify({ level: "info", event: "auto_clockout_stopped" })}\n`);
};
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
