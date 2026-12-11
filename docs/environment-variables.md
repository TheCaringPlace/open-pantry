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
| `SETTINGS_DIRECTORY`       | `<workspace root>/.local/settings`                                      | JSON-backed application settings. Compose mounts the shared `app_settings` volume read-write into the initializer and Portal, and read-only into the Time Tracker so it can serve branding.                             |
| `PORTAL_STATIC_DIRECTORY`  | `<current working directory>/apps/portal/dist`                          | Directory containing the built Portal frontend. The Portal container sets `/workspace/static/portal`.                                                                                                                   |
| `TRACKER_STATIC_DIRECTORY` | `<current working directory>/apps/time-tracker/dist`                    | Directory containing the built Time Tracker frontend. The Tracker container sets `/workspace/static/time-tracker`.                                                                                                      |

The initializer needs database, Better Auth, bootstrap-admin, and settings configuration. The Portal needs database, both application secrets, and read-write settings access. The Time Tracker needs database access, `TIME_TRACKER_TOKEN_SECRET`, and read-only settings access for branding; it does not receive `BETTER_AUTH_SECRET` or SMTP settings. Its read-only volume includes all settings files, but the Tracker API only exposes branding. The worker needs only database access. Local `pnpm dev` runs the initializer once before starting the Portal and Tracker development servers, all using the workspace settings directory.

## App URLs, database, and authentication

| Variable                    | Default / requirement                                                                           | Purpose and notes                                                                                                                                                                                                                                                               |
| --------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_APP_URL`            | Production fallback `https://pantry.example.org`; Compose default is the same                   | Portal origin used by Better Auth in production. Set it to the real HTTPS origin supplied by ingress, with no path or trailing slash.                                                                                                                                           |
| `DEV_PUBLIC_APP_URL`        | `http://localhost:5173`                                                                         | Better Auth origin outside production. `compose.local.yaml` sets `http://localhost:8080`.                                                                                                                                                                                       |
| `DATABASE_URL`              | No API default; required unless `DEV_DATABASE_URL` is set                                       | Database connection. Compose sets the in-network PostgreSQL URL. For host development, `.env.example` points to `127.0.0.1:5433`.                                                                                                                                               |
| `DEV_DATABASE_URL`          | Unset                                                                                           | Optional development-only connection override. If unset, development uses `DATABASE_URL`; Compose hostnames `postgres:5432` are rewritten to `127.0.0.1:5433` for host-based development.                                                                                       |
| `DEV_TRUSTED_ORIGINS`       | `http://localhost:5173,http://localhost:5175`                                                   | Comma-separated browser origins trusted by Better Auth outside production.                                                                                                                                                                                                      |
| `BETTER_AUTH_SECRET`        | Unset outside production; at least 32 characters in production for `portal` and `init` roles    | Better Auth session/token secret. `pnpm secrets:init` generates it. Only the initializer and Portal receive it. Keep stable and private; rotating it invalidates sessions.                                                                                                      |
| `TIME_TRACKER_TOKEN_SECRET` | Unset outside production; at least 32 characters in production for `portal` and `tracker` roles | Dedicated key used to sign Time Tracker setup and session credentials. `pnpm secrets:init` independently generates it. The Portal and Tracker receive it; it must not be derived from or replaced by `BETTER_AUTH_SECRET`. Keep stable; rotation invalidates kiosk credentials. |
| `BOOTSTRAP_ADMIN_EMAIL`     | No API default; required by Compose                                                             | Email for the first administrator, created only for an empty authentication database. The sample value is `admin@pantry.example.org`; change it before deployment. Used by the initializer.                                                                                     |
| `BOOTSTRAP_ADMIN_PASSWORD`  | No API default; required by Compose                                                             | Password for the initial administrator. `pnpm secrets:init` generates it. Used by the initializer.                                                                                                                                                                              |

## SMTP email

SMTP is optional. Leave all SMTP values empty to disable outbound email. To enable it, configure the SMTP host and sender. Supplying any host, sender, or authentication value requires both `SMTP_HOST` and `SMTP_FROM_EMAIL`; username/password must be paired. Compose passes these values to the Portal only.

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
| `POSTGRES_MEMORY_LIMIT` | `1G`                                       | PostgreSQL memory limit. Increase if the workload requires it and the host has capacity.               |
| `POSTGRES_CPU_LIMIT`    | `1.0`                                      | PostgreSQL CPU limit.                                                                                  |
| `INIT_MEMORY_LIMIT`     | `512M`                                     | One-shot initializer memory limit.                                                                     |
| `INIT_CPU_LIMIT`        | `0.50`                                     | One-shot initializer CPU limit.                                                                        |
| `PORTAL_MEMORY_LIMIT`   | `768M`                                     | Portal memory limit.                                                                                   |
| `PORTAL_CPU_LIMIT`      | `1.0`                                      | Portal CPU limit.                                                                                      |
| `TRACKER_MEMORY_LIMIT`  | `384M`                                     | Time Tracker memory limit.                                                                             |
| `TRACKER_CPU_LIMIT`     | `0.50`                                     | Time Tracker CPU limit.                                                                                |
| `WORKER_MEMORY_LIMIT`   | `256M`                                     | Auto-clockout worker memory limit.                                                                     |
| `WORKER_CPU_LIMIT`      | `0.50`                                     | Auto-clockout worker CPU limit.                                                                        |

Compose fixes internal container values such as service hostnames, database ports, Fastify ports, health checks, and settings mount paths. Application images are pinned by digest in `compose.yaml`. PostgreSQL uses `POSTGRES_PASSWORD` only for initial database setup; the application services connect as `pantry_app` using `APP_DB_PASSWORD`.
