import { randomBytes } from "node:crypto";
import { chmod, access, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const envPath = new URL(".env", root);
const examplePath = new URL(".env.example", root);

try {
  await access(envPath);
  console.error(".env already exists; refusing to overwrite it.");
  process.exit(1);
} catch {}

let env = await readFile(examplePath, "utf8");
const generated = {
  POSTGRES_PASSWORD: randomBytes(32).toString("hex"),
  APP_DB_PASSWORD: randomBytes(32).toString("hex"),
  REPORT_DB_PASSWORD: randomBytes(32).toString("hex"),
  BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
  TIME_TRACKER_TOKEN_SECRET: randomBytes(32).toString("hex"),
  BADGE_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  BOOTSTRAP_ADMIN_PASSWORD: randomBytes(24).toString("base64url"),
};
for (const [key, value] of Object.entries(generated)) {
  env = env.replace(new RegExp(`^${key}=.*$`, "m"), `${key}=${value}`);
}
env = env.replace(
  "DATABASE_URL=postgres://pantry_app:CHANGE_ME@127.0.0.1:5433/pantry",
  `DATABASE_URL=postgres://pantry_app:${generated.APP_DB_PASSWORD}@127.0.0.1:5433/pantry`,
);
env = env.replace(
  "REPORT_DATABASE_URL=postgres://pantry_reports:CHANGE_ME@127.0.0.1:5433/pantry",
  `REPORT_DATABASE_URL=postgres://pantry_reports:${generated.REPORT_DB_PASSWORD}@127.0.0.1:5433/pantry`,
);
await writeFile(envPath, env, { mode: 0o600, flag: "wx" });
await chmod(envPath, 0o600);
console.log(
  "Created .env with random app and database secrets (mode 0600). Review the public app URL, bootstrap admin email, and optional SMTP settings before deployment.",
);
