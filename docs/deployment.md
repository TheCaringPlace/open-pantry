---
title: Deployment
---

# Deployment

You can run Open Pantry on a cloud server or a machine at your pantry. Start with two questions: **Where do staff need to sign in?** and **Who will get the pantry running again if the server fails?** Those answers determine how to set up access and backups.

This guide covers two self-hosting approaches:

1. **Cloud Linux VM** — useful when staff need reliable remote access and your site cannot host an always-on server. Pantry devices need working internet access to reach it.
2. **On-site Linux server** — useful when most work happens at the pantry and someone can maintain the machine. A Cloudflare Tunnel works behind most routers without port forwarding. If you need the pantry to keep working through an internet outage, plan a separate LAN-only HTTPS path with local DNS; Cloudflare access itself requires connectivity.

These are deployment patterns, not a managed hosting service. In either case, the operator is responsible for protecting and backing up the client and household information stored by the application.

## Before you deploy

- **Give the apps stable addresses.** Use separate hostnames for the Portal and Time Tracker. Each address serves its own pages and API, and kiosk setup is saved in the browser for that address. Changing it means setting up each kiosk again.
- **Limit who can reach each app.** The Portal requires staff sign-in. The Time Tracker does not, so restrict kiosk access before publishing its hostname. Use [Cloudflare Tunnel with Access](#5-connect-staff-and-kiosk-devices) for browser access, or [Cloudflare Mesh](#private-access-with-cloudflare-mesh) when only enrolled devices should reach the apps. HTTPS protects browser traffic and lets the Portal set secure sign-in cookies.
- **Plan for downtime and recovery.** Name someone to maintain the host and test restores. Use encrypted, off-host backups so a failed disk or lost server doesn't erase both the live records and the backups. Decide how much work the pantry could afford to re-enter after a failure, and schedule backups accordingly.
- **Prepare the host.** Use a supported Linux host with Docker Engine and Docker Compose v2. Allow space for the database, uploaded files, and container images. The included [`compose.yaml`](../compose.yaml) runs PostgreSQL, the initializer, both apps, and the automatic clock-out worker.

## Deploy with Cloudflare

The same setup works on a VM or on-site host. Cloudflare Tunnel connects **outbound** from the server. Browsers reach your organization’s HTTPS hostnames without a public route to the server itself, and Cloudflare Access can check who is allowed through before a request reaches Open Pantry.

### 1. Prepare the host and firewall

Use a supported Linux distribution. Keep inbound web ports closed for Tunnel: there is no need to open or forward ports `80`, `443`, `5432`, `8080`, or `8081` to the internet. Manage the host through your provider console or private administrator access; if you use SSH, restrict it to administrator addresses. If your network filters outgoing traffic, allow the [Cloudflare Tunnel connections](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/tunnel-with-firewall/).

### 2. Verify your domain in Cloudflare

Choose two subdomains you control, for example `pantry.example.org` and `tracker.example.org`. Use a real domain owned by your organization. Cloudflare must verify and activate it before Tunnel can publish those names with HTTPS.

1. If your domain is already **Active** in the Cloudflare account you will use, continue to the next step. Otherwise [add the domain to Cloudflare](https://developers.cloudflare.com/fundamentals/manage-domains/add-site/) and review the imported DNS records against your current provider. Preserve records for your existing sites, mail (`MX` and associated records), and verification (`TXT`).
2. At your domain registrar, replace the current nameservers with the two Cloudflare assigns in the [full DNS setup](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/). If the domain uses DNSSEC, follow Cloudflare’s DNSSEC instructions before changing nameservers so existing services do not stop resolving.
3. Wait until Cloudflare marks the domain **Active**. Check that the existing website and email still work. Leave the two Open Pantry names available for Tunnel to create, and don't point either hostname directly at the server. If activation remains pending, check the exact nameservers at your registrar rather than adding address records for the server.

### 3. Configure Open Pantry

Install Git, Docker Engine, and the Docker Compose v2 plugin using the instructions for your Linux distribution. Clone this repository onto the host, then enter its directory:

```sh
git clone https://github.com/TheCaringPlace/open-pantry.git
cd open-pantry
```

Compose pulls ready-to-run images from GitHub Container Registry; the checkout supplies the deployment configuration and PostgreSQL initialization script. For a predictable production install, choose a release and [pin all four application images](#choose-and-verify-a-release) before starting.

Generate a private `.env` file using the repository helper (Node.js is required):

```sh
node scripts/init-secrets.mjs
```

Edit `.env` and set at least:

```dotenv
BOOTSTRAP_ADMIN_EMAIL=admin@your-real-domain.org
PUBLIC_APP_URL=https://pantry.example.org
PORTAL_PORT=127.0.0.1:8080
TIME_TRACKER_PORT=127.0.0.1:8081
```

Use your actual hostname and an administrator email you control. The helper independently generates `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `REPORT_DB_PASSWORD`, `BETTER_AUTH_SECRET`, `TIME_TRACKER_TOKEN_SECRET`, `BADGE_ENCRYPTION_KEY`, and `BOOTSTRAP_ADMIN_PASSWORD`; keep all generated values. The Portal and Time Tracker refuse to start unless `BETTER_AUTH_SECRET` and `TIME_TRACKER_TOKEN_SECRET` are at least 32 characters. `BETTER_AUTH_SECRET` is used by the initializer and Portal only; `TIME_TRACKER_TOKEN_SECRET` is used by Portal and Time Tracker to sign kiosk credentials. `BADGE_ENCRYPTION_KEY` is a 64-character hexadecimal key used only by the Portal to encrypt badge barcodes. Treat `.env` like a password file: do not commit, email, or put it in a public backup. The helper creates it with owner-only permissions; preserve those permissions.

If you are upgrading an existing deployment, the helper refuses to overwrite your `.env`. Add `REPORT_DB_PASSWORD` (any new random 64-character hex string, for example from `openssl rand -hex 32`) before starting this release; Compose requires it to create the read-only `pantry_reports` role, and the Portal no longer runs reports with the application database account. You should also set `TRUSTED_PROXIES=127.0.0.1,::1` in `.env` (see step 5); without it the apps still run but log a warning that forwarded client-IP headers are trusted from any address.

The bootstrap administrator is created only when the authentication database has no users. Set the intended email before the first launch, sign in with the generated bootstrap password, and then create individual staff accounts with appropriate roles. Public self-registration is disabled. Keep the bootstrap password in a secure password manager and do not share administrator accounts.

The first administrator can sign in without outgoing mail. To add other Portal accounts or send password-reset emails, configure your organization's outgoing mail service (`SMTP_*` in [Environment variables](environment-variables.md)). At minimum, creating a staff account requires a mail server host and sender address. Test setup and reset delivery with a mailbox you control before inviting staff.

### 4. Start the application

Create the shared Docker network if missing. The supplied Compose file expects the network named `caddy_proxy` even when you use Cloudflare instead of Caddy. Then check the configuration, pull the selected images, and start the services:

```sh
docker network inspect caddy_proxy >/dev/null 2>&1 || docker network create caddy_proxy
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
```

Compose starts PostgreSQL, then runs `init` to prepare the database and settings. The Portal, Time Tracker, and worker wait for it to finish so they don't start with a partially prepared database. An initializer that has exited with code `0` is expected (`docker compose ps -a init`). Wait for both apps to show as healthy. If startup stalls, check the initializer log first:

```sh
docker compose logs --tail=100 init
docker compose logs --tail=100 portal
docker compose logs --tail=100 time-tracker
docker compose logs --tail=100 auto-clockout-worker
docker compose logs --tail=100 postgres
```

### 5. Connect staff and kiosk devices

1. In Cloudflare, [create a Tunnel](https://developers.cloudflare.com/tunnel/get-started/) and follow the dashboard's Linux instructions to install `cloudflared` as a service on the **same host** as Open Pantry. This allows it to reach the apps on `127.0.0.1`. Treat the tunnel token like a password and check that the connector is healthy before adding routes.
2. Because `cloudflared` on the same host reaches the apps from a loopback address, add `TRUSTED_PROXIES=127.0.0.1,::1` to `.env` and start the stack once. The apps then trust the tunnel's forwarded client-IP and protocol headers only from the local hop, so per-IP rate limiting and request logs reflect the real client addresses.
3. Before publishing the Tracker hostname, create a [self-hosted Cloudflare Access application](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) for the **whole hostname**, with an allow policy limited to the people or managed devices that run the kiosk. Do the same for the Portal if you want Cloudflare to check access before the Open Pantry sign-in screen. For an Access-protected kiosk, plan who will renew its Access session when it expires. If the kiosk must stay signed into the network without periodic browser sign-ins, use the [Mesh option](#private-access-with-cloudflare-mesh) for that hostname.
4. Add these **Published application** routes to the Tunnel, using your own domain. Skip any hostname you will serve privately over Mesh. Cloudflare creates the DNS records and serves HTTPS to browsers. The `http://` targets below are the local hop from `cloudflared` to the app on the same host.

   | Hostname              | Local service           |
   | --------------------- | ----------------------- |
   | `pantry.example.org`  | `http://127.0.0.1:8080` |
   | `tracker.example.org` | `http://127.0.0.1:8081` |

   Leave the path blank: each hostname must send both its pages and `/api/` requests to the same app. `PUBLIC_APP_URL` must exactly match the HTTPS Portal address staff open, including a port if nonstandard, with no path or trailing slash. The Portal uses it for sign-in and secure session cookies.

5. Open both HTTPS URLs from the intended staff and kiosk devices. From a separate browser without Cloudflare Access authorization, confirm the kiosk hostname requires Access and the app cannot be opened, including its `/api/` paths. Sign in to the Portal with the bootstrap credentials, then [set up the Time Tracker](user-guide.md#set-up-the-time-tracker) and run the [first-day checks](user-guide.md#set-up-the-portal) before entering real records.

### Private access with Cloudflare Mesh

Use Mesh for the Time Tracker, the Portal, or both when all devices that need them can enroll in Cloudflare One. This keeps those hostnames off public Tunnel routes. You can still publish the Portal through Tunnel while keeping only the Tracker on Mesh.

1. [Connect the private network with Cloudflare Mesh](https://developers.cloudflare.com/mesh/get-started/) and enroll the approved staff or kiosk devices. Set policy so only the devices or staff who need the app can reach it.
2. On the host, use an HTTPS reverse proxy on a private address reachable by the Mesh node. Give it a certificate trusted by your devices for each private hostname, using names from a domain your organization controls. Route the Portal hostname to `127.0.0.1:8080` and the Tracker hostname to `127.0.0.1:8081`. Keep the app containers bound to loopback; let the intended private devices reach only the proxy's HTTPS listener.
3. Use your private DNS and [Mesh routes](https://developers.cloudflare.com/mesh/features/routes/) to make those names reach the proxy from enrolled devices. Follow Cloudflare's route and device configuration for the chosen private IP or hostname. Set `PUBLIC_APP_URL` to the private Portal HTTPS address if the Portal uses Mesh. Confirm access from an enrolled device and confirm the private hostname or service is unreachable from an unapproved device. Then complete the same Portal and kiosk checks above.

## Backups, upgrades, and operations

### Back up the installation

Docker volumes survive container replacement, but they can still be lost with the host. A usable backup contains these items from the same recovery point:

| Back up                                                                             | Why it matters                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A PostgreSQL dump of `pantry`                                                       | Holds people, visits, orders, volunteer time, accounts, application settings, and references to uploaded files.                                                                                                                                                                       |
| The `attachment_data` volume                                                        | Holds the uploaded files themselves. A restored record can point to a missing file if you only restore the database.                                                                                                                                                                  |
| Deployment `.env`, Compose files or release and overrides, and access configuration | Recreates the installation. Record the Cloudflare routes and access policies. Keep the saved `BADGE_ENCRYPTION_KEY` to reprint issued badges and the same `TIME_TRACKER_TOKEN_SECRET` to preserve kiosk setup on the original address. Keep secrets in a separately protected backup. |

1. Schedule a short maintenance window. Wait for any initializer to finish, then stop writes with `docker compose stop portal time-tracker auto-clockout-worker`. Leave PostgreSQL running. This keeps the dump, settings, and uploads consistent while you copy them.
2. From the deployment directory, write a custom-format database dump. Use a private staging directory and confirm the dump command succeeds before treating the file as a backup:

   ```sh
   umask 077
   docker compose exec -T postgres pg_dump -U postgres -d pantry -Fc > pantry.dump
   docker compose exec -T postgres pg_restore --list < pantry.dump
   ```

3. Use your host or Docker volume backup tooling to archive `attachment_data` while the apps are stopped. If the installed release still stores settings in files, archive its `app_settings` volume too. Preserve file paths, ownership, and permissions. Label the archives and dump with the same backup date and record the deployed application and PostgreSQL versions. Don't substitute a copy of the live PostgreSQL data directory for the dump.
4. Restart the apps and worker with `docker compose start portal time-tracker auto-clockout-worker`. Copy the backup set to encrypted off-host storage, verify it arrived, and follow your retention policy for staging copies. Assign someone to check that scheduled backups keep succeeding.

### Test a restore

1. Use a separate, access-restricted host or VM with fresh volumes and the same application release and PostgreSQL version. Keep restored records off public routes, use a test hostname with a matching `PUBLIC_APP_URL`, and leave SMTP disabled to avoid sending mail to real users. Keep the original secret values needed to read restored data.
2. Create the required Docker network, then start only PostgreSQL so it creates the empty `pantry` database and its application role. Load the dump as the PostgreSQL administrator into that fresh database:

   ```sh
   docker network inspect caddy_proxy >/dev/null 2>&1 || docker network create caddy_proxy
   docker compose up -d --wait postgres
   docker compose exec -T postgres pg_restore -U postgres -d pantry --exit-on-error < pantry.dump
   ```

3. Restore the attachment archive into the test project's `attachment_data` volume and check that the Portal can read and write it. If the backup comes from a release that stores settings in files, also restore its `app_settings` volume. Run `docker compose up -d portal time-tracker` to run the initializer and start both apps. Keep the automatic clock-out worker off during basic validation so it doesn't change restored open shifts.
4. In the Portal, sign in with an account from the backup. Check a known person and visit or order, open a known uploaded file, verify facility settings, and reprint an existing badge if you use badges. Set up a browser on the test Tracker address with a fresh code and test clock-in and clock-out with a test volunteer. Record the backup date, results, and time to recover. Verify these basics before depending on the backup for a live recovery.

If you use restic, [`scripts/backup/restore-drill.sh`](../scripts/backup/restore-drill.sh) can verify the backup checksums and check that the database dump can be listed. It does not import the database, restore attachments, or verify the apps; use the steps above for a full drill.

### Choose and verify a release

The supplied Compose file uses `latest` for the four application images. CI updates that tag on successful builds from `main`, so checking out a Git release alone does not select matching images. To deploy a specific release, use its Git tag (`vX.Y.Z`) for the Compose files and the version without `v` for the images:

```sh
git fetch --tags
git checkout vX.Y.Z
```

In the same directory as `compose.yaml`, create or update `compose.override.yaml`, replacing every `X.Y.Z` below with the same published version. Compose reads this file automatically with the standard `docker compose` commands in this guide. If you already use an override, merge these image settings into it.

```yaml
services:
  init:
    image: ghcr.io/thecaringplace/open-pantry-initializer:X.Y.Z
  portal:
    image: ghcr.io/thecaringplace/open-pantry-portal:X.Y.Z
  time-tracker:
    image: ghcr.io/thecaringplace/open-pantry-time-tracker:X.Y.Z
  auto-clockout-worker:
    image: ghcr.io/thecaringplace/open-pantry-auto-clockout-worker:X.Y.Z
```

Run `docker compose config --images` before pulling; verify all four application images show the intended version. After startup, run `docker compose ps -a` to confirm the containers, including the exited initializer, use the expected images. PostgreSQL is separately pinned by digest in `compose.yaml`. A change to its major version needs a planned database migration; don't start a different major version against the existing volume.

### Upgrade

Review the release notes, record the currently running versions, and make and verify a current backup. The initializer can change the database during startup, so rolling back the image alone may not undo an upgrade. For a live upgrade, keep the apps and worker stopped after taking the backup until you're ready to start the new release.

If upgrading from a release that stores settings in files, keep the same Compose project name and the existing `app_settings` volume. The initializer mounts the volume read-only and imports legacy settings without overwriting settings already stored in PostgreSQL. For deployments that don't use Compose, set `SETTINGS_DIRECTORY` on the initializer to the previous settings directory. Check `docker compose logs init` and verify the imported settings before retiring the legacy volume. If the initializer reports an invalid file, correct it and rerun initialization before opening the apps. If you roll back to the file-based release, it will read the legacy files; changes made in PostgreSQL after the upgrade won't appear there.

Follow [Choose and verify a release](#choose-and-verify-a-release) to update the checkout and all four image tags, then pull and start:

```sh
docker compose pull
docker compose up -d
docker compose ps -a
```

Check that initialization succeeded, sign in, and verify a key pantry workflow before reopening access. Keep `.env` and volumes intact. Do not run `docker compose down -v` on a live installation; it deletes the database, settings, and uploaded files. Rollback may require restoring the pre-upgrade backup with the previous images and configuration.

If your existing `.env` has no `BADGE_ENCRYPTION_KEY`, generate one with `openssl rand -hex 32` before starting the updated Portal and save it securely. The badge schema upgrade removes test badge records created with the previous hash-only storage.

If upgrading from a deployment that used `/portal/` and `/time-tracker/` on the same hostname, update the reverse proxy and bookmarks to the hostname-based layout above. When moving the Time Tracker to a new hostname, set it up again on each device because the browser saved its facility setup on the old origin.

After the first upgrade to the dedicated tracker signing secret, kiosk setup credentials issued by the previous release are no longer valid. Reconfigure each Time Tracker kiosk with a fresh setup code generated in the Portal. Keep `TIME_TRACKER_TOKEN_SECRET` stable on later upgrades; rotating it invalidates existing kiosk credentials and requires the same re-setup.

### Admin access and sensitive data

- The Portal contains client, household, visit, and potentially financial records. Limit access to the Portal to intended staff, use unique accounts, grant only the needed role permissions, and require strong passwords.
- The Time Tracker is not a staff-login wall. Anyone who can reach its kiosk flow may interact with the public-facing time clock. Use network controls appropriate to the facility and do not treat an obscure URL as access control.
- Do not expose PostgreSQL or the API directly to the internet. Keep OS, Docker, and proxy software updated.
- Keep `.env`, SMTP credentials, database dumps, and backups private. `BETTER_AUTH_SECRET` must remain stable; changing it invalidates existing sessions. Keep `TIME_TRACKER_TOKEN_SECRET` stable too; changing it invalidates kiosk credentials.
- Monitor disk usage, service health, and backups. If resources are consistently exhausted, review the `*_MEMORY_LIMIT` and `*_CPU_LIMIT` settings in [Environment variables](environment-variables.md).

See [Environment variables](environment-variables.md) for all supported settings and [Solution design](solution-design.md) for the application's authentication and access model.

## Troubleshooting

- **Portal sign-in fails after HTTPS setup:** Check that `PUBLIC_APP_URL` exactly matches the HTTPS origin, then recreate Portal with `docker compose up -d --force-recreate portal`. Check Portal and initializer logs for config or database errors.
- **A staff setup email did not arrive or the link expired:** Check whether the account already exists in **Admin → User management**; a mail delivery error can leave the account in place. Check the recipient address and spam folder, correct any SMTP configuration or delivery issue, and have the user choose **Forgot your password?** on the Portal sign-in page to request a fresh link. Create the account after fixing SMTP if it does not exist.
- **The Time Tracker page loads but API calls fail:** Check that all requests to the Tracker hostname, including `/api/*`, reach port `8081`.
- **App services did not start:** Check `docker compose ps` and `docker compose logs init`. A failed initializer prevents dependent services from starting; correct the reported problem and rerun `docker compose up`.
- **Automatic clock-outs are delayed:** Check `docker compose ps auto-clockout-worker` and `docker compose logs --tail=100 auto-clockout-worker`. Only one worker may hold the PostgreSQL advisory lock.
- **A Tunnel hostname does not open:** Confirm the Cloudflare domain is **Active**, the connector is healthy, and the published application route points to the right local port. If you see an Access denial, check the policy and the device or identity the browser is using. If the browser shows a certificate warning, check the hostname and Cloudflare's edge certificate status before proceeding.
- **Services are unhealthy:** Run `docker compose ps` and inspect `docker compose logs --tail=100 <service>`. Check that the host has enough disk and memory and that PostgreSQL has completed startup.
- **Changed a database password in `.env` but the API cannot connect:** PostgreSQL initialization variables apply only when the data volume is first created. Changing `POSTGRES_PASSWORD` or `APP_DB_PASSWORD` later does not automatically change the existing database roles; coordinate a database credential rotation rather than deleting the volume.
- **Need to start over:** Removing volumes is destructive. Only use `docker compose down -v` for an installation whose data you explicitly intend to erase, after verifying that no required backup is needed.
