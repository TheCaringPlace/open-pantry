# Development

This guide covers how to develop Open Pantry.

## Requirements and configuration

- Docker Engine with Docker Compose v2.
- Node.js 22.14+ and pnpm 11.5.2
- See [Environment variables](environment-variables.md) for the complete environment variable catalog, defaults, and validation rules.

## Build and Start the App

1. Run `pnpm install`
2. Run `pnpm secrets:init` once. It creates `.env` with random PostgreSQL, Better Auth, and bootstrap-password values.
3. Run `pnpm dev` this will create the Postgres Docker container and start the app
4. Open the Portal at `http://localhost:5173/portal/` and the Time Tracker at `http://localhost:5175/time-tracker/`
5. Sign in to the Portal with `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`.

## Other Important Commands

- `pnpm dev:compose` - Runs a containerized build without hot reload; it uses an isolated `postgres_local_data` volume and publishes the apps on ports 8080 and 8081
- `pnpm dev:compose:down` - stops that stack without deleting its data.
- `pnpm contracts:generate` - regenerates the OpenAPI document and generated API types
- `pnpm db:reset` - resets the local database
- `pnpm db:seed:large` - creates sample data
