#!/bin/sh
set -eu

: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"

psql --set=ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  --set=app_db_password="$APP_DB_PASSWORD" \
  --set=reports_db_password="${REPORT_DB_PASSWORD:-}" <<'SQL'
CREATE ROLE pantry_app LOGIN PASSWORD :'app_db_password';
SELECT format('CREATE ROLE pantry_reports LOGIN NOCREATEDB NOCREATEROLE PASSWORD %L', :'reports_db_password')
WHERE :'reports_db_password' <> '' AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pantry_reports')
\gexec
CREATE DATABASE pantry OWNER pantry_app;
\connect pantry
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pantry_reports') THEN
    GRANT USAGE ON SCHEMA public TO pantry_reports;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO pantry_reports;
    ALTER DEFAULT PRIVILEGES FOR ROLE pantry_app IN SCHEMA public GRANT SELECT ON TABLES TO pantry_reports;
  END IF;
END
$$;
SQL
