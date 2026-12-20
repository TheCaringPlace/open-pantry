---
title: Solution design
---

# Solution design

Open Pantry is a self-hosted application for running a pantry. The [user guide](user-guide.md) walks through day-to-day tasks; this page explains how the application is organized and where it enforces its rules. For hosting and backups, see [Deployment](deployment.md).

## Browser apps and services

| Browser app  | Source              | Used for                                                                                                            | HTTP service                     |
| ------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Portal       | `apps/portal`       | People and households, visits, orders and stock, volunteer hours, reports, fundraising, budgets, and administration | Portal API (`apps/portal-api`)   |
| Time Tracker | `apps/time-tracker` | Volunteer registration, lookup by badge or name and birthday, and clock-in/clock-out                                | Tracker API (`apps/tracker-api`) |

Both browser apps use Preact and Vite. In Compose, each Fastify service serves its frontend at `/` and its own endpoints under `/api/`, including its app's branding. The reverse proxy directs traffic by hostname to keep these two origins separate.

The APIs share a PostgreSQL database and call repositories in `packages/persistence` rather than querying application tables directly from routes. `packages/contracts` defines the Zod schemas, `packages/api-client` provides the typed HTTP client, `packages/api-common` provides common Fastify and configuration helpers, and `packages/ui` contains shared browser components. The APIs expose `/api/health/live`, `/api/health/ready`, and `/api/openapi.json` on their respective service origins and use Problem Details for API errors.

The one-shot initializer prepares the database schema, imports legacy JSON settings when present, runs Better Auth migrations, and creates the first administrator when no users exist. The separate auto-clockout worker uses a PostgreSQL advisory lock so only one worker processes due clock-outs at a time.

## Records and workflows

| Area                       | How it works                                                                                                                                                                                                                                                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| People                     | One person can have multiple participation roles, such as client, volunteer, or donor. A client profile includes household members. A volunteer record can exist without a login and can be linked to a Portal account for personal access.                                                                                              |
| Visits and services        | A visit belongs to one client, can name a volunteer performer, and contains its service administrations. It can be in progress, completed, or cancelled. Service frequency checks against prior non-cancelled visits are advisory; the API does not block saving a visit on an eligibility warning. Deleting a visit removes the record. |
| Orders and inventory       | Order forms are assigned to facilities and define the available product categories and family-size limits. Staff save an order draft against an in-progress visit, then complete checkout. Checkout deducts stock for tracked products in the same transaction and can also complete the visit.                                          |
| Volunteer time             | An entry associates a volunteer with a facility. Clock operations protect against duplicate open shifts. The worker applies automatic clock-outs using the facility's timezone and configured hours.                                                                                                                                     |
| Fundraising and financials | A donation links to a person with a donor role and may be assigned to a campaign. Financials manages annual budgets and income and expense summaries.                                                                                                                                                                                    |

PostgreSQL stores operational and authentication records. Settings such as branding, form fields, role permissions, and report definitions are validated and stored as JSONB, one row per settings group. The Time Tracker reads public branding from the database. Attachment metadata is stored in PostgreSQL and uploaded file contents are stored separately by Portal. Record timestamps and actor fields are not an append-only audit history.

## Authentication and authorization

The Portal uses Better Auth for email/password sign-in, with public sign-up disabled and sessions stored in PostgreSQL. The configured session lifetime is 12 hours. Password setup and reset emails depend on the deployment's mail configuration. Personal API tokens inherit the current permissions of the issuing account.

The fixed `admin` role has all permissions. The default `manager` role can read and write content and manage operations and fundraising; the default `volunteer` role has no general Portal content permissions. The API enforces permissions even if the UI hides the corresponding actions.

| Permission          | What it covers                                                                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readContent`       | View common operational records such as clients and visits.                                                                                                                        |
| `writeContent`      | Edit operational records and take orders; includes content read access.                                                                                                            |
| `manageOperations`  | Maintain facilities, service definitions, products and order forms; generate kiosk setup codes.                                                                                    |
| `manageFundraising` | Manage campaigns and donations.                                                                                                                                                    |
| `manageUsers`       | Administer Portal accounts and roles, link accounts to volunteers, and extend time-entry administration to other volunteers where the required content permission is also present. |
| `manageSettings`    | Maintain branding, fields, and income bands. Configuration import also requires `manageUsers`; configuration export is admin-only.                                                 |
| `viewReports`       | Run operational reports. Importing or exporting report definitions also requires `manageSettings`.                                                                                 |
| `manageFinancials`  | Manage budgets and financial summaries.                                                                                                                                            |

A signed-in user can see their own volunteer profile and time entries when their account is linked. For staff time-entry screens, `readContent` permits viewing and `writeContent` permits changes; without `manageUsers`, access remains limited to the caller's linked volunteer record.

The Time Tracker uses facility-scoped setup credentials rather than Portal sessions. An authorized staff member generates a short-lived setup code for an active facility, and the browser stores the resulting facility credential for future use. The Tracker API validates the facility and issues short-lived credentials for volunteer clock-in and clock-out.

## Configurable reports

Report catalogs are versioned JSON. See the [bundled report definitions](../packages/persistence/src/repositories/default-reports.json) for examples. A report contains named SQL queries and sections such as headings, metrics, charts, and tables. Metrics, charts, and tables reference a named query and its result fields.

The API executes report queries read-only with a timeout. Reports take a date range of up to 10 years and an optional facility filter. The Portal supports CSV and browser print/PDF export.
