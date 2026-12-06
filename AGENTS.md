# Repository guide for agents

Open Pantry is a pnpm/Turborepo monorepo for The Caring Place's self-hosted pantry management application. It contains a staff Portal, volunteer Time Tracker, APIs, a background worker, shared packages, and deployment tooling. Before changing code, inspect the neighboring implementation and tests and preserve the boundaries below.

## Repository structure

- `apps/portal/` — Preact/Vite staff Portal UI. Feature directories contain pages, components, and feature-specific API modules; shared UI pieces are in `src/components/` and `src/shared/`.
- `apps/time-tracker/` — volunteer-facing Time Tracker UI, built separately from the Portal.
- `apps/portal-api/` — Fastify staff API. `src/` is organized by feature (for example `people/`, `visits/`, `reports/`, and `settings/`); `test/` contains API and integration tests.
- `apps/tracker-api/` — Fastify API for Time Tracker operations.
- `apps/auto-clockout-worker/` — background worker for automatic clock-out behavior.
- `packages/contracts/` — shared Zod schemas, inferred TypeScript types, OpenAPI source/generated artifacts, and contract tests. This is the source of truth for API request/response shapes.
- `packages/api-client/` — typed OpenAPI-fetch client used by browser apps.
- `packages/api-common/` — shared API infrastructure, including Fastify helpers, configuration, problem responses, and pagination.
- `packages/persistence/` — PostgreSQL/Kysely connection, database schema, repositories, and persistence-level query helpers/tests. Database access belongs here, not in application routes or UI code.
- `packages/ui/` — shared visual components and branding used across the browser apps.
- `docs/` — development, deployment, environment, user, and solution-design documentation.
- `scripts/`, root configuration, and `apps/nginx/` — code generation, database/development utilities, workspace tooling, and reverse-proxy/deployment configuration.

Workspace packages are imported through their `@thecaringplace/open-pantry-*` package names. Keep package dependencies pointed in the direction of shared lower-level packages; do not make a shared package depend on an app.

## Architecture and implementation practices

### Stay focused without adding compatibility scaffolding

- Make the changes needed to fulfill the request. If you notice broader issues, report them separately rather than fixing them unasked.
- Do not interpret focused scope as a requirement to preserve obsolete internal designs. Avoid compatibility wrappers, aliases, fallback branches, duplicate implementations, or migration layers for hypothetical consumers or scenarios.
- Preserve compatibility when there is a concrete supported contract or real existing-data requirement. Prefer updating known in-repository callers and removing obsolete code over keeping an old path alive; explain and test any compatibility path that is genuinely needed.
- Alert the user to any potential persisted data incompatibility and request direction if direction is not already clear, do not add compatibility shims or fallbacks automatically.

### Keep persistence behind repositories

- API route handlers should coordinate HTTP concerns: authentication/authorization, request parsing, calling application/persistence operations, and shaping HTTP responses. They should not contain SQL, Kysely query-builder chains, or direct `pg` queries for application data.
- Add or extend a repository in `packages/persistence/src/repositories/` for database reads and writes. Expose it through the `Persistence` interface/factory in `packages/persistence/src/index.ts`; use that interface in apps rather than depending on concrete database internals.
- Put reusable database query helpers in `packages/persistence/src/`. Keep table/column-specific SQL close to its repository. If a query needs a transaction or multiple coordinated writes, encapsulate the complete operation in the repository so atomicity and invariants cannot be bypassed by callers.
- Avoid exposing the raw application pool or database handle just to make a route convenient. Keep any necessary low-level integration explicit and narrowly scoped (for example, Better Auth's pool integration or parameterized report execution).
- Preserve existing behavior when moving queries: ordering, cursor semantics, filtering, null handling, audit fields, permission checks, and transaction boundaries are all part of the contract. Add regression tests for these cases.

### Keep API contracts and clients aligned

- Zod schemas are the source of truth for object shapes, especially API requests and responses. Define or update schemas in `packages/contracts/src/` and infer TypeScript types from them; do not create parallel hand-written interfaces/types for the same shape. Reuse shared schema fields where appropriate so shape changes stay consistent.
- Keep OpenAPI generated output and generated client types in sync with their source. Use `pnpm contracts:generate`; do not hand-edit generated files. The check script verifies the committed generated artifacts are current.
- For endpoints represented in OpenAPI, browser code should use `createPantryApiClient()` from `@thecaringplace/open-pantry-api-client` and handle its `data`/`error` result explicitly (or use the shared response-unwrapping helper where appropriate). Do not add a permanent raw-`fetch` workaround for an endpoint that should instead be represented in the generated API contract.
- Validate untrusted request data at runtime with the relevant schema. Generated TypeScript types alone do not validate network responses.
- Follow the existing Problem Details and request-ID conventions in `packages/api-common/` and `packages/api-client/`; do not silently swallow failed API results.

### Authorization, data integrity, and UI

- Reuse the shared auth context and permission helpers in `apps/portal-api/src/auth/`. Apply authorization at the API boundary for every protected operation; UI visibility is not an authorization check.
- Keep mutations and related validation/integrity checks together, preferably in a repository transaction when they touch multiple records. Preserve audit metadata and actor attribution.
- Keep UI feature code in the corresponding feature directory and shared components/helpers in the existing shared locations. Avoid duplicating similar form, table, pagination, CSV, or selection logic; extract a focused reusable helper/component when multiple call sites share behavior.
- Preserve accessible labels, keyboard behavior, and meaningful loading/error/empty states. Use the existing Preact and shared UI patterns rather than introducing a second component or styling convention.

## TypeScript and code quality

- TypeScript is strict, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. Model optional, nullable, and absent values accurately instead of weakening types or adding casts.
- Do not use non-null assertions. Check that values exist and handle the missing case explicitly.
- Avoid pass-through exports and unnecessary barrel-only re-exports; the repository has a custom lint rule that rejects them.
- Avoid code duplication: keep logic single-sourced. Similar route, persistence, or UI behavior should call shared functions/components rather than drift into copy-pasted implementations. When behavior is genuinely different, parameterize a shared implementation instead of cloning it; keep abstractions focused and readable. The repository runs `jscpd` and `knip` as code-analysis checks.
- Do not disable lint rules to get a change through without a documented, narrowly-scoped reason. Keep imports, naming, formatting, and file placement consistent with nearby code.
- Keep tests alongside the package/app conventions: `test/` directories and `*.test.*` files. Persistence tests should verify repository behavior against the test database setup; API tests should verify observable HTTP behavior and authorization; UI tests should verify user-visible interactions.

## Generated files and important commands

Use the root scripts from the repository root:

- `pnpm contracts:generate` — rebuild packages as needed and regenerate OpenAPI documents and typed API clients.
- `pnpm format` / `pnpm format:check` — format or check formatting.
- `pnpm lint` — Oxlint plus the custom no-pass-through-export check.
- `pnpm typecheck` — workspace and root TypeScript checks.
- `pnpm test` — workspace tests and accessibility tests.
- `pnpm build` — build packages and apps in dependency order.
- `pnpm check` — full validation, including generated-file consistency, formatting, lint, code analysis, build, typecheck, tests, and Docker image builds; requires Docker.
- `pnpm db:reset` — destructive to the local development database; never run unless the user explicitly requests it and confirms the data can be removed.

Run the narrowest relevant package/app checks while iterating, then the broader checks appropriate to the change. Do not claim a check passed unless it was run successfully.
