# Load testing

`scripts/load-test.js` is a k6 API load test for a representative mix of Portal and Time Tracker activity. It exercises client and visit lists (sometimes opening a detail), the daily activity report, the kiosk facility list, and—when configured—a volunteer lookup. About 10% of iterations also select a seeded client, create a completed visit, and immediately delete that visit. The test does not clock volunteers in or out, or send email.

**Run this only against the isolated, disposable local stack below—never production or a database with data you need to keep.** The write flow deletes the visit it creates on success, but an interrupted test, failed request, or failed cleanup can leave a synthetic visit behind. Its Portal token must be allowed to create and delete visits as well as read clients, visits, and reports.

## Run against an isolated local stack

Install [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/), then start a separate local Compose project. The project name gives its database and settings volumes their own names instead of reusing the normal development stack:

```sh
docker compose -p pantry-loadtest \
  -f compose.yaml -f compose.dev.yaml -f compose.local.yaml \
  up --build -d --wait
```

The local overlay publishes the Portal on `http://127.0.0.1:8080` and Time Tracker on `http://127.0.0.1:8081`; the development overlay publishes its disposable PostgreSQL database on port `5433`. Create the test dataset in that local database:

```sh
pnpm db:seed:large
```

The seed command appends synthetic data (by default, 20,000 clients, 100,000 visits, and 50,000 time entries). It refuses to run against a non-local database. Do not point it at production or a database containing data you need to preserve.

Create a personal access token for a test Portal account with access to client and visit data and reports at `/portal/access-tokens`. Keep it out of source control. Then run:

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

`PORTAL_BASE_URL` and `TRACKER_BASE_URL` can change the target URLs. Start with a low user count and increase gradually; monitor k6 latency/errors alongside `docker stats`, PostgreSQL health, and the worker’s health. The Compose CPU and memory limits are ceilings, so watch for throttling or OOMs and rerun after adjusting them. Treat these results as workload-specific measurements, not a guarantee of production capacity.

The Compose project and its volumes remain after the test. Stop its containers without deleting its data with:

```sh
docker compose -p pantry-loadtest \
  -f compose.yaml -f compose.dev.yaml -f compose.local.yaml down
```

Only remove its volumes if you intend to discard that isolated test database and settings.
