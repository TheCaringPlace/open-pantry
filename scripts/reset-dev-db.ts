import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";

if (config.isProduction) {
  throw new Error("Refusing to reset a database while NODE_ENV=production.");
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const composeArgs = ["compose", "-f", "compose.yaml", "-f", "compose.dev.yaml"];

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit" });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run("pnpm", ["--filter", "@thecaringplace/open-pantry-persistence", "build"]);
run("docker", [...composeArgs, "up", "-d", "--wait", "postgres"]);
run("docker", [
  ...composeArgs,
  "exec",
  "-T",
  "postgres",
  "sh",
  "-eu",
  "-c",
  // The shell (not this process) expands the variables, so the report password uses an
  // escaped default that stays empty when the operator's environment lacks it; the SQL
  // below then skips creating the role.
  `psql -U postgres -d postgres -v ON_ERROR_STOP=1 -v app_db_password="$APP_DB_PASSWORD" -v reports_db_password="\${REPORT_DB_PASSWORD:-}" <<'SQL'
SELECT format('CREATE ROLE pantry_app LOGIN PASSWORD %L', :'app_db_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pantry_app')
\\gexec
SELECT format('ALTER ROLE pantry_app WITH LOGIN PASSWORD %L', :'app_db_password')
\\gexec
SELECT format('CREATE ROLE pantry_reports LOGIN NOCREATEDB NOCREATEROLE PASSWORD %L', :'reports_db_password')
WHERE :'reports_db_password' <> '' AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pantry_reports')
\\gexec
SELECT format('ALTER ROLE pantry_reports WITH LOGIN NOCREATEDB NOCREATEROLE PASSWORD %L', :'reports_db_password')
WHERE :'reports_db_password' <> '' AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pantry_reports')
\\gexec
SQL`,
]);
run("docker", [
  ...composeArgs,
  "exec",
  "-T",
  "postgres",
  "psql",
  "-U",
  "postgres",
  "-d",
  "postgres",
  "-v",
  "ON_ERROR_STOP=1",
  "-c",
  "DROP DATABASE IF EXISTS pantry WITH (FORCE)",
  "-c",
  "CREATE DATABASE pantry OWNER pantry_app",
]);
run(process.execPath, [
  "--env-file=.env",
  "--import",
  "tsx",
  "apps/portal-api/src/rebuild-database.ts",
]);
run("docker", [
  ...composeArgs,
  "exec",
  "-T",
  "postgres",
  "sh",
  "-eu",
  "-c",
  `psql -U postgres -d pantry -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pantry_reports') THEN
    GRANT USAGE ON SCHEMA public TO pantry_reports;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO pantry_reports;
    ALTER DEFAULT PRIVILEGES FOR ROLE pantry_app IN SCHEMA public GRANT SELECT ON TABLES TO pantry_reports;
  END IF;
END
$$;
SQL`,
]);
