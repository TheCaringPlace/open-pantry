# Environment variables

This catalog covers environment variables required or supported by the Pantry API, its development tools, and the app-only Compose stack. `.env.example` is the starting template. The API parses its environment through the Zod schema in `apps/api/src/config.ts`; this is the only direct `process.env` reader in the API and repository scripts.

## API runtime and development

| Variable             | Default / validation                                                    | Purpose and notes                                                                                                                                                                             |
| -------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`           | `development`; `development`, `test`, or `production`                   | Selects development/production behavior. Compose sets `production`; `compose.local.yaml` overrides it to `development`. Production requires a `BETTER_AUTH_SECRET` of at least 32 characters. |
| `PORT`               | `3000`; integer 1–65535                                                 | API listen port when run directly. Compose fixes the container port at 3000.                                                                                                                  |
| `LOG_LEVEL`          | `info`; `fatal`, `error`, `warn`, `info`, `debug`, `trace`, or `silent` | API log verbosity. Compose sets `info`.                                                                                                                                                       |
| `CI`                 | `false`; boolean string                                                 | Playwright uses this to decide whether it may reuse an existing web server. Intended for tests/CI, not deployment.                                                                            |
| `SETTINGS_DIRECTORY` | `<current working directory>/.local/settings`                           | Directory for API JSON-backed settings when running directly. Compose sets `/var/lib/pantry/settings` and persists it in the `app_settings` volume.                                           |

## App URLs, database, and authentication

| Variable                   | Default / requirement                                                         | Purpose and notes                                                                                                                                                                          |
| -------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PUBLIC_APP_URL`           | Production fallback `https://pantry.example.org`; Compose default is the same | Portal origin used by Better Auth in production. Set it to the real HTTPS origin provided by your external ingress.                                                                        |
| `DEV_PUBLIC_APP_URL`       | `http://localhost:5173`                                                       | Better Auth origin outside production. `compose.local.yaml` sets `http://localhost:8080`.                                                                                                  |
| `DATABASE_URL`             | No API default; required to start the API unless `DEV_DATABASE_URL` is set    | Database connection. Compose sets the in-network PostgreSQL URL. For host development, `.env.example` points to `127.0.0.1:5433`.                                                          |
| `DEV_DATABASE_URL`         | Unset                                                                         | Optional development-only connection override. If unset, development uses `DATABASE_URL`; Compose-style `postgres:5432` URLs are rewritten to `127.0.0.1:5433` for host-based development. |
| `DEV_TRUSTED_ORIGINS`      | `http://localhost:5173,http://localhost:5175`                                 | Comma-separated browser origins trusted by Better Auth outside production.                                                                                                                 |
| `BETTER_AUTH_SECRET`       | Unset outside production; at least 32 characters in production                | Better Auth session/token secret. `pnpm secrets:init` generates it. Keep stable and private; rotating it invalidates sessions.                                                             |
| `BOOTSTRAP_ADMIN_EMAIL`    | No API default; required by Compose                                           | Email for the first administrator, created only for an empty authentication database. The sample value is `admin@pantry.example.org`; change it before deployment.                         |
| `BOOTSTRAP_ADMIN_PASSWORD` | No API default; required by Compose                                           | Password for the initial administrator. `pnpm secrets:init` generates it.                                                                                                                  |

## SMTP email

SMTP is optional. Leave all SMTP values empty to disable outbound email. To enable it, configure the SMTP host and sender. Supplying any host, sender, or authentication value requires both `SMTP_HOST` and `SMTP_FROM_EMAIL`; username/password must be paired.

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

These are read by Compose or the PostgreSQL initialization script, not by the API's config object. `pnpm secrets:init` generates the secret values.

| Variable            | Default / requirement                      | Purpose and notes                                                       |
| ------------------- | ------------------------------------------ | ----------------------------------------------------------------------- |
| `POSTGRES_PASSWORD` | Generated by `pnpm secrets:init`; required | Initial PostgreSQL administrator password.                              |
| `APP_DB_PASSWORD`   | Generated by `pnpm secrets:init`; required | Password for the restricted `pantry_app` database role used by the API. |
| `PORTAL_PORT`       | `8080`                                     | Host port published for the staff Portal.                               |
| `TIME_TRACKER_PORT` | `8081`                                     | Host port published for the Time Tracker.                               |

Compose fixes internal container values such as service hostnames, database ports, API port, health checks, and settings mount paths. PostgreSQL uses `POSTGRES_PASSWORD` only for initial database setup; the API connects as `pantry_app` using `APP_DB_PASSWORD`. SMTP values are passed through to the API container.
