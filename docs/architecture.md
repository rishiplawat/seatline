# Architecture and acceptance plan — contract v1

This milestone is a single Java 21 / Spring Boot modular application, PostgreSQL,
and optional Redis. Packages follow catalogue, reservations, identity, and operations.
There are no real customers, payments, tickets, or external identity services.

## Model and ownership

An event has descriptive catalogue content and event-specific seats (section, row,
label, integer minor-unit price, ISO currency). A hold owns immutable hold-seat price
snapshots. Its lifecycle is ACTIVE → CONFIRMED, CANCELLED, or effectively EXPIRED.
A booking has exactly one hold (unique constraint). Each seat has at most one current
allocation, represented by a primary-keyed allocation table. Expired allocations may
remain physically present until the next acquisition; they are never valid ownership.
Historical hold seats remain for audit and replay. Confirmed allocations do not expire.

Organiser refunds are full-booking operations. V3 adds a unique refund ledger entry
per booking and a terminal REFUNDED hold state. A refund locks sorted inventory rows,
then the hold, records the original price total/currency and database time, and removes
only that hold's allocations in one transaction. Retrying returns the same refund;
it never deletes a replacement customer's allocation. Original booking/price snapshots
remain in history with REFUNDED status. Confirmation cannot revive a refunded hold.
An old confirmation replay still describes its original result: GET current booking.

## Transactions and concurrency

PostgreSQL READ COMMITTED transactions are the inventory arbiter. Every inventory
mutation locks all affected seat rows in ascending UUID order. Confirmation and
cancellation subsequently lock their hold row. Creation never locks another hold;
it removes only expired allocations for the locked seats. No global JVM locks.
The order is idempotency row (if present), seats sorted, then own hold. Read-only
queries take no mutation locks. Database PK/FK/unique/check constraints back the
application invariants. Multi-seat validation precedes all changes; mutations and
idempotency outcomes commit together. Lock/statement timeouts bound contention.

Expiry uses PostgreSQL `clock_timestamp()`, sampled AFTER all mutation locks have
been acquired, never transaction-start `now()`. Tests replace the small database-time
provider with a controlled clock. Confirmation linearises at that post-lock time
check: strictly before expiry may confirm; equality or later is expired. A delayed
cleanup cannot grant extra validity. A transaction that passes the check may commit
after wall-clock expiry; contenders must wait for its locks and then see its booking.
Cancel versus confirm: whichever acquires the seat locks first wins; the loser sees
the committed terminal state. Cancellation is repeatable. No scheduled cleanup is
required; expired state is reclaimed lazily and exposed as EXPIRED on reads.

## Durable retries

Idempotency keys are required for create-hold and simulator confirmation, bounded
ASCII tokens scoped to authenticated caller and operation. Canonical fingerprints
include sorted seat IDs/event or hold ID/simulator outcome. PostgreSQL INSERT ON
CONFLICT followed by SELECT FOR UPDATE serialises duplicates across API instances.
Successes AND expected business failures persist HTTP status and JSON body in the
same transaction. Unexpected infrastructure failures roll back, permitting retries.
Different input is 409. Replay returns the original body/status and an
Idempotency-Replayed header; it describes the original outcome, not current hold
validity. GET the hold/seat map for fresh state. Request IDs always belong to the
current request and are not stored in the replay body. Keys have no automatic expiry
in v1. New confirmation keys still return the existing booking, never another one.
Payment DECLINE returns 402 and keeps the active hold until expiry or cancellation.
Malformed bodies and invalid key syntax are rejected before idempotency processing.

## Access, errors, and cache

Only the explicit `demo` profile installs fixed bearer-token identities (two
customers and an organiser) and seeds fictional data via a profile-only Flyway
location. Without demo the app fails clearly: production authentication is not yet
implemented. Caller IDs and roles come only from verified server-side token mappings.
Owned resources return 404 to other customers. Roles are enforced server-side.
Errors use code/message/requestId with bounded validation and no SQL or credentials.

Redis caches only immutable public catalogue detail and bounded filtered pages:
`catalogue:v1:{catalogue-version}:<SHA256 query or event key>`, 60s TTL. Inventory
and ownership always read PostgreSQL. Catalogue edits are migration/operator managed
in v1: increment CATALOGUE_VERSION on all instances after changes; TTL bounds stale
reads. Cache errors fall back to PostgreSQL with a bounded retry circuit and degraded
diagnostics. Malformed or JSON-null entries also fall back; no null cache value is
treated as authoritative catalogue data. Backoff uses monotonic elapsed time and is
tested across negative clock origins and counter wrap without sleeps.
Redis is excluded from readiness; PostgreSQL is included. Credentials,
request bodies, query strings, and user identities are not written to request logs.

## Acceptance and verification

JUnit/Testcontainers use actual PostgreSQL and Redis, separate transactions, barriers,
and deliberately held database locks to test contention and post-wait expiry. Check
one winner, atomic overlap rollback, invalid input, expiry, confirm/cancel/expiry
races, simultaneous duplicates, conflicting fingerprints, replay, decline, access
control, cache hits/fallback, readiness, and committed state after a new app context.
Full `mvnw verify` must fail when Docker is absent; no H2 substitution or auto-skips.
Refund tests deliberately overlap duplicate refunds and confirmation retries, then
reallocate seats and prove old refund retries cannot release the replacement owner.
Small pure unit tests can run without Docker. A PowerShell smoke script exercises the
HTTP flow and persisted booking. CI executes the full suite on a free Linux runner.

## Integration and limits

REST `/api/v1`, OpenAPI, UTC ISO timestamps, explicit currency and integer amounts
are the React/TypeScript/Vite integration contract. Request IDs correlate structured logs;
there is no distributed tracing. Organiser-only read-only diagnostics exist only with
`demo,diagnostic` profiles. See operational-contract-v1.md for future MCP/preview
contracts. The Vite client keeps public data separate from identity/API-scoped private
caches and durable pending intents. Web Locks coordinate tabs; they supplement, not
replace, database locking. A saved request survives reload and is replayed unchanged
until resolved; booking confirmation requires a successful owned booking read.
An explicitly selected browser-demo build reuses the UI with an IndexedDB adapter
and hash routes for GitHub Pages. It has browser-local inventory and device-clock
expiry; it makes no API calls and is never selected after an API failure. Separate
visitors do not share data or PostgreSQL guarantees. See the
[operational contract](operational-contract-v1.md#explicit-browser-demo-build).
No MCP server, preview platform, cloud backend or Kubernetes is implemented.
Guarantees assume all inventory writers use this locking protocol,
one authoritative PostgreSQL primary, and no external manual corruption. Database
failover/durability depends on PostgreSQL configuration. Throughput benchmarks,
production auth, rate limits, real payment recovery, and retention are future work.
