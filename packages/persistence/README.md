# Persistence scaffold

This package provides the Kysely/PostgreSQL connection, health probe, and a static SQL initializer for a new local database. `ensureSchema()` creates the application tables and Pantry-specific user fields; Better Auth then adds its identity fields and tables.
