# Project handoff - 17 December 2026

## Browser-local GitHub Pages demonstration

Implementation revision `9958aea` adds an explicit `browser-demo` build using the
same UI with an API-shaped IndexedDB implementation, base `/seatline/` and hash
routing. Default Vite/Compose builds still call Spring Boot and never fall back
to local data on failure. The existing banner identifies browser-local bookings.
Card fields remain memory-only; local holds/bookings/refunds, idempotency outcomes
and pending references persist without any backend. Separate visitors do not share
inventory, expiry uses device time and clearing storage can lose local history.

GitHub Pages was enabled with Source: GitHub Actions using the existing owner's
permissions. [Pages run 49976843157](https://github.com/rishiplawat/seatline/actions/runs/49976843157)
passed and deployed https://rishiplawat.github.io/seatline/. The default production
build and TypeScript/format checks passed locally. Four standalone production
browser tests passed with installed Edge; the same four passed in CI Chromium.
The navigation/screenshot check was rerun after waiting for catalogue cards and
finishing screenshot animations. The initial preview check caught its missing
`--mode browser-demo`; the network observer was corrected to distinguish navigation
cancellations from actual failures. No failed API calls are replaced with mock success.

The deployed URL was checked in a fresh Edge context: HTTP 200, first-click/detail
refresh, all artwork/fonts, desktop/mobile layout, reservation, wrong-number decline
then successful retry, persisted booking reload, organiser refund and seat release.
All 45 observed requests were same-site static resources; no live backend calls or
console/page errors were observed. Screenshots were inspected. Local Docker was
stopped, so no local backend suites were rerun; existing GitHub backend/frontend
regression workflows ran separately. Normal demo database data was untouched.

For `9958aea`, [backend run 49976842992](https://github.com/rishiplawat/seatline/actions/runs/49976842992)
passed its 10 unit + 24 real PostgreSQL/Redis integration tests, runtime build,
Compose startup and smoke. [Frontend run 49976843016](https://github.com/rishiplawat/seatline/actions/runs/49976843016)
passed formatting/TypeScript/build and the existing 30 real-backend/pure checks,
including representative Firefox/WebKit journeys. These are separate from the four
browser-local tests in the Pages workflow, not evidence of shared visitor inventory.

Earlier sections below record the previous milestones; their browser-demo exclusions
describe those earlier revisions. Current build/storage instructions are in the
[operational contract](operational-contract-v1.md#explicit-browser-demo-build).

## Card-decline refinement

Full-length numbers with incorrect checksum digits now reach the existing backend
DECLINE flow instead of being blocked inline. Empty/incomplete numbers still show
small field errors. The declined section reports the wrong-digits/network reason
and backend request ID; the hold remains active for correction and a deliberate
retry. A reason enum is retained with an uncertain intent so replay after reload
preserves the explanation without storing/transmitting card fields. Backend Java,
schema and the outcome-only payment API are unchanged.
Native TypeScript/production build passed. Eight focused checks passed against the
isolated real backend, including a lost 402 response, same-key replay after reload,
correct reason/request ID, active hold and successful correction with a fresh key.
GitHub backend tests passed, but two runtime image builds failed at the wrapper's
single-attempt wget distribution download. The shell wrapper now prefers curl with
bounded retries and visible errors; pinned version/SHA-256 checks remain unchanged.

## First portfolio release review

This revision adds organiser booking cancellation/full refunds and limits autofill
to the selected account plus Guest. Refunded bookings remain in customer history;
seats are released atomically, revenue is net of refunds, and repeated requests
return the same ledger record. No customer identities are exposed to the organiser.

The local backend `verify` run passed **10 unit + 24 PostgreSQL/Redis integration
tests**, with no failures/skips. New tests deliberately overlap duplicate refunds
and confirmation retries and prove an old refund cannot release newly allocated
seats. The authentication startup test now uses an empty non-demo schema: V3 exposed
its prior dependence on demo-only migration history. The production-auth guard was
not weakened or bypassed.

The browser release run passed 27 of 28 checks, including Firefox and WebKit booking
smokes. Its sole failure was a test helper expecting desktop text after a mobile
viewport change; the corrected refund/autofill check and new lost-refund-response
recovery check both passed in a focused two-test run. Per-test page/console errors and
failed HTTP/network observations are collected; expected business errors and explicit
`[transport]` faults are distinguished from unexpected failures. All application
checks use the isolated `seatline_e2e` database, never the workstation demo database.

Rendered desktop discovery/checkout and the mobile refund dialog were inspected.
The dialog fits the viewport, starts focus on Keep booking, restores focus after
Escape, and prevents duplicate submission. Screenshots in `.tools/release-browser-evidence/`
record the review; the current real-API discovery capture is committed under
`docs/images/`. Test reports/traces remain ignored. Native TypeScript/build/format
checks passed. The fresh-checkout Docker path does not depend on ignored `.tools/`
or reference-export files. Git history and current exclusions were checked for
environment files, downloaded tools, database files and generated output.

GitHub Actions is the clean-checkout verification of each published revision; the
README badges link to the actual backend and frontend runs. Local evidence lives in
`.tools/release-backend-verify.log`, `.tools/release-e2e.log`, and
`.tools/release-refund-browser.log`. The initial release review includes representative
Firefox/WebKit smoke coverage, not a full browser/device/accessibility certification.
The simulator intentionally uses public demo identities, local card validation,
full refunds without a payment provider, fixed 2027 events and local-only Compose.
There is no deployed public API, browser-only mode, event editor or external service.

## Frontend milestone (previous verification)

The premium React/TypeScript/Vite client is implemented and connected to the real
backend. Discovery filters/paging, event details, keyboard/touch seat selection,
explicit 1–8-seat reservation, cancellation/expiry, simulated decline/success,
confirmation, owned booking history and a read-only organiser summary are complete.
The normal Compose application is running at http://localhost:5173; API readiness
is UP at http://localhost:8080/actuator/health/readiness. Demo data was preserved.

Checkout polish now uses a validated card form with quick-fill profiles for Alice,
Bob, Organiser and Guest. Name, Luhn/number format, expiry and CVV errors appear
inline. Network mismatches yield a decline; correcting the form permits a fresh
attempt on the active hold. Card fields stay only in component memory, while the
existing durable outcome/key recovery remains unchanged. Quick-fill does not change
identity/roles. Repeated fictional/simulated copy was removed from the UI, retaining
the top banner and demo account labels. Authored frontend em dashes were replaced
with hyphens, including only our headings in the third-party notices (original
licence texts are unchanged).

Availability now polls every 15 seconds while visible, in addition to focus/manual
refresh; timestamps show the latest server snapshot. Scheduled event dates remain
fixed 2027 seed data. Rolling dates were deliberately deferred so existing bookings
are not silently retimed; a future schedule should introduce new occurrences.

The interrupted v0 export was found at **`seatline-v0-export/` inside this checkout**,
not the suggested sibling path. It contained home/detail styling and partial seat
selection, but mock operations and no completed checkout/booking/organiser routes.
The implementation adapts that styling/artwork to Vite and adds the missing journeys.
All **64 original reference files remain byte-identical**, including asset records.
No Next.js runtime or mock API/store is included in the integrated frontend.
Source alone did not establish the original prototype navigation failure's cause;
React Router anchors now pass the reported fresh-load interaction and history tests.

| Frontend check actually run | Observed result |
|---|---|
| Windows MSI executables | Node 24.24.0 / npm 11.21.3 at `C:\Program Files\nodejs`; current agent PATH was stale, absolute paths worked |
| Native `npm ci` | PASS; locked project-local dependencies, audit reported zero vulnerabilities |
| Native formatting / strict TypeScript / production bundle | PASS: `npm run format:check`, `npm run build` |
| Docker Node build / frontend image | PASS; same pinned Node release; Compose frontend health check healthy |
| Playwright suite | **25 passed, zero failures/skips**: 21 browser/integration checks with real API/PostgreSQL/Redis + 4 pure card-validation tests; one worker, no automatic test retries |
| Live local HTTP checks | Website and direct event URL 200; four catalogue events; API readiness UP; CORS allows `http://localhost:5173` |
| Both Compose configurations / Git exclusions / original export | PASS; disposable E2E DB separate from normal demo data; reference hashes unchanged |

Browser checks include successful booking/retrieval/history, simultaneous Alice/Bob
contexts with a request barrier (201/409 and one persisted allocation), eight-seat
limit/no reservation on selection, duplicate submissions, decline followed by a new
deliberate attempt, cancellation, real 30-second expiry and reload/resume. They also
cover two-tab receipt recovery, delayed history and `/me` identity isolation,
API-base storage namespaces, backend ownership/roles, first-click/direct/refresh/
Back/Forward/keyboard/new-tab navigation, desktop/mobile layouts and seat controls.
The card-form checks cover all four profiles, inline format/expiry/security-code
errors without POST, corrected network mismatch, and a successful mobile checkout.
They verify only `{outcome}` reaches checkout and no card number enters storage.
Pure tests exercise month boundaries, checksum rejection, Mastercard ranges and
future quick-fill expiry across later years. A controlled browser clock verifies
polling requests against the real API without changing server time.

Tests labelled `[transport]` forward writes to the real backend then discard the
responses, or block network delivery. These are simulated transport faults, not
claims of a physical network outage. They assert saved keys precede POST, original
key/body replay, explicit recovery after retries, one persisted booking, and no mock
catalogue/booking fallback. Storage-failure coverage proves no POST is sent when
durable intent persistence fails. Tests reset only the named `seatline_e2e` database.

Initial runs exposed an expiry-refresh guard firing on the timer's initial zero;
the timer now computes immediately from the current hold and reconciles at its real
deadline. Imprecise test selectors and synchronisation were corrected before the
successful final run. Desktop discovery/details, checkout/confirmation and mobile
discovery/seats were captured; representative rendered screens were visually reviewed.

Local evidence: ignored `.tools/frontend-e2e.log`, `frontend-native-install.log`,
`frontend-native-build.log`, `frontend-container-build.log`, `frontend-compose-start.log`
under `.tools/`, plus `frontend/playwright-report/` and `frontend/test-results/`.
No backend Java/migration behavior changed, so the previously verified 32-test backend
suite below was not rerun. Frontend CI is configured but has not run on GitHub.
There was no push or deployment.

Start/stop and both host-Node/Docker development paths are in [README](../README.md).
The current [frontend handoff](frontend-handoff.md) remains the single API/UI contract.
No environment blocker remains. Firefox/Safari, real-device/screen-reader audits and
production deployment have not been verified. Current runtime is the local demo Vite
server. Unknown artwork uses a studio placeholder; featured/filter options are
explicit presentation data. There are no mock booking successes, real payment/ticket
features, organiser editing controls or browser-only GitHub Pages mode. The next
milestone can refine motion/accessibility and static deployment packaging, followed
by the separately labelled browser demo and future engineering integrations.

## Backend milestone — 15 December 2026 (previous verification)

**The backend milestone and local Docker baseline are implemented and verified.**
At that checkpoint the API, PostgreSQL and Redis ran locally through Compose;
the frontend had not yet been implemented. No cloud infrastructure, GitHub publication
or deployment was included.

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
`backend/target/`. At that backend checkpoint, GitHub Actions had not yet run.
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

The frontend work anticipated at that checkpoint is now completed above. The separate
GitHub Pages browser demo, diagnostics MCP workbench and preview platform remain
future projects.
