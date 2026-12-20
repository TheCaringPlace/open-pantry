---
title: Load testing
---

# Load testing

`scripts/load-test.js` is a k6 API load test for a representative mix of Portal and Time Tracker activity. It exercises client and visit lists (sometimes opening a detail), the daily activity report, the kiosk facility list, and—when configured—a volunteer lookup. About 10% of iterations also select a seeded client, create a completed visit, and immediately delete that visit. The test does not clock volunteers in or out, or send email.

**Run this only against the isolated, disposable local stack below—never production or a database with data you need to keep.** The write flow deletes the visit it creates on success, but an interrupted test, failed request, or failed cleanup can leave a synthetic visit behind. Its Portal token must be allowed to create and delete visits as well as read clients, visits, and reports.

## Run against an isolated local stack

Install [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) and follow the [development configuration instructions](development.md#requirements-and-configuration) for Docker, Node.js, and pnpm. Run `pnpm install` and create the local `.env` with `pnpm secrets:init` if it doesn't exist. Run `pnpm build:packages` so the host-side seed command can load its workspace packages.

Stop other local Open Pantry stacks before starting this one. In particular, the load-test database uses the same host port (`5433`) as normal development, and the containerized apps use ports `8080` and `8081`. The project name keeps the volumes separate, but it does not reserve those ports for the test. Start the isolated project from the repository root:

```sh
docker network inspect caddy_proxy >/dev/null 2>&1 || docker network create caddy_proxy
docker compose -p pantry-loadtest \
  -f compose.yaml -f compose.dev.yaml -f compose.local.yaml \
  up --build -d --wait
docker compose -p pantry-loadtest \
  -f compose.yaml -f compose.dev.yaml -f compose.local.yaml ps
```

Verify that this project's PostgreSQL container owns `127.0.0.1:5433` and its apps own ports `8080` and `8081`. Stop here if the project failed to start or those ports belong to another stack. Before seeding, check that `DEV_DATABASE_URL` (if set) or `DATABASE_URL` points to the disposable `pantry` database on port `5433`, with the test database credentials. The seeder prefers `DEV_DATABASE_URL`; a loopback address by itself does not identify which Compose project owns the port. Then create the test dataset:

```sh
pnpm db:seed:large --donations 0
```

The seed command appends synthetic data (by default, 20,000 clients, 100,000 visits, and 50,000 time entries). `--donations 0` skips donation records, which this test doesn't use. The seeder refuses to run against a non-local database. Do not point it at production or a database containing data you need to preserve.

In your browser, sign in at `http://localhost:8080` using the local bootstrap credentials. Use `localhost` for the Portal sign-in because the local overlay sets that exact authentication origin. Under your initials, choose **API tokens** for a test account that can read client and visit data, run reports, and create and delete visits. Create a token and keep it out of source control. Then run:

```sh
export PORTAL_TOKEN='pat_...'
k6 run scripts/load-test.js
```

By default, the test ramps up to 8 virtual users over one minute, holds for four minutes, then ramps down. Iterations are weighted approximately 15% kiosk, 10% visit create/delete, 35% client browsing, 25% visit browsing, and 15% daily activity reports; the kiosk share optionally includes a volunteer lookup. Each iteration waits 1–3 seconds before the next one. The starter thresholds are a 95th-percentile request duration under 1.5 seconds and fewer than 2% failed requests; adjust these to match your actual service goals.

To include successful volunteer lookups, set `TRACKER_SETUP_CODE` to a current facility setup code generated in the Portal, `TRACKER_FACILITY_ID` to that facility’s ID, and either `TRACKER_BADGE_TOKEN` to a test volunteer’s active badge or `TRACKER_VOLUNTEER_LAST_NAME` plus `TRACKER_VOLUNTEER_BIRTHDAY` (`MM-DD`). These values are used only for the lookup flow; the script never clocks the volunteer in or out. Without them, the test still requests the public facility list.

Useful overrides:

```sh
TARGET_VUS=20 RAMP_UP=2m HOLD=10m k6 run scripts/load-test.js
```

The API script defaults to `http://127.0.0.1:8080` and `http://127.0.0.1:8081`. Before running, check that `PORTAL_BASE_URL` and `TRACKER_BASE_URL` are unset or point to the isolated local apps. Start with a low user count and increase gradually; monitor k6 latency/errors alongside `docker stats`, PostgreSQL health, and the worker’s health. The Compose CPU and memory limits are ceilings, so watch for throttling or out-of-memory errors and rerun after adjusting them. Treat these results as workload-specific measurements, not a guarantee of production capacity.

The Compose project and its volumes remain after the test. Stop its containers without deleting its data with:

```sh
docker compose -p pantry-loadtest \
  -f compose.yaml -f compose.dev.yaml -f compose.local.yaml down
```

Only remove its volumes if you intend to discard the isolated test database and uploads.
