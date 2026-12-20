---
title: Environment variables
---

# Environment variables

This catalog covers environment variables used by the Portal, Time Tracker, one-shot initializer, auto-clockout worker, development tools, and Compose. `.env.example` is the starting template. The services parse runtime values through the shared Zod schema in `packages/api-common/src/config.ts`.

## Service runtime and development

| Variable                   | Default / validation                                                    | Purpose and notes                                                                                                                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                 | `development`; `development`, `test`, or `production`                   | Selects development/production behavior. Compose production services set `production`; `compose.local.yaml` overrides the app and worker services to `development`.                                                     |
| `SERVICE_ROLE`             | `portal`; `portal`, `tracker`, `init`, or `worker`                      | Selects role-specific secret validation and identifies the process composition. Compose sets the appropriate role.                                                                                                      |
| `PORT`                     | `3000`; integer 1–65535                                                 | Fastify listen port. The Portal and Tracker containers use `3000`; host-based development uses `3000` for Portal and `3001` for Tracker.                                                                                |
| `LOG_LEVEL`                | `info`; `fatal`, `error`, `warn`, `info`, `debug`, `trace`, or `silent` | Fastify log verbosity. Compose sets `info`.                                                                                                                                                                             |
| `CI`                       | `false`; boolean string                                                 | Playwright uses this to decide whether it may reuse an existing web server. Intended for tests/CI, not deployment.                                                                                                      |
| `DISABLE_RATE_LIMITING`    | `false`; boolean string                                                 | Disables request rate limits for both APIs, including the Portal sign-in limits. Set to `true` only when needed; disabling limits can expose the services to abuse. Compose passes this to the Portal and Time Tracker. |
| `SETTINGS_DIRECTORY`       | `<workspace root>/.local/settings` in development; unset in production  | Initializer only. Directory of legacy JSON settings to import into PostgreSQL. Compose points it at the read-only `app_settings` volume.                                                                                |
| `ATTACHMENTS_DIRECTORY`    | `<workspace root>/.local/attachments`                                   | Portal storage for uploaded files. Compose uses `/var/lib/pantry/attachments` on the `attachment_data` volume.                                                                                                          |
| `PORTAL_STATIC_DIRECTORY`  | `<workspace root>/apps/portal/dist`                                     | Directory containing the built Portal frontend. Compose uses `/workspace/static/portal`.                                                                                                                                |
| `TRACKER_STATIC_DIRECTORY` | `<workspace root>/apps/time-tracker/dist`                               | Directory containing the built Time Tracker frontend. Compose uses `/workspace/static/time-tracker`.                                                                                                                    |

The initializer needs database, Better Auth, and bootstrap-admin configuration. The Portal needs database access, the Better Auth and Time Tracker secrets, and the badge encryption key. Tracker needs database access and `TIME_TRACKER_TOKEN_SECRET`; it does not receive `BETTER_AUTH_SECRET`, `BADGE_ENCRYPTION_KEY`, or SMTP settings. The worker needs only database access. Local `pnpm dev` runs the initializer once before starting the Portal and Tracker development servers, which both read settings from PostgreSQL.

## App URLs, database, and authentication

| Variable                    | Default / requirement                                                                                                    | Purpose and notes                                                                                                                                                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_APP_URL`            | Runtime production fallback `https://pantry.example.org`; Compose supplies `https://pantry.thecaringplace.info` if unset | Portal origin used by Better Auth in production. Set it to the exact HTTPS address staff open, including a port if nonstandard, with no path or trailing slash.                                                                                                                 |
| `DEV_PUBLIC_APP_URL`        | `http://localhost:5173`                                                                                                  | Better Auth origin outside production. `compose.local.yaml` sets `http://localhost:8080`.                                                                                                                                                                                       |
| `DATABASE_URL`              | No API default; required unless `DEV_DATABASE_URL` is set                                                                | Database connection. Compose sets the in-network PostgreSQL URL. For host development, `.env.example` points to `127.0.0.1:5433`.                                                                                                                                               |
| `DEV_DATABASE_URL`          | Unset                                                                                                                    | Optional development-only connection override. If unset, development uses `DATABASE_URL`; Compose hostnames `postgres:5432` are rewritten to `127.0.0.1:5433` for host-based development.                                                                                       |
| `DEV_TRUSTED_ORIGINS`       | `http://localhost:5173,http://localhost:5175`                                                                            | Comma-separated browser origins trusted by Better Auth outside production.                                                                                                                                                                                                      |
| `BETTER_AUTH_SECRET`        | Unset outside production; at least 32 characters in production for `portal` and `init` roles                             | Better Auth session/token secret. `pnpm secrets:init` generates it. Only the initializer and Portal receive it. Keep stable and private; rotating it invalidates sessions.                                                                                                      |
| `TIME_TRACKER_TOKEN_SECRET` | Unset outside production; at least 32 characters in production for `portal` and `tracker` roles                          | Dedicated key used to sign Time Tracker setup and session credentials. `pnpm secrets:init` independently generates it. The Portal and Tracker receive it; it must not be derived from or replaced by `BETTER_AUTH_SECRET`. Keep stable; rotation invalidates kiosk credentials. |
| `BADGE_ENCRYPTION_KEY`      | Required for the production `portal` role and for issuing or reprinting badges in development; 64 hexadecimal characters | Portal-only key for encrypting client and volunteer barcode values. `pnpm secrets:init` generates it. Keep it private, stable, and backed up separately from the database. Changing it prevents reprinting previously issued badges.                                            |
| `BOOTSTRAP_ADMIN_EMAIL`     | No API default; required by Compose                                                                                      | Email for the first administrator, created only for an empty authentication database. The sample value is `admin@pantry.example.org`; change it before deployment. Used by the initializer.                                                                                     |
| `BOOTSTRAP_ADMIN_PASSWORD`  | No API default; required by Compose                                                                                      | Password for the initial administrator. `pnpm secrets:init` generates it. Used by the initializer.                                                                                                                                                                              |

## HUD income bands

Set `HUD_API_TOKEN` in the Portal server environment (or in `.env` for Compose) to enable HUD sync on the Income Bands page. Create a [HUD USER token](https://www.huduser.gov/portal/dataset/fmr-api.html) with access to the Income Limits and Fair Market Rents APIs. The Portal uses the Fair Market Rents API to list regions. The token is optional; without it, administrators can still manage income bands manually and previously saved bands stay in effect.

## SMTP email

The bootstrap administrator can sign in without outgoing mail. Creating additional Portal accounts and sending password resets requires SMTP. Leave all SMTP values empty to disable outbound email. Supplying any host, sender, or authentication value requires both `SMTP_HOST` and `SMTP_FROM_EMAIL`; username/password must be paired. Compose passes these values to the Portal only.

| Variable           | Default / validation    | Purpose and notes                                                             |
| ------------------ | ----------------------- | ----------------------------------------------------------------------------- |
| `SMTP_HOST`        | Unset                   | SMTP server hostname. Required with `SMTP_FROM_EMAIL` to send.                |
| `SMTP_PORT`        | `587`; integer 1–65535  | SMTP server port.                                                             |
| `SMTP_SECURE`      | `false`; boolean string | Use implicit TLS, typically with port 465.                                    |
| `SMTP_REQUIRE_TLS` | `true`; boolean string  | Require STARTTLS when implicit TLS is not enabled. Keep enabled for port 587. |
| `SMTP_USER`        | Unset                   | SMTP authentication username. Must be set with `SMTP_PASSWORD`.               |
| `SMTP_PASSWORD`    | Unset                   | SMTP authentication password. Must be set with `SMTP_USER`.                   |
| `SMTP_FROM_EMAIL`  | Unset                   | Sender address/name accepted by the provider. Required with `SMTP_HOST`.      |

## Compose inputs

These are read by Compose or the PostgreSQL initialization script, not by the API config object. `pnpm secrets:init` generates secret values.

| Variable                | Default / requirement                      | Purpose and notes                                                                                      |
| ----------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `POSTGRES_PASSWORD`     | Generated by `pnpm secrets:init`; required | Initial PostgreSQL administrator password.                                                             |
| `APP_DB_PASSWORD`       | Generated by `pnpm secrets:init`; required | Password for the restricted `pantry_app` PostgreSQL role shared by the services.                       |
| `PORTAL_PORT`           | `127.0.0.1:8080`                           | Host address/port published for the Portal. Keep loopback-only behind a same-host reverse proxy.       |
| `TIME_TRACKER_PORT`     | `127.0.0.1:8081`                           | Host address/port published for the Time Tracker. Keep loopback-only behind a same-host reverse proxy. |
| `POSTGRES_MEMORY_LIMIT` | `2G`                                       | PostgreSQL memory limit. Increase if the workload requires it and the host has capacity.               |
| `POSTGRES_CPU_LIMIT`    | `2.0`                                      | PostgreSQL CPU limit.                                                                                  |
| `INIT_MEMORY_LIMIT`     | `512M`                                     | One-shot initializer memory limit.                                                                     |
| `INIT_CPU_LIMIT`        | `0.50`                                     | One-shot initializer CPU limit.                                                                        |
| `PORTAL_MEMORY_LIMIT`   | `1G`                                       | Portal memory limit.                                                                                   |
| `PORTAL_CPU_LIMIT`      | `1.0`                                      | Portal CPU limit.                                                                                      |
| `TRACKER_MEMORY_LIMIT`  | `512M`                                     | Time Tracker memory limit.                                                                             |
| `TRACKER_CPU_LIMIT`     | `0.50`                                     | Time Tracker CPU limit.                                                                                |
| `WORKER_MEMORY_LIMIT`   | `256M`                                     | Auto-clockout worker memory limit.                                                                     |
| `WORKER_CPU_LIMIT`      | `0.25`                                     | Auto-clockout worker CPU limit.                                                                        |

Compose fixes internal container values such as service hostnames, database ports, Fastify ports, health checks, and settings mount paths. PostgreSQL is pinned by digest in `compose.yaml`; the four application images default to `latest`. See [Choose and verify a release](deployment.md#choose-and-verify-a-release) to pin the app images. PostgreSQL uses `POSTGRES_PASSWORD` only for initial database setup; the application services connect as `pantry_app` using `APP_DB_PASSWORD`.
