#!/bin/sh
set -eu

: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"

psql --set=ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  --set=app_db_password="$APP_DB_PASSWORD" <<'SQL'
CREATE ROLE pantry_app LOGIN PASSWORD :'app_db_password';
CREATE DATABASE pantry OWNER pantry_app;
\connect pantry
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
SQL
