# Seatline

A concurrent event-ticket booking simulator for a graduate engineering portfolio.
Fictional seated events, temporary holds, deterministic simulated checkout, booking
history and an organiser summary. **No real payments, tickets or customer records.**
This milestone implements the backend; visual design and the React frontend come next.

The central demonstration: Alice and Bob compete for the same seat. PostgreSQL
grants exactly one valid allocation. Multi-seat acquisition is atomic. Expiry,
cancellation, durable retries, API restarts and multiple instances preserve ownership.
Redis caches public catalogue content only; live inventory always uses PostgreSQL.

Java 21 · Spring Boot 4.2.0 · Maven Wrapper · PostgreSQL 18.6 · Flyway · Redis 8.4.10
· JUnit/Testcontainers · OpenAPI · JSON logs/request IDs · GitHub Actions.
Dependency versions and container digests are pinned; there are no paid services.

## Start on Windows

Install/start [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/)
using Linux containers and its documented WSL 2 prerequisites. No Kubernetes is needed.
Open a new PowerShell window and check that THIS terminal reaches the engine:

```powershell
docker version
docker compose version
docker info
```

From this folder:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --build --wait --wait-timeout 120
Invoke-RestMethod http://localhost:8080/api/v1/meta
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\smoke.ps1
```

The execution-policy flag applies only to that PowerShell process. The smoke script
uses built-in .NET HTTP support; it verifies identities, event/seats, hold acquisition,
Bob's 409 conflict, checkout, confirmation replay with the same booking ID, and history.
Each successful run books one fictional seat. The six-seat fixture can be used six
times from a fresh database; pass `-EventId <another-event-uuid>` or reset demo data.
If ports are occupied, change API_PORT/POSTGRES_PORT/REDIS_PORT in `.env`, then pass
`-BaseUrl http://localhost:<API_PORT>` to the smoke script.
The prepared workstation's ignored `.env` uses PostgreSQL port 15432 and Redis
port 16379 because Windows rejected binding PostgreSQL to 5432. The API stays on 8080.

API: http://localhost:8080/api/v1/events · Swagger UI: http://localhost:8080/docs
· OpenAPI: http://localhost:8080/api/openapi. The demo API and dependencies bind to
loopback through Compose. `.env.example` contains only public fictional demo values.

```powershell
docker compose logs --tail 100 api
docker compose stop          # keep containers and demo data
docker compose down          # remove project containers/network, keep database data
docker compose restart api   # committed holds, bookings and idempotency survive
```

**Destructive project reset: the next command deletes this project's demo database,
including all fictional bookings and holds.** It does not prune unrelated Docker resources.

```powershell
docker compose down --volumes
docker compose up -d --build --wait --wait-timeout 120
```

Linux/macOS: use the same Compose commands, `cp .env.example .env`, and run Maven as
`cd backend` then `./mvnw -B verify` (first `chmod +x mvnw` if needed). Use PowerShell
7 (`pwsh -File scripts/smoke.ps1`) for the same smoke script, or the OpenAPI UI.

## Build and test

Host builds need a maintained [Temurin JDK 21](https://adoptium.net/temurin/releases/?version=21).
Install/unzip it and set JAVA_HOME for the terminal; Maven itself is downloaded by
the committed wrapper. Docker must be running for full integration verification:

```powershell
cd backend
.\mvnw.cmd -B verify
```

CI runs this full command with real PostgreSQL and Redis containers, then validates
Compose, builds/starts the runtime image, and runs the HTTP smoke script. Missing Docker makes integration verification
FAIL, never silently skip. Nothing publishes images or deploys. No CI run on GitHub
is claimed until this repository is actually published (it has not been pushed).

For unit tests only: `backend\mvnw.cmd -f backend/pom.xml test`. This is not full
verification. Tests deliberately overlap using barriers and PostgreSQL lock blockers,
with separate connections, and assert persisted allocations/bookings. Time is
controlled in test source; there is no production clock-changing endpoint.

## Optional native fallback (prepared workstation)

Docker Desktop and Temurin JDK 21 are now installed on this workstation. Compose is
the normal runtime. The earlier implementation session also prepared ignored `.tools/` containing a maintained
Temurin JDK 21.0.13+9, Maven, and a native PostgreSQL 18.6 cluster on 127.0.0.1:55432.
These are project-local downloads, not globally installed tools or committed assets.
The cluster uses trust authentication on loopback solely for fictional local data.
Redis is intentionally unavailable in this native path; catalogue fallback is visible.

The following helper works on this prepared workstation and runs the API in the
foreground, in a separate `seatline_demo` schema from the integration-test tables:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-native-demo.ps1
# In another PowerShell terminal:
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\smoke.ps1
```

Ctrl+C stops the API. Stop only this native PostgreSQL cluster using:

```powershell
& .\.tools\postgres\bin\pg_ctl.exe -D .tools/pgdata -m fast -w stop
```

For a fresh checkout, prefer Compose; the ignored binaries are not supplied by Git.
To rebuild/re-run the PostgreSQL suite here without Docker:

```powershell
$env:JAVA_HOME = Join-Path (Get-Location) '.tools\jdk-21.0.13+9'
$env:MAVEN_USER_HOME = Join-Path (Get-Location) '.tools\maven-home'
$repo = Join-Path (Get-Location) '.tools\m2'
& .\backend\mvnw.cmd -f backend/pom.xml "-Dmaven.repo.local=$repo" -B verify '-Dit.test=ReservationIT' '-Dseatline.test.database-url=jdbc:postgresql://127.0.0.1:55432/postgres'
```

That command needs this cluster running. External database test mode is explicit,
uses real PostgreSQL, and **truncates the selected database's simulator tables between
tests**: use a dedicated disposable database only. It does not run the Redis/container
health suite. Exact executed checks and remaining limitations are in [status](docs/status.md).

## Manual API example (PowerShell)

```powershell
$base = 'http://localhost:8080/api/v1'
$alice = @{ Authorization = 'Bearer demo-alice-token' }
$bob = @{ Authorization = 'Bearer demo-bob-token' }
Invoke-RestMethod "$base/me" -Headers $alice
$events = Invoke-RestMethod "$base/events?category=MUSIC&size=10"
$eventId = $events.items[0].id
$map = Invoke-RestMethod "$base/events/$eventId/seats"
$seatId = ($map.seats | Where-Object availability -eq AVAILABLE | Select-Object -First 1).id
$alice['Idempotency-Key'] = [guid]::NewGuid().ToString()
$body = @{ eventId = $eventId; seatIds = @($seatId) } | ConvertTo-Json
$hold = Invoke-RestMethod "$base/holds" -Method Post -Headers $alice -ContentType application/json -Body $body
$bob['Idempotency-Key'] = [guid]::NewGuid().ToString()
# Expected HTTP 409 SEAT_UNAVAILABLE:
try { Invoke-RestMethod "$base/holds" -Method Post -Headers $bob -ContentType application/json -Body $body } catch { $_.ErrorDetails.Message }
$alice['Idempotency-Key'] = [guid]::NewGuid().ToString()
$booking = Invoke-RestMethod "$base/holds/$($hold.id)/simulated-checkout" -Method Post -Headers $alice -ContentType application/json -Body '{"outcome":"SUCCESS"}'
# Replay using the same key/body returns the same booking:
Invoke-RestMethod "$base/holds/$($hold.id)/simulated-checkout" -Method Post -Headers $alice -ContentType application/json -Body '{"outcome":"SUCCESS"}'
Invoke-RestMethod "$base/bookings/$($booking.id)" -Headers $alice
```

Organiser token: `demo-organiser-token`; `GET /api/v1/organiser/summary` is restricted
to its role. Holds/bookings are customer-owned. These published demo tokens are
available only in the explicit demo profile; non-demo startup fails until real auth
is implemented. There is no enterprise identity support or real payment integration.

## Design and handoff

- [Architecture and acceptance plan](docs/architecture.md): lifecycle, lock order,
  expiry races, durable idempotency, guarantees and their limits.
- [Frontend handoff](docs/frontend-handoff.md): endpoints, schemas, tokens, status/error
  codes, seat states, minor-unit money, UTC timestamps and retry semantics.
- [Operational contract v1](docs/operational-contract-v1.md): runtime configuration,
  migrations/seeding, health, cache invalidation, future MCP/preview contracts and
  reproducible failure scenarios.
- [Verification status](docs/status.md): evidence, blockers and next milestone.

No frontend, browser-only demo, MCP workbench, preview platform, Kubernetes or cloud
infrastructure is included. Catalogue images are asset identifiers, not fabricated
photography URLs. Next: establish premium branding, typography, licensed photography,
event discovery and seat-selection visual design, potentially in v0, then implement
the React/TypeScript/Vite client against the stable API. A future GitHub Pages browser
demo must be separately labelled; it will not replace backend correctness.
