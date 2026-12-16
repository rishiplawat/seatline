# Seatline

[![Backend verification](https://github.com/rishiplawat/seatline/actions/workflows/backend.yml/badge.svg)](https://github.com/rishiplawat/seatline/actions/workflows/backend.yml)
[![Frontend verification](https://github.com/rishiplawat/seatline/actions/workflows/frontend.yml/badge.svg)](https://github.com/rishiplawat/seatline/actions/workflows/frontend.yml)

A concurrent event-ticket booking simulator for a graduate engineering portfolio.
Fictional seated events, temporary holds, deterministic simulated checkout, booking
history and an organiser summary. **No real payments, tickets or customer records.**
The React/TypeScript/Vite frontend connects to the real Spring Boot backend.

The central demonstration: Alice and Bob compete for the same seat. PostgreSQL
grants exactly one valid allocation. Multi-seat acquisition is atomic. Expiry,
cancellation, durable retries, API restarts and multiple instances preserve ownership.
Redis caches public catalogue content only; live inventory always uses PostgreSQL.

Java 21 · Spring Boot 4.2.0 · Maven Wrapper · PostgreSQL 18.6 · Flyway · Redis 8.4.10
· React 19 · TypeScript · Vite 8 · Tailwind CSS 4 · Playwright
· JUnit/Testcontainers · OpenAPI · JSON logs/request IDs · GitHub Actions.
Dependency versions and container digests are pinned; there are no paid services.

![Seatline discovery screen, captured against the real API](docs/images/discovery.png)

## Quick start (fresh checkout)

Install/start [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/)
using Linux containers and its documented WSL 2 prerequisites. No Kubernetes is needed.
Open a new PowerShell window and check that THIS terminal reaches the engine:

```powershell
docker version
docker compose version
docker info
```

Clone the repository, then run from its root (PowerShell):

```powershell
git clone https://github.com/rishiplawat/seatline.git
cd seatline
Copy-Item .env.example .env
docker compose --profile frontend up -d --build --wait --wait-timeout 120
```

This path needs Git and Docker Desktop with Linux containers and reachable Compose.
No host JDK, Node.js, ignored tools or v0 export is needed. If dependency ports are
occupied, set POSTGRES_PORT=15432 and REDIS_PORT=16379 in `.env`.

**Website: http://localhost:5173** · API: http://localhost:8080/api/v1/events · Swagger UI: http://localhost:8080/docs
· OpenAPI: http://localhost:8080/api/openapi. The demo API and dependencies bind to
loopback through Compose. `.env.example` contains only public fictional demo values.

```powershell
docker compose logs --tail 100 api
docker compose --profile frontend stop # keep containers and demo data
docker compose --profile frontend down # remove project containers/network, keep database data
docker compose restart api   # committed holds, bookings and idempotency survive
```

**Destructive project reset: the next command deletes this project's demo database,
including all fictional bookings and holds.** It does not prune unrelated Docker resources.

```powershell
docker compose --profile frontend down --volumes
docker compose --profile frontend up -d --build --wait --wait-timeout 120
```

Linux/macOS: use the same Compose commands, `cp .env.example .env`, and run Maven as
`cd backend` then `./mvnw -B verify` (first `chmod +x mvnw` if needed). Use PowerShell
7 (`pwsh -File scripts/smoke.ps1`) for the same smoke script, or the OpenAPI UI.

## Build and test

The Docker command above needs no host Node.js or JDK. It builds/checks the frontend
and runs Vite's development server on loopback; this is local demo configuration.
For frontend development on the host, install **Node.js 24 LTS with npm** from
[the official installer](https://nodejs.org/en/download), open a new terminal, and run:

```powershell
docker compose up -d --wait --wait-timeout 120 # API/database/cache only
cd frontend
npm ci
# Optional: Copy-Item .env.example .env.local
npm run dev
```

Stop the Compose frontend first if using host Vite: `docker compose --profile frontend stop frontend`.
Host Vite reads `frontend/.env.local`; Docker uses root `.env`/Compose settings.
`VITE_API_BASE_URL` is the browser-visible URL including `/api/v1`, never a Docker-only
hostname. Default: `http://localhost:8080/api/v1`. When changing `FRONTEND_PORT`, also
set `FRONTEND_ORIGIN=http://localhost:<port>` in root `.env`. Native Vite uses port 5173;
pass `npm run dev -- --port <port>` for another port. Restart Vite after env changes.
Public Vite environment variables must never contain secrets.
Rebuild the Compose frontend after source changes; use host Vite for live editing.

```powershell
cd frontend
npm run format:check
npm run build # strict TypeScript check and production bundle
cd ..
# Disposable, isolated database; Docker required, no host Node/browser install:
docker compose -f compose.e2e.yaml up --build --abort-on-container-exit --exit-code-from browser
docker compose -f compose.e2e.yaml down --volumes
```

Browser tests use Chromium, real API/PostgreSQL/Redis, and an isolated `seatline_e2e`
database with 30-second holds. They reset only that database, after checking its name;
they never use the demo database volume. Tests labelled `[transport]` deliberately
lose real responses or block network delivery, with no fabricated booking successes.
Reports/screenshots/traces are in ignored `frontend/playwright-report/` and
`frontend/test-results/`. The separate frontend CI workflow runs format/build and
the same browser suite; missing backing services fail the job. Nothing deploys.

## Try the website

Browse as Guest; filter by search/category/city and open event details. Choose seats
(selection alone reserves nothing), select Alice, then explicitly reserve. On checkout,
use **Alice (demo)** to fill the card form, then **Pay**. To try a decline, select
Mastercard while keeping Alice's Visa number, then pay. Correct the network to Visa
and retry while the hold is active. Alternatively, change Alice's last card digit
to `1` (`4242 4242 4242 4241`) and click Pay to see a wrong-digits decline with its
reason and request ID. Empty/incomplete numbers still show an inline error. Inspect the
confirmation and My bookings. The Organiser account shows totals and bookings; Remove reservation opens a confirmation dialog for a full refund and seat release.

For contention, use a separate browser/private context as Bob, select the same free
seat in both contexts, then reserve as Alice followed by Bob. Bob sees a conflict;
refreshing shows the new availability. Two tabs in the same browser share the demo
account; use separate contexts for different customers. Reloading checkout preserves
the hold and countdown. Leave it until expiry or cancel to release seats.

Pending write keys/bodies are saved before sending and isolated by account and API
URL. After a connection failure use **Check original reservation/checkout**; do not
clear this site's storage while a result is uncertain. Recovery reuses the saved key.
Booking needs a modern browser with Web Locks and localStorage on localhost/HTTPS;
unavailable/corrupt storage blocks new writes. Clearing storage removes client recovery
references; confirmed bookings remain in server-side My bookings.

The payment form validates name, card length, expiry and security code
(3 digits for Visa/Mastercard, 4 for American Express). Only the selected account and Guest quick-fill profiles
use public test numbers with a generated future expiry. Choosing a card profile never
changes the signed-in account or its permissions. Card fields exist only in component
memory: no storage, logging or transmission; the API still receives only an outcome.
Full-length numbers with invalid checksums or mismatched networks submit DECLINE,
then show the backend-confirmed declined state. A non-sensitive reason code is
retained with pending intents so recovery can show the reason and current request ID.
Reloading clears card fields while preserving the pending key/outcome/reason.

Seat availability refreshes every 15 seconds while visible, and on focus/manual
refresh. “Availability updated” is the last database snapshot time, not a ticking
wall clock. Event start dates are fixed catalogue dates, currently in 2027; they do
not move automatically. A future rolling catalogue should create new occurrences
instead of changing events already referenced by bookings.

## Backend verification

Host builds need a maintained [Temurin JDK 21](https://adoptium.net/temurin/releases/?version=21).
Install/unzip it and set JAVA_HOME for the terminal; Maven itself is downloaded by
the committed wrapper. Docker must be running for full integration verification:

```powershell
cd backend
.\mvnw.cmd -B verify
```

CI runs this full command with real PostgreSQL and Redis containers, then validates
Compose, builds/starts the runtime image, and runs the HTTP smoke script. Missing Docker makes integration verification
FAIL, never silently skip. Nothing publishes images or deploys. See the workflow badges and release evidence for actual CI results.

For unit tests only: `backend\mvnw.cmd -f backend/pom.xml test`. This is not full
verification. Tests deliberately overlap using barriers and PostgreSQL lock blockers,
with separate connections, and assert persisted allocations/bookings. Time is
controlled in test source; there is no production clock-changing endpoint.

## API smoke check (optional)

Use Swagger UI at http://localhost:8080/docs, or run the low-dependency script:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\smoke.ps1
```

Each successful smoke run books one fictional seat. The script demonstrates Alice
winning a hold, Bob receiving a conflict, confirmation replay and owned history.
Backend CI runs it only against its own disposable database. Tokens are intentionally
public: `demo-alice-token`, `demo-bob-token`, `demo-organiser-token`. The API accepts
them only under the explicit demo profile; they are not production credentials.

## Design and handoff

- [Architecture and acceptance plan](docs/architecture.md): lifecycle, lock order,
  expiry races, durable idempotency, guarantees and their limits.
- [Frontend handoff](docs/frontend-handoff.md): endpoints, schemas, tokens, status/error
  codes, seat states, minor-unit money, UTC timestamps and retry semantics.
- [Operational contract v1](docs/operational-contract-v1.md): runtime configuration,
  migrations/seeding, health, cache invalidation, future MCP/preview contracts and
  reproducible failure scenarios.
- [Verification status](docs/status.md): evidence, blockers and next milestone.

The original v0 export remains untouched as ignored local reference material at
`seatline-v0-export/` (this checkout's actual location). Its mock API/store are not
part of the running app. Asset provenance is retained in [frontend/ASSETS.md](frontend/ASSETS.md).
There are no mock booking fallbacks, real payments, ticket delivery or event editing controls. The featured event/filter options and artwork manifest are explicit
presentation configuration, separate from backend data. A generic studio image is
the fallback for unknown artwork keys.

The separate GitHub Pages browser demo, MCP workbench, preview platform, Kubernetes
and cloud infrastructure remain future work. Public deployment needs production
authentication and static-host routing/configuration; this demo is not deployed.
