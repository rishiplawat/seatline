# Operational contract v1

Application version 0.1.0, REST API v1, contract version v1. This document is the
handoff for a future preview platform and diagnostics workbench. Neither is built.

## Runtime and configuration

Java 21; pinned Spring Boot 4.2.0 and springdoc 3.3.0. Maven Wrapper 3.3.4 downloads
Maven 3.9.12 with checksum verification. Boot's BOM pins transitive dependencies.
The shell wrapper can extract the pinned ZIP with the JDK `jar` tool when `unzip`
is absent, and restores the Maven launcher's executable permission. Checksum
verification stays enabled in minimal build images.
Official image tags and manifest digests are pinned in Dockerfile/Compose: Temurin
21.0.13.1+2, PostgreSQL 18.6, Redis 8.4.10. Review patches/digests together when
upgrading; tags alone can be rebuilt. PostgreSQL 18 uses `/var/lib/postgresql` as
the persistent volume mount. No architecture is forced; Docker selects its image.
Compatibility references: [Spring Boot system requirements](https://docs.spring.io/spring-boot/system-requirements.html)
and [springdoc compatibility matrix](https://springdoc.org/#what-is-the-compatibility-matrix-of-springdoc-openapi-with-spring-boot).

| Setting | Local default / purpose |
|---|---|
| API_PORT | 8080, Compose host port on 127.0.0.1 |
| POSTGRES_PORT | 5432, Compose host port on 127.0.0.1 |
| REDIS_PORT | 6379, host dependency port; API container uses internal 6379 |
| SERVER_PORT | 8080, native API port; container fixed at 8080 for health check |
| DATABASE_URL | jdbc:postgresql://localhost:5432/seatline?connectTimeout=3&socketTimeout=15 |
| DATABASE_USER | seatline |
| DATABASE_PASSWORD | Native: required supplied value; Compose: public local demo value |
| REDIS_HOST | localhost natively, redis inside Compose |
| SPRING_PROFILES_ACTIVE | Must explicitly include demo; Compose sets demo |
| HOLD_DURATION | PT5M; allowed PT10S..PT30M |
| CATALOGUE_VERSION | 1, increment on all instances after catalogue changes |
| FRONTEND_ORIGIN | http://localhost:5173, one exact CORS origin |
| FRONTEND_PORT | 5173, optional frontend Compose profile host port on loopback |
| VITE_API_BASE_URL | Browser-visible URL including `/api/v1`; Compose derives localhost + API_PORT unless overridden |

`.env` is Compose interpolation only; native Spring does not automatically load it.
`DATABASE_URL`/REDIS_HOST in Compose refer to service DNS names, independent of host
port overrides. All native backing-service addresses can be overridden. PostgreSQL
pool: max 12, acquisition 3s, statement timeout 10s, inventory lock timeout 3s.
Redis connect/operation timeout 250ms with 5s backoff after cache errors; TTL 60s.
JDBC URL connect/socket bounds must be preserved when overriding the URL.

Only explicit demo authentication is implemented. Non-demo startup fails with a
configuration error, never silently installs demo access. `diagnostic` alone does
not bypass this guard. Future public deployments need a separate authentication
implementation, credentials, TLS, rate limits, and an explicit deployment config.
Do not reuse this loopback demo Compose as a public deployment definition.

## Local frontend runtime

The default `npm run dev`, `npm run build` and Compose frontend remain connected
to Spring Boot with BrowserRouter and base `/`. API failure never selects local data.

### Explicit browser-demo build

From `frontend/`, with Node 24/npm:

```powershell
npm ci
npm run build:browser-demo
npm run preview -- --mode browser-demo --host 127.0.0.1 --port 4173
```

Open `http://127.0.0.1:4173/seatline/`. This build uses Vite mode `browser-demo`,
base `/seatline/`, hash routes such as `/seatline/#/events/<id>`, and the same UI
with an API-shaped IndexedDB adapter. It makes no backend calls; the single banner
identifies bookings as browser-local. Assets/fonts are served from the same base.
The default build excludes this adapter. Do not substitute the browser demo for
PostgreSQL integration tests or shared inventory guarantees.

IndexedDB `seatline-browser-demo-v1:/seatline/`, store `state`, contains local holds,
bookings, refund records and original keyed outcomes in one transactional snapshot.
Transactions serialize competing operations in tabs sharing that origin/profile;
idempotency uses caller/operation/key and canonical input, with historical response
snapshots and fresh request IDs. Existing localStorage pending-intent/recovery logic
is retained under a separate `browser-local:v1:<origin>/seatline/` API namespace.
Only outcome/reason enums are retained, never entered card fields. Card validation,
declines, whole-booking refunds, ownership/role presentation and five-minute expiry
follow the API shapes. The adapter uses device time, not an independent trusted clock.

Separate visitors, devices, browser profiles and private contexts **do not share
authoritative inventory**. Users control all local state and identities; this is
neither server authentication nor a concurrency demonstration between visitors.
Storage eviction/clearing or private-session closure can lose local history and
pending references. No data is synchronized to Spring Boot or a payment provider.
Reset only this demonstration by deleting its named IndexedDB database and its
`browser-local` localStorage entries in browser developer tools; this deletes its
local holds/history. Do not clear normal backend-mode recovery entries by mistake.

`npm run test:browser-demo` builds production output and tests it at `/seatline/`.
Install the matching test browser with `npx playwright install chromium`; on Linux
CI the workflow uses `--with-deps`. Windows may use an installed Edge browser with
`$env:SEATLINE_BROWSER_CHANNEL='msedge'`. These isolated browser tests require no
Docker/database and deliberately reject backend/external requests. Expiry tests
advance Playwright's browser clock; they do not change system time.

[pages.yml](../.github/workflows/pages.yml) verifies the default build plus standalone
journeys, uploads only `frontend/dist` and deploys using GitHub Pages actions on
main. Pull requests verify without publishing. Pages must use **Settings > Pages >
Build and deployment > Source: GitHub Actions**. Existing backend/frontend workflows
continue to verify real services independently. No backend or database is deployed.

### Backend-connected container

`docker compose --profile frontend up -d --build --wait --wait-timeout 120` adds
`seatline-frontend:0.1.0`, builds with pinned Node 24.24.0 and the npm lockfile, checks
TypeScript/production bundling, and serves Vite development on loopback port 5173.
The image health check probes its HTTP root; API readiness is its startup dependency.
No backend migrations or domain behavior changed for frontend integration. Set the
backend's exact `FRONTEND_ORIGIN` when changing the website host/port, and use an API
URL reachable by the browser rather than Docker service DNS. Vite public variables
are not secret storage. The backend-only command/profile continues to work separately.

Future static hosting must serve `frontend/dist/` with navigation fallback to
`index.html` for client routes. Set `VITE_API_BASE_URL` at build time for that bundle;
current Compose uses runtime Vite environment instead. No public deployment, reverse
proxy or browser-only API simulation is included. The browser test contract uses
`compose.e2e.yaml`: separate project/network, tmpfs `seatline_e2e` DB, no host database
ports, 30-second holds and pinned Playwright Chromium. `E2E_API_URL` and
`E2E_DATABASE_URL` are required, not inherited from the demo environment. Its cleanup
`docker compose -f compose.e2e.yaml down --volumes` affects only the test project.

## Build, health, data

From repository root: `docker compose build api`, then
`docker compose up -d --wait --wait-timeout 120`.
Or `docker build -t seatline:0.1.0 backend` and run with an explicit env file,
network, and service URLs. Image entrypoint is Java; no cloud credentials, publishing
or runtime shell setup. Runtime runs as a non-root user. Multi-stage build excludes
tests from the image packaging command; CI runs full tests BEFORE building the image.

`GET /actuator/health/liveness` answers process availability (200/503).
`GET /actuator/health/readiness` includes PostgreSQL and readiness state (200/503).
Neither exposes details or requires credentials. Redis is optional and excluded;
its failure must not withdraw booking readiness. Other management endpoints are
denied. Startup has bounded database retries and Compose health deadlines. Existing
containers are not endlessly restarted by a restart policy.

Flyway V1 creates schema; V3 adds the refund ledger and REFUNDED hold status without
deleting existing bookings. The demo-only migration location adds V2 fictional events
once. Repeated startup validates migration checksums and does not re-seed over
bookings. Never edit an applied migration: add a versioned migration. No Hibernate
DDL, destructive schema auto-generation, or per-request seeding. Catalogue changes
are operator migrations in v1; increment CATALOGUE_VERSION on all instances to
invalidate Redis keys immediately (old keys expire after 60s). Price snapshots in
existing holds remain unchanged. There is no catalogue mutation API.

`docker compose stop` keeps containers and data. `docker compose down` removes this
project's containers/network and preserves its database volume. **Reset deletes
this project's fictional holds/bookings and seed database:**
`docker compose down --volumes`, then `docker compose up -d --build --wait --wait-timeout 120`.
Do not use Docker prune commands. For future previews, assign a unique Compose
project name per environment (`docker compose -p <preview-name> ...`), distinct host
ports, isolated storage, and explicit profile/config. Never share a preview DB with
another environment. No preview orchestration is included.

## Read-only diagnostic contract

- `GET /api/v1/meta`: app/version/API/contract/capabilities, public and no secrets.
- Request/response `X-Request-ID`, structured JSON console logs with requestId,
  method, matched route template, status, errorCode, durationMs. No request bodies,
  bearer tokens, raw URL/query strings, customer IDs or personal data in request logs.
- Errors: `{code,message,requestId}`. 503 is retriable with the original idempotency
  key. Logs are stdout; Compose supplies `docker compose logs api`.
- Organiser-only `/api/v1/organiser/summary`: aggregate inventory/revenue plus
  catalogueCache `{status,failures,lastFailure,optional}`. NO_KNOWN_FAILURE means no
  observed failure, not an active Redis probe. DEGRADED is the last observed
  failure, with fallback to PostgreSQL; a usable cache hit or successful write clears
  it. Malformed or JSON-null entries are also degraded cache failures and fall back.
- Activate `demo,diagnostic` explicitly to register organiser-only
  `GET /api/v1/diagnostics/holds/{id}`. It returns databaseTime, persisted status,
  expiry, selected/allocated counts and booking ID, without customer identity.
  Expired holds can still have persisted ACTIVE status/stale allocations; effective
  validity always uses expiry. There is no unrestricted query endpoint.

These are HTTP read contracts a later MCP workbench may consume. There is no MCP
implementation, distributed tracing, trace lookup, SQL console, shell execution,
public fault injection, or public clock control. Test clock overrides exist only
in test source and cannot be activated in the packaged application.

## Reproducible scenarios

| Scenario | Trigger | Expected observation |
|---|---|---|
| Contention | Alice holds a seat, Bob uses a new key for it | 409 SEAT_UNAVAILABLE, one allocation |
| Atomic conflict | Hold A1; request A1+A2 as Bob | 409; A2 remains available |
| Expiry | Native HOLD_DURATION=PT10S, wait past expiresAt, confirm | 410; seat map AVAILABLE, no booking |
| Cancellation | Cancel, then confirm using a new key | 409 HOLD_CANCELLED |
| Decline | Checkout outcome DECLINE | 402; hold ACTIVE until expiry/cancel |
| Key mismatch | Same caller/key, different seat IDs or outcome | 409 IDEMPOTENCY_CONFLICT |
| Replay | Same key and semantic body twice | Original status/body; replay header true |
| Privacy | Bob retrieves Alice's hold/booking | 404, no owner details |
| Redis outage | `docker compose stop redis`; read catalogue | 200 via DB, summary DEGRADED; booking ready |
| Cache recovery | `docker compose start redis`; access after backoff | Cache access succeeds, status clears |
| PostgreSQL outage | `docker compose stop postgres` | Readiness 503, liveness 200, DB-backed operations 503 |
| Restart | Hold/book, `docker compose restart api`, retrieve | Committed state and key outcomes persist |

Restore stopped dependencies with `docker compose start postgres redis`. Cached
catalogue reads may still succeed during a database outage for up to the TTL;
inventory never does. Testcontainers tests exercise deliberate lock waits rather
than relying on sleeps; the manual expiry scenario deliberately waits in real time.
