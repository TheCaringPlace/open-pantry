# Deployment

Open Pantry runs as five Compose services: PostgreSQL, a one-shot initializer, the staff Portal, the volunteer Time Tracker, and the automatic clock-out worker. Portal and Time Tracker are separate Fastify services, each serving its own Vite frontend and registering only its application routes. They share PostgreSQL: the Portal handles staff authentication and writes application settings, and the Time Tracker reads public branding from the database. The included [`compose.yaml`](../compose.yaml) persists the database and uploaded attachments in Docker volumes.

This guide covers two self-hosting approaches:

1. **Cloud Linux VM** — a practical public deployment on a VPS such as DigitalOcean Droplets, AWS EC2, or Hetzner Cloud, using Docker Compose and Caddy for HTTPS.
2. **Homelab or local network** — the same Compose stack on a machine you control, with LAN-only access, VPN access, or optional public HTTPS.

These are deployment patterns, not a managed hosting service. In either case, the operator is responsible for protecting and backing up the client and household information stored by the application.

## Before you deploy

- Use a supported Linux host with Docker Engine and the Docker Compose v2 plugin. Allow enough disk space for the database, backups, and container images.
- Choose the permanent public hostname before first startup. Both apps use the same origin in these examples: `https://pantry.example.org/portal/` and `https://pantry.example.org/time-tracker/`. Replace the hostname with one you control.
- Have a plan for access: private LAN/VPN, or controlled public access over HTTPS. The Portal has sign-in and application roles. The Time Tracker is a kiosk workflow and is not protected by staff sign-in; protect its network exposure accordingly.
- Arrange encrypted, off-host backups of the database and uploaded attachments before entering real data.

## Option 1: Cloud Linux VM

This option keeps the entire Compose stack on one Linux virtual machine and uses Caddy on the host as the public HTTPS reverse proxy. It is straightforward to operate and does not depend on a particular cloud provider.

### 1. Create the VM and restrict network access

Create a Linux VM with a current supported distribution. Give it a stable public IPv4 address. Configure the provider firewall and the host firewall to allow:

- TCP `22` only from administrator IP addresses (or use the provider's managed console / VPN instead).
- TCP `80` and `443` from the internet for Caddy's HTTP-to-HTTPS redirect and HTTPS traffic.

Do **not** open PostgreSQL port `5432`, container port `3000`, or the published Portal/Time Tracker ports to the internet. Docker Compose does not publish PostgreSQL; bind both app ports to loopback as shown below so only the host reverse proxy can reach them.

### 2. Point domains at the VM

At your DNS provider, create records for the names you will use:

| Type | Name     | Value                  |
| ---- | -------- | ---------------------- |
| `A`  | `pantry` | VM public IPv4 address |

If the VM has working public IPv6, add a matching `AAAA` record. Do not publish an `AAAA` record unless IPv6 reaches this host and its firewall permits ports 80 and 443. DNS changes may take time to propagate.

### 3. Get the Compose deployment files onto the host

Install Git, Docker Engine, and the Docker Compose v2 plugin using the instructions for your Linux distribution. Clone this repository onto the VM, then enter its directory. For example:

```sh
git clone https://github.com/TheCaringPlace/open-pantry.git
cd open-pantry
```

Compose pulls the Portal, Time Tracker, initializer, and auto-clockout worker images from GitHub Container Registry; the checkout supplies the Compose configuration and PostgreSQL initialization script. Keep it for future configuration and upgrade steps.

### 4. Create and secure production configuration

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

Use your actual hostname and an administrator email you control. The helper independently generates `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `BETTER_AUTH_SECRET`, `TIME_TRACKER_TOKEN_SECRET`, `BADGE_ENCRYPTION_KEY`, and `BOOTSTRAP_ADMIN_PASSWORD`; keep all generated values. Production requires the Better Auth and Time Tracker secrets to be at least 32 characters. `BETTER_AUTH_SECRET` is used by the initializer and Portal only; `TIME_TRACKER_TOKEN_SECRET` is used by Portal and Time Tracker to sign kiosk credentials. `BADGE_ENCRYPTION_KEY` is a 64-character hexadecimal key used only by the Portal to encrypt badge barcodes. Treat `.env` like a password file: do not commit, email, or put it in a public backup. The helper creates it with owner-only permissions; preserve those permissions.

The bootstrap administrator is created only when the authentication database has no users. Set the intended email before the first launch, sign in with the generated bootstrap password, and then create individual staff accounts with appropriate roles. Public self-registration is disabled. Keep the bootstrap password in a secure password manager and do not share administrator accounts.

SMTP is optional. Configure the `SMTP_*` settings in `.env` if the application must send password-setup emails; see [Environment variables](environment-variables.md). Without SMTP, an administrator can still create accounts, but users will not receive setup or reset email.

### 5. Start the application

Check the Compose configuration, pull the selected images, and start the services:

```sh
docker network inspect caddy_proxy >/dev/null 2>&1 || docker network create caddy_proxy
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
```

The Portal, Time Tracker, initializer, and auto-clockout worker use the `latest` tags published to GHCR by CI. PostgreSQL is pinned by digest in `compose.yaml`, and Dependabot proposes image updates, including major versions. A PostgreSQL major upgrade requires a planned migration of the existing database volume. The Compose resource limits have conservative defaults and can be tuned with the `*_MEMORY_LIMIT` and `*_CPU_LIMIT` variables documented in [Environment variables](environment-variables.md).

Compose first starts PostgreSQL, then runs the `init` service once. Initialization applies pending Kysely migrations for the application schema, runs Better Auth migrations, initializes settings, and creates the bootstrap administrator if the authentication database has no users. Kysely records applied migrations in PostgreSQL so future init runs skip them. The Portal, Time Tracker, and worker wait for successful completion. The initializer exits after completion; it is not a long-running service. Wait for the Portal and Time Tracker to become healthy, and inspect startup or runtime logs with:

```sh
docker compose logs --tail=100 init
docker compose logs --tail=100 portal
docker compose logs --tail=100 time-tracker
docker compose logs --tail=100 auto-clockout-worker
docker compose logs --tail=100 postgres
```

PostgreSQL preloads `pg_stat_statements`, and a fresh database is initialized with the extension enabled. For an existing persistent database, recreate the PostgreSQL container to apply the preload setting, then create the extension once as the PostgreSQL administrator:

```sh
docker compose up -d --force-recreate postgres
docker compose exec postgres psql -U postgres -d pantry -c 'CREATE EXTENSION IF NOT EXISTS pg_stat_statements;'
```

Review statements by cumulative execution time with:

```sql
SELECT calls,
       round(total_exec_time::numeric, 1) AS total_ms,
       round(mean_exec_time::numeric, 2) AS mean_ms,
       rows,
       shared_blks_hit,
       shared_blks_read,
       query
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 20;
```

Statistics begin accumulating after the extension is enabled; they do not include earlier activity.

### 6. Configure HTTPS and reverse proxy

Install Caddy on the VM. Create a Caddyfile (commonly `/etc/caddy/Caddyfile`) that sends each app path to its own service and sends the kiosk API path to the Tracker. Preserve paths (do not strip prefixes):

```caddyfile
pantry.example.org {
    handle /api/time-tracking/* {
        reverse_proxy 127.0.0.1:8081
    }
    handle /api/time-tracking {
        reverse_proxy 127.0.0.1:8081
    }
    handle /time-tracker/* {
        reverse_proxy 127.0.0.1:8081
    }
    handle /time-tracker {
        reverse_proxy 127.0.0.1:8081
    }
    handle /api/* {
        reverse_proxy 127.0.0.1:8080
    }
    handle /portal/* {
        reverse_proxy 127.0.0.1:8080
    }
    handle /portal {
        reverse_proxy 127.0.0.1:8080
    }
    handle {
        reverse_proxy 127.0.0.1:8080
    }
}
```

Replace the sample domains with the DNS names configured above, validate/reload Caddy using your distribution's normal service commands, and confirm the VM firewall allows inbound ports 80 and 443. Caddy obtains and renews TLS certificates automatically once DNS points to the VM and the host is reachable on those ports.

The Portal and Tracker have separate API route sets. The Portal uses `/api/*`; the Tracker's kiosk endpoints use `/api/time-tracking/*`. Route `/api/time-tracking/*` to the Tracker **before** the general `/api/*` rule, as in the example, and preserve the original URI. The Portal's public origin must match `PUBLIC_APP_URL` exactly (`https://pantry.example.org` in this example); do not include a path or trailing slash. This origin is used for authentication and secure session cookies. Keep both apps on HTTPS in production.

Open `https://pantry.example.org/portal/` and sign in with the bootstrap administrator credentials. The Time Tracker is at `https://pantry.example.org/time-tracker/`.

## Option 2: Homelab or local hosting with Compose

The same `compose.yaml` can run on a small home server, NAS that supports Docker Compose, or other always-on Linux machine. A public domain is not required, but the production Compose stack uses secure authentication cookies, so provide HTTPS even for LAN-only or VPN-only access. A private DNS name and a local certificate authority can provide this without making the service public.

### 1. Start the stack

Install Docker Engine and Compose v2, clone the repository, and create `.env` as described in the cloud setup. Set your initial administrator email and the hostname you will actually use. For LAN/VPN hosting, an example might be:

```dotenv
BOOTSTRAP_ADMIN_EMAIL=admin@your-real-domain.org
PUBLIC_APP_URL=https://pantry.home.arpa
PORTAL_PORT=127.0.0.1:8080
TIME_TRACKER_PORT=127.0.0.1:8081
```

Keep the loopback bindings when a reverse proxy runs on the same host. Do not expose the app ports directly: use the HTTPS reverse proxy for browser access.

Start and check the stack:

```sh
docker network inspect caddy_proxy >/dev/null 2>&1 || docker network create caddy_proxy
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
```

### 2. Choose how devices reach it

**LAN-only:** Give the host a DHCP reservation or static address and create a local DNS record (or carefully managed hosts-file entry) for one hostname such as `pantry.home.arpa`. Both apps are available on that host under their distinct paths. Set `PUBLIC_APP_URL=https://pantry.home.arpa` and run a reverse proxy on the host. With Caddy, add `tls internal` to the site block to issue a certificate from Caddy's private CA. Install and trust that CA on every client device; otherwise browsers will show certificate warnings. The private DNS name does not need a public DNS record.

**Remote private access (recommended for a homelab):** Use a VPN such as WireGuard or Tailscale so staff devices join the trusted network, then resolve the service through private DNS. Avoid exposing the database, API, or app ports directly to the internet. The Time Tracker's kiosk workflow should only be available to the devices and networks that need it.

**Public domain access:** Register/use a domain, configure DNS to the public address (or dynamic-DNS name) of your connection, and use a reverse proxy with valid HTTPS certificates. Forward only TCP `80`/`443` to that proxy; do not forward `5432`, `3000`, `8080`, or `8081`. If your ISP uses carrier-grade NAT or does not provide inbound connectivity, use a VPN or a reputable outbound tunnel rather than opening arbitrary ports.

For example, a private Caddy setup uses the same path-based routes shown above, with this site block and internal TLS:

```caddyfile
pantry.home.arpa {
    tls internal
    handle /api/time-tracking/* {
        reverse_proxy 127.0.0.1:8081
    }
    handle /api/time-tracking {
        reverse_proxy 127.0.0.1:8081
    }
    handle /time-tracker/* {
        reverse_proxy 127.0.0.1:8081
    }
    handle /time-tracker {
        reverse_proxy 127.0.0.1:8081
    }
    handle /api/* {
        reverse_proxy 127.0.0.1:8080
    }
    handle /portal/* {
        reverse_proxy 127.0.0.1:8080
    }
    handle /portal {
        reverse_proxy 127.0.0.1:8080
    }
    handle {
        reverse_proxy 127.0.0.1:8080
    }
}
```

Keep the loopback-bound Compose ports. Ensure the host firewall allows only intended LAN/VPN traffic. Set `PUBLIC_APP_URL` to the exact HTTPS Portal origin and use HTTPS for the Time Tracker too. Clients must trust Caddy's local CA; follow Caddy's documentation for securely exporting and installing its root certificate.

### 3. Open the apps

With a reverse proxy, open the configured HTTPS hostname:

- Portal: `https://<hostname>/portal/`
- Time Tracker: `https://<hostname>/time-tracker/`

Configure `PUBLIC_APP_URL` to match the Portal origin exactly (scheme and hostname, without a path or trailing slash).

## Backups, upgrades, and operations

### Back up data

Compose persists the database, including application settings, in the `postgres_data` volume. Back up the database, any uploaded attachments, and a protected copy of the deployment `.env` secrets needed for recovery. Before upgrading from a release that stores settings in files, also back up the legacy `app_settings` volume. Keep backups encrypted and off the deployment host, restrict who can access them, and periodically test a restore. A Docker volume is persistence across container replacement, not a backup. Do not rely on copying a live PostgreSQL volume as your only backup method; use a PostgreSQL-aware dump/snapshot procedure.

The repository includes [`scripts/backup/restore-drill.sh`](../scripts/backup/restore-drill.sh) for validating a restic snapshot that contains a database dump. In an isolated restore, verify that both application data and settings are present.

### Upgrade

Before an upgrade, make and verify a current backup. If your existing `.env` has no `BADGE_ENCRYPTION_KEY`, generate one with `openssl rand -hex 32` and add it before starting the updated Portal. Keep a secure copy of the key separate from database backups; losing it prevents reprinting issued badges. The badge schema upgrade removes test badge records created with the previous hash-only storage.

For the upgrade from filesystem-backed settings, stop the old Portal and Time Tracker with `docker compose stop portal time-tracker` before starting the upgrade so no settings can change during the import. Keep the existing Compose project name and `app_settings` volume. The initializer mounts the volume read-only and imports the JSON settings once, without overwriting existing PostgreSQL settings. If it reports an invalid file, correct it and rerun the initializer before bringing the apps back up. Check `docker compose logs init` and verify the imported settings in the apps before retiring the legacy volume. For non-Compose installations, set `SETTINGS_DIRECTORY` on the initializer to the previous settings directory for the upgrade.

Update the source checkout to the intended release/tag and restart:

```sh
git fetch --tags
git checkout <release-tag>
docker compose pull
docker compose up -d
docker compose ps
```

Review release notes before upgrading. Keep `.env` and volumes intact. Do not run `docker compose down -v` on a live installation; removing volumes deletes persisted data. If rolling back to a release that reads settings from files, it will use the legacy files; changes made in PostgreSQL after the upgrade will not be reflected there.

After the first upgrade to the dedicated tracker signing secret, kiosk setup credentials issued by the previous release are no longer valid. Reconfigure each Time Tracker kiosk with a fresh setup code generated in the Portal. Keep `TIME_TRACKER_TOKEN_SECRET` stable on later upgrades; rotating it invalidates existing kiosk credentials and requires the same re-setup.

### Admin access and sensitive data

- The Portal contains client, household, visit, and potentially financial records. Limit access to the Portal to intended staff, use unique accounts, grant only the needed role permissions, and require strong passwords.
- The Time Tracker is not a staff-login wall. Anyone who can reach its kiosk flow may interact with the public-facing time clock. Use network controls appropriate to the facility and do not treat an obscure URL as access control.
- Do not expose PostgreSQL or the API directly to the internet. Keep OS, Docker, and proxy software updated.
- Keep `.env`, SMTP credentials, database dumps, and backups private. `BETTER_AUTH_SECRET` must remain stable; changing it invalidates existing sessions. Keep `TIME_TRACKER_TOKEN_SECRET` stable too; changing it invalidates kiosk credentials.
- Set up SMTP if users need account setup/password reset emails, and monitor disk usage, service health, and backups.

See [Environment variables](environment-variables.md) for all supported settings and [Solution design](solution-design.md) for the application's authentication and access model.

## Troubleshooting

- **Portal sign-in fails after HTTPS setup:** Check that `PUBLIC_APP_URL` exactly matches the HTTPS origin, then recreate Portal with `docker compose up -d --force-recreate portal`. Check Portal and initializer logs for config or database errors.
- **Time Tracker API calls fail but the page loads:** Check that the reverse proxy routes `/api/time-tracking/*` to port `8081` before the general `/api/*` route, and that it preserves the request path.
- **App services did not start:** Check `docker compose ps` and `docker compose logs init`. A failed initializer prevents dependent services from starting; correct the reported problem and rerun `docker compose up`.
- **Automatic clock-outs are delayed:** Check `docker compose ps auto-clockout-worker` and `docker compose logs --tail=100 auto-clockout-worker`. Only one worker may hold the PostgreSQL advisory lock.
- **Caddy cannot issue a certificate:** Confirm public DNS resolves to this host, inbound 80/443 reach Caddy, and no other service is occupying those ports.
- **Services are unhealthy:** Run `docker compose ps` and inspect `docker compose logs --tail=100 <service>`. Check that the VM has enough disk and memory and that PostgreSQL has completed startup.
- **Changed a database password in `.env` but the API cannot connect:** PostgreSQL initialization variables apply only when the data volume is first created. Changing `POSTGRES_PASSWORD` or `APP_DB_PASSWORD` later does not automatically change the existing database roles; coordinate a database credential rotation rather than deleting the volume.
- **Need to start over:** Removing volumes is destructive. Only use `docker compose down -v` for an installation whose data you explicitly intend to erase, after verifying that no required backup is needed.
