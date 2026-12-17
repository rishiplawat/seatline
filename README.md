# Seatline

[![Backend verification](https://github.com/rishiplawat/seatline/actions/workflows/backend.yml/badge.svg)](https://github.com/rishiplawat/seatline/actions/workflows/backend.yml)
[![Frontend verification](https://github.com/rishiplawat/seatline/actions/workflows/frontend.yml/badge.svg)](https://github.com/rishiplawat/seatline/actions/workflows/frontend.yml)

Seatline is a full-stack event booking application with interactive seat selection,
time-limited reservations, card-form validation, booking history and organiser refunds.
A React/TypeScript frontend connects to a Spring Boot API; PostgreSQL transactions
arbitrate competing requests for the same seats.

Payments and refunds use simulated outcomes, identities are demo accounts, and there
is no external payment provider or financial settlement.

**[Try the browser demonstration](https://rishiplawat.github.io/seatline/)** - the
same UI runs entirely in your browser with local holds, bookings and refunds.
Separate visitors do not share inventory. Clearing site data removes this local
history; nothing synchronizes with the backend. The default local application below
continues to use Spring Boot and PostgreSQL, with no automatic demo fallback.

## Implemented features

- Searchable event catalogue with category/city filters and bounded pagination.
- Responsive, keyboard-operable seat maps and explicit reservations for 1-8 seats.
- Atomic multi-seat holds, server-authoritative expiry and customer cancellation.
- Durable idempotency and recovery after lost reservation or checkout responses.
- Card length, expiry and security-code checks, account-specific quick-fill, and
  backend-confirmed declines for complete numbers with incorrect digits or networks.
- Owned booking history and organiser cancellation/full refunds with recorded outcomes
  and atomic seat release.
- Redis catalogue caching with PostgreSQL fallback, structured errors/request IDs,
  health probes, OpenAPI and container-backed automated verification.

**Stack:** Java 21, Spring Boot 4.2, Spring JDBC/Security, PostgreSQL 18.6, Flyway,
Redis 8.4, React 19, TypeScript, Vite 8, SWR, Tailwind CSS 4, JUnit/Testcontainers
and Playwright. Exact dependencies, image references and checksums are recorded in
the build manifests, npm lockfile and Docker definitions.

![Seatline discovery screen, captured against the real API](docs/images/discovery.png)

## Run locally

Install Git and Docker with Compose; Docker Desktop must use Linux containers.
Confirm this terminal can reach the engine with `docker info`. The first build
requires internet access for images and dependencies; host Java/Node installations
are not required.

PowerShell, from a fresh checkout:

```powershell
git clone https://github.com/rishiplawat/seatline.git
cd seatline
Copy-Item .env.example .env
docker compose --profile frontend up -d --build --wait --wait-timeout 120
```

On Linux/macOS use the same commands, replacing `Copy-Item` with `cp`.

- Website: http://localhost:5173
- API catalogue: http://localhost:8080/api/v1/events
- Swagger UI: http://localhost:8080/docs
- OpenAPI JSON: http://localhost:8080/api/openapi

Host ports bind to loopback. If dependency ports are occupied, set
`POSTGRES_PORT=15432` and `REDIS_PORT=16379` in `.env`. `API_PORT` and
`FRONTEND_PORT` are configurable too. When changing the website origin, also update
`FRONTEND_ORIGIN`; the browser-visible API URL must include `/api/v1`.
See the [operational contract](docs/operational-contract-v1.md) for configuration.

```powershell
docker compose logs --tail 100 api
docker compose --profile frontend stop # retain containers and database data
docker compose --profile frontend down # remove containers/network, retain database data
```

**Reset deletes this project's database, including all holds, bookings and refunds:**
`docker compose --profile frontend down --volumes`. Start again using the command
above. No Docker prune commands are needed.

## Try the booking flow

Browse as Guest, open an event and select seats. Selection alone creates no hold.
Choose Alice, reserve explicitly, use Alice's quick-fill card and click Pay. The
confirmation and My bookings read the saved booking from the API.

For a decline, change the final digit to use `4242 4242 4242 4241`, then pay. The
result shows its reason and request ID; correct the number and retry before expiry.
Empty/incomplete numbers produce inline errors. Autofill offers only the current
account and Guest, without changing authentication.

For contention, use separate browser/private contexts as Alice and Bob, select the
same free seat in each, then reserve. One succeeds; the other gets a conflict and
can refresh/reselect. Two tabs in one context share account selection. Reloading an
active checkout preserves its expiry; uncertain writes recover using the original
saved key rather than creating another purchase.

Switch to Organiser, open Remove reservation on a booking and confirm its full refund.
The seats become available and the customer retains a refunded booking in history.

## Engineering choices

PostgreSQL is the inventory authority. Mutations lock affected seat rows in a stable
order, check validity using database time after lock acquisition, and commit all
requested allocations together. A primary key prevents two current allocation rows
for one seat. Confirmation and cancellation follow the same inventory locking protocol.

Caller/operation-scoped idempotency records store request fingerprints and HTTP
outcomes in the same transaction as the mutation. Replays describe the original
outcome, so the client retrieves current hold/booking state before presenting it.
Browser intents are persisted before POST, scoped to account/API URL, and coordinated
across tabs with Web Locks. Card fields remain in component memory; only the outcome
is sent. Refunds are naturally idempotent by booking ID and retain a unique ledger record.

Redis caches event content and catalogue pages for 60 seconds. Live seat maps,
reservations and bookings use PostgreSQL; Redis failure falls back to it. Event
artwork is resolved through a frontend manifest with [asset/licence records](frontend/ASSETS.md).
The [Technical guide](docs/project-guide.md) explains the implementation, trade-offs,
failure cases, evidence and interview questions in detail.

## Verification

Backend checks require JDK 21 and reachable Docker. From the repository root:

```powershell
cd backend
.\mvnw.cmd -B verify
```

Use `./mvnw -B verify` on Linux/macOS. The Maven Wrapper downloads its pinned Maven
distribution and verifies its checksum. `verify` runs unit tests and real
PostgreSQL/Redis integration tests; missing Docker fails rather than silently skipping them.

Frontend checks require Node.js 24 and npm. From the repository root:

```powershell
cd frontend
npm ci
npm run format:check
npm run build
```

From the repository root, run browser checks without host Node/browser installation:

```powershell
docker compose -f compose.e2e.yaml up --build --abort-on-container-exit --exit-code-from browser
docker compose -f compose.e2e.yaml down --volumes
```

This uses a separate `seatline_e2e` database with 30-second holds and resets only that
database. Tests cover competing customers, refunds, expiry, identity isolation and
lost responses against real backend commits. Chromium carries the main coverage;
Firefox/WebKit have representative booking smoke checks. The two GitHub Actions
backend/frontend workflows build/test from fresh checkouts. A separate
[Pages workflow](.github/workflows/pages.yml) verifies and publishes only the
browser-local static demonstration. Revision-specific
[verification evidence](docs/project-guide.md#13-testing-and-evidence) distinguishes
these checks from performance or production-scale claims.

The optional PowerShell [HTTP smoke script](scripts/smoke.ps1) books one seat on the
API it targets; use it deliberately. Native development, ports and troubleshooting
are described in the guide and operational contract.

To build and check the browser demo without Docker, from `frontend/`:

```powershell
npm ci
npx playwright install chromium
npm run test:browser-demo
npm run preview -- --mode browser-demo --host 127.0.0.1 --port 4173
```

The test command builds `frontend/dist` and checks it under `/seatline/`, including
navigation, expiry, checkout/refunds and the absence of backend requests. Open
http://127.0.0.1:4173/seatline/ for preview. For a build alone use
`npm run build:browser-demo`; `npm run build` remains the backend-connected build.
See the [browser-demo operational notes](docs/operational-contract-v1.md#explicit-browser-demo-build)
for persistence, device-clock expiry, reset precautions and Pages configuration.

## Documentation and scope

- [Technical guide](docs/project-guide.md): implementation walkthrough, source map, failure analysis and operational reference.
- [Architecture](docs/architecture.md): lifecycle, transactions and guarantees.
- [Frontend/API handoff](docs/frontend-handoff.md): routes, schemas and recovery semantics.
- [Operational contract](docs/operational-contract-v1.md): configuration, migrations, health and diagnostic interfaces.
- [Development/verification record](docs/status.md): historical checks and environment fixes.

Compose runs a local Vite development server connected to the real API; it does not
serve the production static bundle or constitute a public deployment. Events use
fixed 2027 dates. Refunds cover whole bookings only. GitHub Pages hosts the separate
static browser demo; no API or database is publicly deployed. Event editing, real
identity/payment integrations, throughput benchmarks and production hosting remain
outside the implemented scope.
