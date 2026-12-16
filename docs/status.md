# Backend handoff — 15 December 2026

**The backend milestone and local Docker baseline are implemented and verified.**
The API, PostgreSQL and Redis are running locally through Compose. No frontend,
cloud infrastructure, GitHub publication or deployment is included.

## Implemented

Public searchable/paginated catalogue and uncached seat maps; atomic multi-seat
holds with expiry/cancellation; durable caller/operation-scoped idempotency;
deterministic simulated checkout; private booking history; demo customer/organiser
roles and organiser summaries. PostgreSQL locks and constraints arbitrate inventory
across API instances. Expiry is checked using database time after acquiring locks.

Redis caches catalogue content only, with TTL, versioned invalidation, bounded
timeouts, corruption/outage fallback and degraded diagnostics. OpenAPI, structured
errors/logs, request IDs, liveness/readiness, restricted optional diagnostics,
Flyway migrations/demo seeds, a Dockerfile, Compose and CI configuration are included.
Architecture, frontend and operational handoffs are in the other three documents.

## Checks actually run

Native Windows PowerShell 5.1; installed Temurin **21.0.13.1+2**; Docker Desktop
**4.102.0**, Linux Docker Engine **29.10.1**; Compose **5.8.1**; Maven Wrapper
**3.3.4** with Maven **3.9.12**. Existing project-local tools and caches were preserved.
The agent required execution outside its Windows sandbox to reach Docker's named
pipe; no machine-wide permissions or settings were changed.

| Check | Observed result |
|---|---|
| Full Maven Wrapper `verify` | PASS: 10 unit + 22 integration tests, zero failures/errors/skips |
| Real PostgreSQL contention | One winner, atomic multi-seat rollback, deliberate overlapping lock waits |
| Expiry and terminal-state races | Expiry boundary/post-lock checks and confirm/cancel/expiry races passed |
| Durable retries | Concurrent duplicates, changed fingerprints and confirmation replay passed |
| Ownership and roles | Cross-customer privacy, organiser permissions and fail-closed non-demo config passed |
| Real Redis | Hits, TTL, version invalidation, corruption/outage fallback passed |
| Database health | PostgreSQL failure gives readiness 503 while liveness stays 200 |
| Restart / multiple instances | Committed holds/bookings/replays retained; competing instances enforce ownership |
| Compose configuration | `docker compose config --quiet` passed |
| Multi-stage image | Built successfully; runtime runs as uid 999, not root |
| Compose startup | All three services healthy, with loopback-only host ports |
| HTTP smoke | Alice held Studio A1, Bob received 409, checkout/replay returned the same booking |
| Container restart | Smoke booking remained retrievable after API recreation and restart |
| Swagger / readiness | Swagger UI returned 200; readiness returned UP |

The container smoke booking is `f1d1f620-3820-43e5-bc0f-b7381c89cd80`, available
to demo Alice. It is fictional and consumes one seat in the six-seat fixture.
Earlier native PostgreSQL verification is superseded by the full container-backed run.

Local evidence is in ignored `.tools/full-verification.log`,
`.tools/container-build.log`, `.tools/compose-start.log`,
`.tools/container-smoke.log`, `.tools/container-api.log` and Maven reports under
`backend/target/`. GitHub Actions itself has not run: the repository has not been pushed.
Mockito emits a Java-agent warning and compilation reports Jackson API deprecations;
these did not fail verification. No benchmark or throughput claims are made.

## Issues found and resolved

The minimal Linux JDK build image lacks `unzip`. The generated shell wrapper changed
its download to tar.gz while retaining the pinned ZIP checksum. The wrapper now uses
the JDK's `jar` extractor when needed and restores the launcher's executable bit.
ZIP checksum verification remains enabled; the Docker build exercised this path.

Windows rejected binding PostgreSQL's default host port 5432. The ignored project
`.env` now uses PostgreSQL **15432**, Redis **16379**, and API **8080**. Internal
container service ports remain 5432/6379. No unrelated services were stopped or
machine-wide network settings changed. The API image is explicitly `seatline-api:0.1.0`.

## Start, try, verify

From the repository root, with Docker Desktop running:

```powershell
docker compose up -d --build --wait --wait-timeout 120
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\smoke.ps1
```

Open http://localhost:8080/docs. The smoke script demonstrates a winning hold,
competing conflict, simulated confirmation and identical confirmation replay.
Every successful smoke run books one seat; README describes alternate events/reset.
Stop with `docker compose stop`; committed demo data remains in the project volume.
README explicitly labels the destructive project-data reset command.

To rerun full verification using the installed JDK and preserved Maven caches:

```powershell
$env:MAVEN_USER_HOME = Join-Path (Get-Location) '.tools\maven-home'
$repo = Join-Path (Get-Location) '.tools\m2'
& .\backend\mvnw.cmd -f backend/pom.xml "-Dmaven.repo.local=$repo" -B -ntp verify
```

No environment blocker remains. Production identity, public deployment hardening,
real payments, retention limits, tracing and distributed failover remain outside
scope. Guarantees assume one authoritative PostgreSQL database and writers following
the documented locking protocol. The demo credentials are intentionally public.

Next: establish premium frontend branding, typography, licensed event photography,
discovery/navigation and accessible seat-map design, potentially in v0. Then build
React/TypeScript/Vite against the frontend handoff. The separate GitHub Pages browser
demo, diagnostics MCP workbench and preview platform remain future projects.
