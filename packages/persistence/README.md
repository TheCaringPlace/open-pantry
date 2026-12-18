# Persistence scaffold

This package provides the Kysely/PostgreSQL connection, health probe, and application migrations. The init container calls `persistence.migrate()` to apply pending migrations, then Better Auth manages its own identity fields and tables. Kysely records application migrations in `kysely_migration` and locks concurrent migration runs.

For schema changes, add a new named migration to `src/migrations/` and register it in `src/migrations/run.ts`. Keep applied migrations immutable. Run `pnpm db:types:generate` from the repository root to regenerate `src/generated-schema.ts` from a freshly migrated test database, then update any narrowed application types and affected Zod API contracts. The persistence test suite checks the generated types against the migrated schema and exercises upgrades with existing data.

Use the generated table type directly when it already describes the row. When a contract provides a more precise type for the same columns (for example, the shape of a JSONB value), `DomainRows` in `src/index.ts` reuses the inferred contract type and retains the generated rules for which columns can be omitted on insert. Keep Zod validation at the API boundary, and map rows where the stored representation and the response actually differ.
