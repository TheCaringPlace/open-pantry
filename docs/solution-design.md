# Solution Design

## 1. Scope and purpose

Open Pantry is an application for staff to manage pantry client and household records, record visits and services, administer staff accounts and application settings, and produce operational reports. It also provides a focused time-tracking application for volunteers.

The system has two browser interfaces, two independently composed Fastify services, and one shared PostgreSQL database:

- **Portal** — authenticated staff workflows and administration.
- **Time Tracker** — facility-scoped volunteer lookup and clock-in/clock-out.

The boundaries in this document are the application's interfaces, domain behavior, data, and application-level access controls. Hosting, DNS, TLS, VPN, container operations, organization-wide identity services, backups, and infrastructure monitoring are outside this design.

### Application scope

The application currently supports client and household records, facilities, service categories and definitions, visits, volunteer time entries, user and role administration, application configuration, and configurable operational reports. It is designed for the workflows represented by those entities and screens—not as a general-purpose human-services case-management suite.

Inventory, purchasing, donations, stock management, barcode fulfillment, online ordering, a client-facing portal, volunteer scheduling, and cross-organization or multi-tenant operations are not part of the current application.

## 2. Application architecture

```text
Staff browser ─ Portal (Preact + Vite) ─ Portal Fastify service ─┐
                                                                  ├── PostgreSQL
Volunteer device ─ Time Tracker (Preact + Vite) ─ Tracker Fastify ┘
                                                        │
                          Init job ─ schema/auth/settings/bootstrap
                          Auto-clockout worker ─ time-entry processing
```

- **Portal:** `apps/portal` is the authenticated staff application. It uses shared UI components, the generated API client, and shared contracts.
- **Time Tracker:** `apps/time-tracker` is a separate, focused browser application served by the Tracker Fastify service. It does not expose client or household search.
- **Portal service:** `apps/api` runs the authenticated Portal composition, serves the Portal bundle, and registers staff, administrative, and reporting routes. It also generates facility-scoped Time Tracker setup codes.
- **Tracker service:** the same API codebase runs a separate composition and serves the Time Tracker bundle, registering only branding and kiosk facilities/setup/volunteer-lookup/clock-in/clock-out routes. It does not receive the Better Auth secret and mounts the settings volume read-only so it can serve public branding.
- **Shared HTTP behavior:** both services share health and error handling, Zod route contracts, OpenAPI 3.1 publication, and RFC 9457-style problem responses. The Portal API uses `/api/*`; Tracker kiosk endpoints use `/api/time-tracking/*`. A same-host ingress must route that more-specific kiosk API prefix to Tracker before sending other `/api/*` traffic to Portal.
- **Shared packages:** `packages/contracts` defines domain and API schemas; `packages/api-client` provides the typed client; `packages/ui` contains shared Preact UI controls; `packages/persistence` provides the typed Kysely/PostgreSQL adapter.
- **Persistence:** PostgreSQL stores application records and Better Auth data. Both services connect to the same database using a restricted application role. Application table definitions and validation are maintained in the persistence and contract packages.
- **Application configuration:** branding, forms, income bands, role access, and related settings are validated and stored as JSON configuration files by the Portal settings layer. The initializer and Portal share the settings directory/volume read-write; the Tracker mounts it read-only and exposes only the public branding endpoint. Configuration import/export is supported.
- **Initialization:** a one-shot process ensures the application schema, runs Better Auth migrations, initializes settings, and creates the bootstrap administrator when the authentication database is empty. Long-running web services do not perform schema migrations or administrator bootstrap at startup.
- **Automatic clock-out worker:** a separate process handles automatic clock-outs. A PostgreSQL advisory lock enforces singleton ownership across replicas; readiness reports degraded if no successful processing has occurred recently.

The server-side services are the authority for authentication, authorization, validation, and persistence. The two browser apps are presentation layers, not independent sources of business rules. Portal and Tracker have separate HTTP route surfaces while sharing domain persistence and selected packages.

## 3. User-facing applications

### Portal

The Portal provides authenticated staff pages for:

- Clients and households.
- Facilities, service categories, and service definitions.
- Visits and service administrations.
- User/account management and volunteer time entries.
- Configured operational reports, with CSV export and browser print/save-as-PDF.
- Application administration: branding, forms and supported custom fields, income bands, role access, configuration import/export, and personal access tokens.
- User profile and password setup.

Pages are loaded through the Portal's route structure. Access decisions are enforced by the API; hiding a page or control is not an authorization boundary.

### Time Tracker

The Time Tracker is a kiosk-style workflow, not a second authenticated staff portal. Setup selects an active facility and uses a setup code; the browser retains the resulting signed setup configuration in local storage. A volunteer is looked up using last name and birthday month/day, then clocks in or out through short-lived signed credentials. The app does not provide client or household lookup.

The API validates the facility and volunteer context, prevents duplicate open shifts, uses transactional row locking for clock operations, and calculates automatic clock-out from facility timezone and hours. A separately deployed background worker processes automatic clock-outs; the Portal and Tracker request-serving processes do not start a copy of that worker.

## 4. Domain model and stored data

The shared contracts in `packages/contracts` describe the application entities. PostgreSQL holds the operational records; the main managed tables are:

| Entity                                | Current application purpose                                                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `clients`                             | Individual client records, including profile and supported custom fields, optional facility association, household association, and legacy identifier. |
| `households`                          | Household-level record, including total-individual and income/expense information used by the app.                                                     |
| `facilities`                          | Service locations, including active status, timezone, and operating hours used by time tracking.                                                       |
| `serviceCategories`                   | Service grouping and frequency configuration, including period and whether the service is recorded by client or household.                             |
| `serviceDefinitions`                  | Individual services belonging to a category.                                                                                                           |
| `visits`                              | An encounter for one client, with date/time, volunteer performer, status, legacy identifier, supported custom fields, and its service administrations. |
| `volunteers`                          | Volunteer profiles and volunteer-specific contact details, with an optional one-to-one link to a login account.                                        |
| `timeEntries`                         | Volunteer time associated with a volunteer and facility, including clock timestamps, automatic-clock-out information, and logged duration.             |
| Better Auth `user` and related tables | Staff login profiles, authentication credentials, sessions, and related authentication state.                                                          |

Service administrations are stored as an array within the visit record; they are not currently a separate service-administration table. Each item records the service, display name, quantity, and supported custom fields. Visits support `in_progress`, `completed`, and `cancelled` statuses.

Clients and households are distinct. A household may have a total-individual count that is not equivalent to the number of client records linked to it. The current schema has a client-to-household relationship but no dedicated history table for changes in household membership. Login users and volunteer profiles are distinct entities; a volunteer can exist without a login, and an optional link grants the account access to that volunteer's own profile and time entries.

Records may include created/updated timestamps and actor metadata. These fields provide record metadata, not a complete append-only audit history.

## 5. Authentication and application authorization

Authentication is embedded in the API using Better Auth. The application uses email/password accounts, disables public sign-up, and stores sessions in PostgreSQL. The configured session lifetime is 12 hours. Password setup email is sent through the configured email provider; the application does not operate its own mail server.

Portal access is assigned through configurable roles. The fixed `admin` role has every permission and cannot be changed. By default, `manager` can read and change content and manage operations; `volunteer` has no Portal content permissions. Users with `manageUsers` can change other roles in **Admin → Roles & permissions**. Role names do not themselves grant access; the assigned permissions do.

| Permission         | What it allows in the Portal                                                                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readContent`      | View client, household, and visit records, plus facilities and service categories/types. Managing volunteer profiles requires `manageOperations`.                                                                       |
| `writeContent`     | Create, update, and delete client, household, visit, and time-entry records. It also satisfies `readContent`.                                                                                                           |
| `manageOperations` | Create and maintain facilities, service categories/types, and volunteer profiles; generate facility Time Tracker setup codes. It also allows reading those operational lists.                                           |
| `manageUsers`      | Create and administer Portal users and roles, link users to volunteer profiles, and extend time-entry administration to other volunteers. This permission alone does not grant access to content or time-entry screens. |
| `manageSettings`   | Change branding, supported fields, and income bands. Configuration import also requires `manageUsers`; configuration export is admin-only. Importing or exporting report definitions also requires `viewReports`.       |
| `viewReports`      | View and run reports.                                                                                                                                                                                                   |
| `manageFinancials` | Use the Financials area to manage budgets and financial summaries.                                                                                                                                                      |

Time-entry access has an additional personal-scope rule. Any signed-in user can see their own volunteer profile and personal time entries if their account is linked to a volunteer. For the staff time-entry screens, `readContent` is required to view entries and `writeContent` to change them. Without `manageUsers`, these screens are restricted to the signed-in user's own linked volunteer record; `manageUsers` permits access to other volunteers' entries, but does not replace the required content permission.

## 6. Visits, services, and time-entry behavior

### Visits and service eligibility

The API provides a visit-eligibility read/check endpoint that evaluates configured service frequency against prior non-cancelled visits. The Portal uses this to warn staff when a service appears outside its configured frequency. **These warnings are deliberately advisory:** staff may continue and save the visit despite a warning. Visit creation and update validate referenced clients, services, and performers in a transaction, but do not call the eligibility check as a blocking rule. The implementation does not retain a rule-version/result snapshot for each administration.

Visit deletion is currently a hard delete. Although visit statuses include `cancelled`, the application does not implement a general append-only correction or void-and-replace history for visit changes. These are current implementation constraints, not guarantees of a mature audit or eligibility-control workflow.

### Volunteer time

Visits identify their performer through an optional volunteer association. Time entries are associated with a volunteer and facility. The API handles clock-in/clock-out with transaction and duplicate-open-shift protections. Facility timezone and configured hours are used for automatic clock-out. Time tracking is a focused operational workflow; it is not a volunteer scheduling, recruitment, qualification, or shift-management module.

## 7. Reports and API behavior

Reports are versioned JSON. See the [bundled defaults](../apps/portal-api/src/reports/default-reports.json) for examples. Structure: `format`, `version`, and `reports[]`; each report has `id`, `title`, `description`, `queries[]` (`id`, `sql`), and `sections[]` (`heading`, `metric`, `chart`, or `table`). Metric, chart, and table sections reference a named query and its result fields.

`viewReports` allows running reports; import/export also requires `manageSettings`. SQL is trusted configuration, executed read-only with a timeout. Reports accept up to 10 years and an optional facility; the Portal supports CSV and print/PDF export.
