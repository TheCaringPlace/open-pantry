---
title: Development
---

# Development

This guide covers how to develop Open Pantry.

## Requirements and configuration

- Docker Engine with Docker Compose v2.
- Node.js version in `.nvmrc` and pnpm 11.5.2
- See [Environment variables](environment-variables.md) for the complete environment variable catalog, defaults, and validation rules.

## Build and Start the App

1. Run `pnpm install`
2. Run `pnpm secrets:init` once to create `.env` with random secrets. If you already have an `.env` without `BADGE_ENCRYPTION_KEY`, generate one with `openssl rand -hex 32` and add it to the existing file.
3. Run `pnpm dev` this will create the Postgres Docker container and start the app
4. Open the Portal at `http://localhost:5173/` or the Time Tracker at `http://localhost:5175/`.
5. Sign in to the Portal with `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`.

## Local builds

- Run `pnpm build` to build all packages and apps in dependency order, with independent builds running in parallel.
- Run `pnpm check` to generate contracts and check generated files, then run formatting, lint, the full build, typechecks, tests, and all four Docker image builds as separate ordered stages. It requires a running Docker engine. Turbo parallelizes work within each command and caches successful unchanged tasks. CI uses the same validation flow.
- Run `pnpm build:packages` or `pnpm build:apps` to build only that group. App builds also build any required workspace packages.
- Turbo caches build outputs, test coverage, and accessibility test results locally in `.turbo`.

## Documentation site

Edit the guides and screenshots in `docs/`. The same Markdown is used on GitHub and on the published site. Keep links to other guides in the form `guide-name.md` or `guide-name.md#heading` and links to images relative to the guide.

After `pnpm install`, run `pnpm --filter @thecaringplace/open-pantry-docs dev` and open [the local documentation site](http://localhost:4321/open-pantry/). To check the production build, run `pnpm --filter @thecaringplace/open-pantry-docs build` followed by `pnpm --filter @thecaringplace/open-pantry-docs preview`.

For the first deployment, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The **Documentation** workflow builds changes in pull requests and publishes changes merged to `main` to [GitHub Pages](https://thecaringplace.github.io/open-pantry/). You can also run it manually from `main` in the **Actions** tab.

## API client usage

- Use `createPantryApiClient()` from `@thecaringplace/open-pantry-api-client` by default for requests to endpoints represented in the generated OpenAPI types. This keeps paths, methods, query parameters, and request bodies type-checked.
- Use `fetch()` directly only when the generated OpenAPI client does not support the endpoint or request shape. Handle non-success responses (including Problem Details responses) and include an `x-request-id` UUID. For a normal API endpoint, prefer adding or correcting its OpenAPI definition and regenerating the client types instead of adding a lasting fallback.
- Generated TypeScript types do not validate responses at runtime. Keep runtime schema validation where it is needed, and handle the typed client's `data`/`error` result explicitly.

## Releases

Releases are created automatically from pushes to `main` after CI passes. semantic-release analyzes commit messages using [Conventional Commits](https://www.conventionalcommits.org/) (including squash-merge titles): `feat:` creates a minor release, `fix:` creates a patch release, and a breaking change marked with `!` or a `BREAKING CHANGE:` footer creates a major release. Other commit types do not trigger a release by themselves. Releases are tagged `vX.Y.Z` and published as GitHub Releases with generated notes.

Successful pushes to `main` publish four images to GHCR: Portal (UI and API), Time Tracker (UI and API), the one-shot initializer, and the auto-clockout worker. Images receive `latest` and commit-SHA tags; a release also receives its plain `X.Y.Z` version tag. Use an immutable SHA or version tag to pin a specific build.

## Other Important Commands

- `pnpm dev:compose` - Runs a containerized build without hot reload; it uses an isolated `postgres_local_data` volume and publishes the apps on ports 8080 and 8081
- `pnpm dev:compose:down` - stops that stack without deleting its data.
- `pnpm contracts:generate` - regenerates the OpenAPI document and generated API types
- `pnpm db:reset` - resets the local database
- `pnpm db:seed:large` - creates sample data
- [Load testing](load-testing.md) — start and verify the disposable local stack before running k6; the test creates and deletes visits.
