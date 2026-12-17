# Seatline technical guide

This is a reference for understanding, demonstrating and discussing the actual
application. The implementation baseline is commit `a793c99` (16 December 2026),
before this documentation update. Source links point into this repository; historical
commits and CI runs are identified where they establish development/evidence claims.
Application code is authoritative when older notes describe an earlier milestone.

The later, explicitly selected browser-demo build reuses the UI with a local
IndexedDB implementation and hash routing. This guide's PostgreSQL guarantees and
backend evidence apply to the default backend-connected mode, not to independent
visitors of that static demo. See the [operational contract](operational-contract-v1.md#explicit-browser-demo-build)
for its build, persistence, deployment and limitations.

## Contents

1. [Rapid recap](#1-rapid-recap)
2. [Product and user journeys](#2-product-and-user-journeys)
3. [Architecture and technology choices](#3-architecture-and-technology-choices)
4. [Database and lifecycle](#4-database-and-lifecycle)
5. [Concurrency and transactions](#5-concurrency-and-transactions)
6. [Idempotency and failure recovery](#6-idempotency-and-failure-recovery)
7. [Refunds](#7-refunds)
8. [Frontend implementation](#8-frontend-implementation)
9. [Payment form](#9-payment-form)
10. [Backend implementation](#10-backend-implementation)
11. [Redis](#11-redis)
12. [Docker local execution and CI](#12-docker-local-execution-and-ci)
13. [Testing and evidence](#13-testing-and-evidence)
14. [Development history and engineering challenges](#14-development-history-and-engineering-challenges)
15. [Interview preparation](#15-interview-preparation)
16. [CV preparation](#16-cv-preparation)

## 1. Rapid recap

### Thirty seconds

Seatline is a React/TypeScript and Spring Boot event-booking application. Customers
choose seats, reserve them temporarily, check out and retrieve bookings. Organisers
can cancel whole bookings and record refunds. Its central engineering problem is
competing customers: PostgreSQL row locks, transactions and constraints permit one
valid owner of a seat. Durable idempotency and browser recovery handle repeated or
lost requests. Payment outcomes and identities are simulated, with no payment provider.

### Two minutes

The browser renders catalogue data and an accessible seat map, but selecting a seat
does not reserve it. An explicit POST holds 1-8 seats atomically: either the entire
set is obtained or none is allocated. The API locks seat rows in sorted UUID order,
then checks availability against PostgreSQL's current time. Confirmation uses that
same inventory protocol and checks expiry after waiting for locks. A primary key
on the allocation table prevents duplicate current seat allocations.

Hold creation and checkout require keys scoped to caller and operation. The server
stores a canonical request fingerprint and the original HTTP outcome in PostgreSQL,
inside the mutation transaction. If the server commits but its response is lost,
the browser replays its saved key/body to recover the outcome. It then retrieves
current state because an old success may describe a hold that has since expired or
a booking that has since been refunded. Browser Web Locks coordinate tabs; database
locks enforce correctness across API instances and independent browsers.

Redis caches catalogue content, not inventory. Failures fall back to PostgreSQL.
Refunds have their own durable, unique-per-booking ledger record; seat release and
refund recording commit together. Docker Compose runs all components locally, while
JUnit/Testcontainers and Playwright exercise real backing services, contention,
ownership and deliberately lost responses.

### What is established today

| Implemented capability                                                    | Main qualification                                                                                                    |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Catalogue, details, seat selection, holds, checkout, confirmation/history | Scheduled events are fixed seed records dated in 2027.                                                                |
| One current valid allocation per seat; atomic multi-seat acquisition      | Assumes the documented database locking protocol and one authoritative primary.                                       |
| Expiry, cancellation and full-booking refunds                             | Expiry is effective without scheduled cleanup; refunds are not financial settlement.                                  |
| Durable replay and request recovery                                       | Depends on committed database data and retained browser references; not a distributed exactly-once delivery protocol. |
| Server roles/ownership                                                    | Fixed public demo bearer tokens, not production login.                                                                |
| Validated card form and declines                                          | Local classification feeds an outcome-only API, not card authorisation.                                               |
| Docker/CI and real-service tests                                          | No measured throughput, production-scale claim or public backend service.                                             |

### Ten-minute reading route

Read sections 4-7 for the difficult correctness questions. Then inspect
[Reservations.java](../backend/src/main/java/dev/seatline/reservations/Reservations.java),
[Idempotency.java](../backend/src/main/java/dev/seatline/reservations/Idempotency.java),
[booking-flow.ts](../frontend/src/lib/seatline/booking-flow.ts) and
[ReservationIT.java](../backend/src/test/java/dev/seatline/ReservationIT.java).
Use section 9 to refresh payment semantics, section 13 for defensible evidence,
and the questions in section 15 to practise explaining trade-offs aloud.

## 2. Product and user journeys

### Identities and permissions

| Identity    | Can do                                                                                                         | Cannot do                                                                       |
| ----------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Guest       | Browse/filter events and inspect/select seats locally                                                          | Create holds, confirm payments, read private history or use organiser endpoints |
| Alice / Bob | Reserve, retrieve/cancel own holds, check out, read own bookings including refunded history                    | Read the other customer's resources or initiate organiser refunds               |
| Organiser   | Inspect aggregate inventory/revenue, page through bookings without customer identities, refund a whole booking | Perform customer hold/checkout operations or edit events/prices                 |

The account switcher uses public tokens `demo-alice-token`, `demo-bob-token` and
`demo-organiser-token`. The API's `GET /api/v1/me` confirms `{id,role,mode}`; there
is no guest token, signup, password, refresh-token endpoint or enterprise identity.
Guest is an anonymous browsing mode, not a fourth authenticated backend user.
Role checks are enforced by [DemoSecurity.java](../backend/src/main/java/dev/seatline/identity/DemoSecurity.java),
not by trusting a browser-supplied user ID. Other customers' private resources return
404; wrong roles return 403. Demo tokens deliberately allow identity switching and
are unsuitable for deployment as real authentication.

### Normal route

1. `/`: discovery fetches `GET /api/v1/events`. Text search matches title/description;
   category and city are exact, case-insensitive filters. Pagination is zero-based.
2. `/events/:id`: details and prices come from Event and SeatMap reads. Event UUIDs,
   not slugs, identify routes. Venue data is just `venue` and `city` strings.
3. `/events/:id/seats`: choosing up to eight available seats updates React state
   only. Other customers can still acquire them.
4. Reserve: the browser saves an intent/key, then `POST /holds` creates server state.
   A conflict refreshes the map; no subset of a losing multi-seat request is retained.
5. `/holds/:id`: the owned hold supplies selected price snapshots, total and expiry.
   The card form determines an outcome; the API decides whether the hold can confirm.
6. `/bookings/:id`: confirmation requires an owned booking read. `/bookings` pages
   through history, fetching event descriptions separately for display.

Choosing an identity calls `/me`, but does not create an inventory allocation.
Catalogue/seat-map GETs read business state; eligible catalogue GETs may populate
Redis as a cache side effect. The business writes are reserve POST, checkout POST,
hold DELETE and organiser refund POST. Editing card fields is not a server write.

### Non-success journeys

- A decline is a definite HTTP 402 outcome. The hold stays active until expiry or
  cancellation. Correcting details and intentionally paying again uses a new key.
- Expiry stops new confirmation. A displayed zero triggers reconciliation; it does
  not determine the result of an already submitted checkout.
- Customer cancellation releases an unpaid owned hold. A confirmed booking needs
  the organiser refund operation instead.
- Refund confirmation releases all seats in a booking and retains history. The UI
  shows cancelled/refunded state, rather than continuing to display a live booking.
- Network loss shows recovery controls. The client retains the original operation
  instead of interpreting a missing reply as a failed purchase.

### Concrete API exchange

All paths below are relative to `http://localhost:8080/api/v1`. The six-seat fixture
event is `10000000-0000-0000-0000-000000000004`; Studio A1 is
`20000000-0000-0000-0000-000000000001`, currently priced at 2500 GBP minor units.
Availability must be read first; an example ID is not a guarantee it remains free.

```http
POST /api/v1/holds
Authorization: Bearer demo-alice-token
Content-Type: application/json
Idempotency-Key: alice-hold-example-001

{"eventId":"10000000-0000-0000-0000-000000000004","seatIds":["20000000-0000-0000-0000-000000000001"]}
```

The response is HTTP 201 with `id,eventId,status,createdAt,expiresAt,currency,
totalMinor,seats`. Substitute its hold ID in the next request; use a separate key:

```http
POST /api/v1/holds/{holdId}/simulated-checkout
Authorization: Bearer demo-alice-token
Content-Type: application/json
Idempotency-Key: alice-confirm-example-001

{"outcome":"SUCCESS"}
```

HTTP 200 returns `id,holdId,eventId,confirmedAt,currency,totalMinor,seats,status,
refundedAt`. A new booking has `status: CONFIRMED` and `refundedAt: null`. Retrieve
it with `GET /bookings/{id}`. `DECLINE` instead returns the structured 402 error.
These HTTP transcripts are templates, not commands already executed by this guide.
Detailed schemas/error codes remain in the [frontend handoff](frontend-handoff.md).

## 3. Architecture and technology choices

```mermaid
flowchart LR
    Browser[React and TypeScript browser] -->|JSON REST and bearer token| API[Spring Boot API]
    Vite[Vite development server] -->|JS CSS artwork and fonts| Browser
    API -->|JdbcTemplate and transactions| PG[(PostgreSQL)]
    API -->|Catalogue reads only| Redis[(Optional Redis)]
    Flyway[Flyway migrations] --> PG
    Tests[JUnit and Playwright] -->|Isolated real services| API
```

This is a modular application, not a microservice fleet. Backend capabilities are
grouped under `catalogue`, `reservations`, `identity`, `operations` and `api` in
[the Java source tree](../backend/src/main/java/dev/seatline). PostgreSQL is the
durable authority. Redis can disappear without changing who owns a seat.

| Choice                      | Role here                                                                 | Alternative / trade-off                                                                                     |
| --------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| React + TypeScript          | Interactive selection, forms, routes and typed API boundaries             | More client recovery/state work than server-rendered pages; types alone do not validate every HTTP payload. |
| Vite + React Router         | Portable client build/dev server and anchor navigation                    | Static production hosting will need route fallback; no Next.js server runtime is required.                  |
| SWR                         | Cached reads, request deduplication and revalidation hooks                | Adds cache lifecycle/invalidation concerns; it is not a durable store.                                      |
| Spring Boot + MVC/Security  | Embedded HTTP server, JSON binding, validation, role/filter configuration | A full framework, with explicit configuration needed to keep demo access separate.                          |
| Spring JDBC + explicit SQL  | Visible inventory locks and transaction decisions                         | More SQL/row mapping than an ORM; no JPA/Hibernate entity model is present.                                 |
| PostgreSQL                  | Relational constraints, transactions, row locks and database time         | Shared primary contention/availability becomes the boundary as API replicas grow.                           |
| Flyway                      | Repeatable versioned schema/seed changes                                  | Applied migrations must not be edited; changes require new versions.                                        |
| Redis                       | Optional short-lived catalogue read acceleration                          | More connections and failure paths; deliberately excluded from inventory ownership.                         |
| Docker Compose              | Repeatable local API/database/cache/frontend networking                   | Local configuration, not a production orchestration/deployment platform.                                    |
| Testcontainers + Playwright | Real database/cache tests and browser-to-API verification                 | Docker/images are required; no H2 substitution hides SQL/concurrency differences.                           |

There are three different browser/server storage concerns. React state holds the
current selection/card fields; SWR stores read responses in browser memory; localStorage
persists selected identity and pending-operation references. Redis is a fourth,
separate cache on the server side and never stores those private browser operations.
PostgreSQL is the durable business store underneath all of them.

## 4. Database and lifecycle

The actual schema is defined by
[V1 inventory](../backend/src/main/resources/db/migration/V1__inventory.sql),
[V2 demo catalogue](../backend/src/main/resources/db/demo/V2__fictional_catalogue.sql)
and [V3 refunds](../backend/src/main/resources/db/migration/V3__booking_refunds.sql).
V2 is loaded only in the explicit demo profile; V1/V3 are general migrations.

```mermaid
erDiagram
    event ||--o{ event_seat : contains
    event ||--o{ seat_hold : concerns
    seat_hold ||--|{ hold_seat : snapshots
    event_seat ||--o{ hold_seat : history
    event_seat ||--o| allocation : current_owner
    hold_seat ||--o| allocation : permits
    seat_hold ||--o| booking : confirms
    booking ||--o| booking_refund : refunds
```

`idempotency` is logically associated with callers/operations but has no foreign key
to a user table: there is no such table. A primary key uniquely identifies a row;
foreign keys require referenced rows to exist; unique/check constraints reject
duplicate relationships or invalid field values even if application code makes a mistake.

| Table            | Actual purpose and important constraints                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `event`          | UUID PK, unique slug, title/category/description, venue/city, `starts_at`, artwork key and three-uppercase-letter currency.                                             |
| `event_seat`     | UUID PK; FK to event; section/row/label, x/y, nonnegative integer price. Unique event/section/row/label and `(id,event_id)`. This is inventory, not ownership.          |
| `seat_hold`      | UUID PK, customer ID string, event FK, stored status, creation/expiry times; expiry must exceed creation; unique `(id,event_id)`.                                       |
| `hold_seat`      | Historical chosen seats and price snapshots. PK `(hold_id,seat_id)`; composite FKs to hold/event and seat/event prevent mixed-event relationships.                      |
| `allocation`     | Current pointer from a seat to a hold. PK `seat_id` permits one current row per seat. Composite FK `(hold_id,seat_id)` requires that seat to be in the hold.            |
| `booking`        | UUID PK, unique hold FK and confirmation time. One booking per hold; no price, customer or status columns duplicated here.                                              |
| `idempotency`    | PK `(caller,operation,key)`, SHA-256 fingerprint, original HTTP status/body and creation time. Status/body are either both absent or a completed 200-499 response pair. |
| `booking_refund` | UUID PK, unique booking FK, refund time, nonnegative amount and explicit currency. One full-refund ledger entry per booking.                                            |

Indexes support allocation-by-hold and holds-by-customer access. Explicit SQL joins
assemble API DTOs (data transfer objects); the JSON representation is not a direct
copy of a single database row.

### Stored and derived states

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: reserve
    ACTIVE --> CONFIRMED: successful checkout before expiry
    ACTIVE --> CANCELLED: customer cancellation
    ACTIVE --> EXPIRED: effective at expiresAt
    CONFIRMED --> REFUNDED: organiser full refund
```

Stored hold statuses are ACTIVE, CONFIRMED, CANCELLED and, after V3, REFUNDED.
EXPIRED is derived: a persisted ACTIVE hold with `databaseNow >= expires_at` is
returned as EXPIRED. No EXPIRED value is written to the status column. An old
allocation can remain physically stored after expiry; effective ownership has ended.
The next acquisition deletes stale allocations for the seats it has locked.

Public seat availability is also derived. CONFIRMED allocation means BOOKED;
unexpired ACTIVE allocation means HELD; otherwise AVAILABLE. The public map does
not identify the holder. Selected and Held by you are frontend overlays, the latter
based on an owned hold read. HELD alone must never be treated as proof of ownership.

Booking JSON status is CONFIRMED or REFUNDED, derived from the presence of a refund
record. Its nullable `refundedAt` is read from that record; there is no `booking.status`
column. Refunded bookings remain to preserve the original purchase history, its price
snapshots and the relationship to the refund. They do not retain live seat ownership.

### Money and event data

Amounts are integer minor units: 2500 GBP is GBP 25.00. Java uses `long`; current
seeded values fit JavaScript safe integers. Hold totals sum `hold_seat.price_minor`,
not the latest catalogue seat prices. Booking seats contain `id,section,row,label,
priceMinor`, without map coordinates/availability. Event title/venue/date are fetched
by `eventId`, not frozen in the booking.

Be precise about snapshots: seat prices are stored per hold, while hold/booking
currency is joined from `event`; there is no separate immutable currency snapshot
on `booking`. The refund ledger records the amount/currency used when refunding.
The current application has no event/currency-editing endpoint. An implementation
supporting such edits would need to address historical currency/event semantics.

PostgreSQL columns use `timestamptz`; API timestamps are UTC ISO-8601 instants. Event
display is formatted in Europe/London with a timezone label. The three main events
have 96 seats each, Stalls/Balcony rows A-D with seats 1-12. Contention Lab has six
Studio seats. Dates are fixed 2027 seed data, not automatically advanced every year.

## 5. Concurrency and transactions

An atomic operation changes all of its business state or none of it. A transaction
groups database statements into one commit/rollback boundary. Seatline uses
`TransactionTemplate` with Spring JDBC; the normal isolation assumption is
PostgreSQL's default READ COMMITTED, where each statement sees committed data as
of its execution. The code does not explicitly set a different isolation level.

### Alice versus Bob for A1

```mermaid
sequenceDiagram
    participant A as Alice API request
    participant DB as PostgreSQL
    participant B as Bob API request
    A->>DB: lock idempotency A; lock seat A1
    B->>DB: lock idempotency B; request lock A1
    Note over B,DB: Bob waits for the seat row lock
    A->>DB: sample time; validate; insert hold, snapshot, allocation and outcome
    A->>DB: COMMIT
    DB-->>B: acquire A1 lock
    B->>DB: sample fresh time; inspect allocation
    B->>DB: store 409 outcome with no inventory changes; COMMIT
    Note over A,B: If Alice has expired by Bob's post-lock check, Bob may acquire instead
```

The implementation's locking query is small and explicit:

```sql
select event_id from event_seat
where id in (/* bound placeholders */)
order by id for update;
```

`FOR UPDATE` takes row locks held until transaction completion. This is pessimistic
concurrency control: operations wait before mutating shared inventory, rather than
optimistically attempting a write and retrying a version mismatch. Sorting UUIDs
gives overlapping multi-seat operations a consistent lock order; it is not sorting
by section/row label or by the request body's seat order.

### Mutation order and boundaries

| Operation      | Transaction and lock sequence                                                                                                                                                                   |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create hold    | Idempotency transaction: reserve key row, lock sorted seat rows, validate event/occupancy with fresh time, replace stale allocations, insert hold/snapshots/allocations, store outcome, commit. |
| Confirm        | Idempotency row, ownership check, sorted seat rows, own hold row, effective/terminal state and fresh expiry check, allocation count check, booking/state update, outcome, commit.               |
| Cancel hold    | Transaction: ownership check, sorted seat rows, own hold row, terminal/expiry check, set CANCELLED and delete allocations for that hold.                                                        |
| Refund booking | Transaction: find booking/hold, sorted seat rows, hold row, existing refund/state check, record full refund, set REFUNDED and delete that hold's allocations.                                   |

Ownership pre-reads and immutable hold-seat reads do not establish validity before
locks; the critical state/time checks happen after locking. Creation does not lock
the old holder's hold row, avoiding a reverse dependency while reclaiming expiry.
No global Java lock or Redis lock arbitrates inventory.

All selected seat IDs must be distinct, valid and belong to the requested event.
The server locks the whole requested set and checks for any valid allocation before
writing. For Alice requesting A1+A2 and Bob requesting A2+A3, only one may acquire
A2; the loser does not retain its otherwise free seat. Allocation PK/FK constraints
are additional protection, not a replacement for the complete lifecycle checks.

The idempotency handler catches expected business `ApiException`s to store negative
outcomes. It does not automatically roll back an expected failure: current mutation
methods deliberately validate before their writes. SQL/infrastructure exceptions
escape the handler and roll back the transaction. A future change that throws an
expected exception after partial writes would need a careful transaction review.

### Why time must be sampled after locks

[DatabaseTime.now()](../backend/src/main/java/dev/seatline/reservations/DatabaseTime.java)
executes `select clock_timestamp()`. PostgreSQL transaction-start `now()` would stay
at the old transaction time while a request waits. A pre-lock application clock check
has the same stale-check problem. A hold expiring at 12:05 must not be confirmed by
a request that started at 12:04:59 but acquired the inventory lock at 12:05:01.

Confirmation linearises at its post-lock expiry decision: the operation has a
specific point at which it is accepted as valid. Strictly before expiry may succeed;
equality/later returns 410. A transaction that passes that check can commit after
the displayed deadline. Another requester waits for its locks, then sees the
committed result. Cancellation/confirmation races similarly have one terminal winner.

New confirmations on CONFIRMED holds return their existing booking. CANCELLED and
REFUNDED holds cannot become new confirmed bookings. An original keyed success may
still replay after a refund; that is an historical response, not a state transition.

### Bounds and guarantee limits

Mutation transactions set `lock_timeout = '3s'`; database connections initialise a
10-second statement timeout. Hikari's pool is at most 12 connections per API process,
with a 3-second acquisition wait. The default JDBC URL also bounds connect/socket
waits to 3/15 seconds. Timeouts become structured database-unavailable/busy errors;
they do not bypass locks. See [application.yml](../backend/src/main/resources/application.yml).

Multiple API instances use the same database locks/constraints, so ownership does
not depend on which JVM handles a request. More replicas do not remove a hot seat's
serialization bottleneck. The guarantees assume one authoritative PostgreSQL primary,
the documented write protocol and no manual corruption. Primary failover, replication
lag, database loss and capacity limits are not solved by these application tests.
READ COMMITTED read-only pages/summary queries are not a promised global transaction
snapshot; displayed availability can change immediately after a read.

## 6. Idempotency and failure recovery

Idempotency means a repeated logical request has a stable recorded outcome rather
than creating another business effect. It is implemented in
[Idempotency.java](../backend/src/main/java/dev/seatline/reservations/Idempotency.java),
not an in-memory HTTP response cache.

### Server protocol

The key is 1-100 ASCII letters/digits or `_ . : -`. The primary-key scope is
`(caller,operation,key)`. Operations are `create-hold` and `confirm`; confirmation
keys are operation-scoped across holds, not automatically scoped per hold.
Canonical input is event ID plus sorted seat-ID strings for creation, or hold ID
plus SUCCESS/DECLINE for confirmation. Its SHA-256 hash is the request fingerprint.
Seat order is immaterial; changing event, seats, hold or outcome is not.

The coordination SQL is:

```sql
insert into idempotency(caller,operation,key,fingerprint)
values (?,?,?,?) on conflict do nothing;

select fingerprint,http_status,body from idempotency
where caller=? and operation=? and key=? for update;
```

Concurrent duplicates contend on the same database key/row. After the winner
commits, the follower compares fingerprints and returns stored HTTP status/body.
Different input gives 409 IDEMPOTENCY_CONFLICT. A rolled-back first transaction
does not leave a committed success record; a later request can execute.

Successes and expected business failures are durable. For example a stored 409 seat
conflict continues to replay even if those seats later become free. Malformed input
rejected before idempotency processing is not necessarily recorded. Keys have no
automatic expiry or cleanup policy in this version.

### Replay versus fresh state

`Idempotency-Replayed: true` means the original HTTP body/status was returned. A
replayed 201 may say ACTIVE after that hold expired. A replayed booking may predate
a refund. Read `GET /holds/{id}` or `GET /bookings/{id}` to establish current state.
Errors are wrapped with the current response's request ID; that correlation ID is
not frozen into the stored business-failure body.

If a transaction commits but the API process crashes before sending its response,
inventory and outcome still commit together. Replay recovers the hold/booking ID.
If the process dies before commit, PostgreSQL rolls back; replay can perform the
request. This provides at-most-one committed business effect under the protocol,
not exactly-once HTTP delivery and not protection against losing the database itself.

### Browser persistence and tab coordination

[client-store.ts](../frontend/src/lib/seatline/client-store.ts) saves records under:

```text
seatline.client.v2:<encoded API base>:<caller>:<kind>:<resource ID>
```

Kinds distinguish reserve, checkout, known hold and known booking references.
The single pending reserve record retains `{key,eventId,seatIds}`; checkout is keyed
per hold and retains `{key,holdId,outcome,declineReason?}`. The reason is only a
non-sensitive enum. The API base prevents one environment's intents from being sent
to another. Caller namespaces separate Alice's operations from Bob's.

Before POST the intent is persisted. On completion the known result reference is
written **before** the pending key is removed. A crash between those writes leaves
a safe replay path. Storage failures/corrupt records block unsafe new writes;
deleting browser storage can remove recovery references, especially to a hold whose
ID was never received. There is no customer list-holds endpoint to reconstruct it.

[booking-flow.ts](../frontend/src/lib/seatline/booking-flow.ts) coalesces requests in
module-level maps and takes browser Web Locks per caller for reservations and per
caller/hold for checkout. Web Locks serialize cooperating same-origin tabs; they
do not coordinate Bob's independent browser or API instances. PostgreSQL handles those.
The account selection itself is synchronized between tabs through storage events.

Hold submission retries uncertain failures up to three attempts with 500/1500 ms
backoff. Checkout uses up to four attempts, with 500/1000/2000 ms backoff. Network
errors/5xx retain the original body/key. Authentication/role/key-conflict errors are
also treated conservatively for recovery, without blindly retrying them as ordinary
transient failures. Definitive business outcomes clear the pending intent. A fresh
attempt after a resolved decline/conflict uses a new key.

If a known active hold exists, reservation logic returns it rather than creating
another. An unresolved checkout sends the user back to that hold before new
reservation work. Success recovery retrieves the owned booking; the absence of a
lookup-by-hold endpoint is handled by walking paginated owned history when necessary.

### Why a timeout or countdown is insufficient

`AbortController` stops waiting in the browser; it does not undo a transaction that
already reached the API. A timeout can occur after commit. Likewise confirmation
can pass its post-lock time check before expiry and finish after the browser shows
zero. Neither event proves checkout failed. The Checking your booking state therefore
keeps the original operation and prevents an automatic replacement purchase.

The strongest relevant tests are lost-response cases in
[booking.spec.ts](../frontend/tests/booking.spec.ts): they send the request to the
real API, wait for its response, discard delivery, then recover with the same key.
They do not fabricate a successful server response.

## 7. Refunds

The organiser API is defined in
[OperationsController.java](../backend/src/main/java/dev/seatline/operations/OperationsController.java).
`GET /api/v1/organiser/bookings?page=0&size=10` returns a bounded page of Booking
DTOs without customer identities. `POST /api/v1/organiser/bookings/{id}/refund`
requires the organiser role, takes no amount/body/idempotency key, and returns:

```json
{
  "id": "50000000-0000-4000-8000-000000000001",
  "bookingId": "40000000-0000-4000-8000-000000000001",
  "refundedAt": "2027-06-01T12:03:00Z",
  "amountMinor": 2500,
  "currency": "GBP"
}
```

These UUIDs/times illustrate the response shape, not existing records. The full
amount comes from immutable hold-seat price snapshots, not from browser input.
The endpoint records a simulator outcome; it does not contact a payment provider
or transfer money. There are no partial refunds, fee adjustments or settlement states.

### Naturally idempotent by booking ID

Unlike hold creation, the resource to change already has a unique ID. Repeating
the same refund URL must return its unique ledger record. A separate arbitrary
request key would add little for this fixed, whole-booking operation.

Inside `Reservations.refund`, the transaction finds the booking's hold, locks its
historical selected seats in sorted order, then locks the hold row. If a refund
already exists, it returns it immediately. Otherwise CONFIRMED is required; the
method inserts a unique-per-booking refund, sets REFUNDED and executes:

```sql
delete from allocation where hold_id=?;
```

All three mutations commit together. The deletion is by **hold ID**, not simply
the historical seat IDs. If Bob acquires released A1 later, an old refund request
first sees the existing ledger and does not delete anything. Even that deletion's
predicate targets the original hold, not Bob's new allocation.

Two refunds take the same inventory/hold locks, so the follower observes the first
ledger entry. A concurrent new-key confirmation retry either sees CONFIRMED first
and returns its existing booking, or sees REFUNDED and returns BOOKING_REFUNDED.
It never creates a second booking or restores released ownership. The refund/booking
unique constraints reinforce the protocol across API replicas.

### UI and revenue

[OrganiserBookings](../frontend/src/components/seatline/organiser-bookings.tsx)
opens a native confirmation dialog with amount, seats and booking reference. Initial
focus is on Keep booking; Escape cancels without mutation and restores focus.
Pending submission disables duplicate actions/dismissal. A lost response shows an
uncertain result with Check refund; retrying the same URL recovers the existing row.
Closing an uncertain result is labelled Close, not a promise to keep the booking.
Reloading the organiser list also reveals the current booking status.

After a successful refund, the component invalidates private hold/booking/history
and seat-map SWR caches for this API base, refreshes its list and updates summary.
This matters when switching back to Alice: an old cached CONFIRMED display must not
hide a completed refund. Customers still retrieve the original booking with status
REFUNDED and its original seats/total; history is not deleted.

The summary's `simulated_revenue_minor` sums hold-seat prices only for holds whose
stored status is CONFIRMED. Refunded holds are excluded, so the UI labels the result
Revenue after refunds. Inventory counts use current allocations; a refunded seat
can be HELD/BOOKED again by someone else. Revenue is grouped by event/currency,
not combined into a currency-less grand total.

## 8. Frontend implementation

### Source map

| Source                                                                                                                                                    | Responsibility                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [main.tsx](../frontend/src/main.tsx)                                                                                                                      | BrowserRouter routes, SWR/provider layout, account gates, scroll behaviour and error boundary |
| [api.ts](../frontend/src/lib/seatline/api.ts) / [types.ts](../frontend/src/lib/seatline/types.ts)                                                         | Typed JSON client and API shapes                                                              |
| [hooks.ts](../frontend/src/lib/seatline/hooks.ts)                                                                                                         | API/identity-scoped SWR keys and revalidation                                                 |
| [demo-account-provider.tsx](../frontend/src/components/seatline/demo-account-provider.tsx)                                                                | Selection, `/me` validation, storage events and stale-response protection                     |
| [seat-selection.tsx](../frontend/src/components/seatline/seat-selection.tsx) / [seat-map.tsx](../frontend/src/components/seatline/seat-map.tsx)           | Local selection, live map, reserve/recovery actions and keyboard layout                       |
| [checkout.tsx](../frontend/src/components/seatline/checkout.tsx)                                                                                          | Owned hold reconciliation, deadline, uncertain operations, cancellation and checkout controls |
| [payment-form.tsx](../frontend/src/components/seatline/payment-form.tsx)                                                                                  | Card fields, inline errors and quick-fill                                                     |
| [bookings.tsx](../frontend/src/components/seatline/bookings.tsx)                                                                                          | Current confirmation/refund display and paginated owned history                               |
| [organiser.tsx](../frontend/src/components/seatline/organiser.tsx) / [organiser-bookings.tsx](../frontend/src/components/seatline/organiser-bookings.tsx) | Summary, paginated bookings and refund dialog                                                 |
| [presentation.ts](../frontend/src/lib/seatline/presentation.ts) / [format.ts](../frontend/src/lib/seatline/format.ts)                                     | Artwork/category/city configuration and money/date/section formatting                         |

Routes are `/`, `/events/:id`, `/events/:id/seats`, `/holds/:id`, `/bookings/:id`,
`/bookings` and `/organiser`. [AppLink](../frontend/src/components/seatline/app-link.tsx)
wraps React Router Link and renders real anchors. That preserves keyboard activation,
modifier-click and new-tab behaviour. BrowserRouter handles Back/Forward and client
transitions; direct URL refresh requires the server to return `index.html` for client
routes. Vite does that locally; future static hosting must configure its own fallback.

### Client reads versus durable operations

The API base is `VITE_API_BASE_URL`, defaulting to
`http://localhost:8080/api/v1`. Requests encode resource IDs, use JSON, omit cookies,
set `cache: no-store`, generate an X-Request-ID and have a 12-second timeout. Only
private calls attach the selected bearer token; public catalogue calls omit it.
Write responses receive basic structural checks and expose replay/request-ID metadata.
TypeScript does not make every server response runtime-schema-validated.

SWR caches and revalidates read responses. Public keys include API base and resource;
private keys additionally include caller and relevant ID/page. There is no private
keep-previous-account-data transition. Seat maps poll every 15 seconds while visible,
pause polling when hidden/offline, and refresh on focus/manual action. A timestamp
label reports the latest database snapshot, not a continually updated wall clock.

Pending mutations use the separate durable store/flow in section 6. SWR request
deduplication is not business idempotency and cannot recover a lost hold ID by itself.
There is no silent replacement of failed API reads/writes with v0 mock success.

### Identity isolation

Selecting another account immediately sets the verified account to null, increments
a revision/epoch and starts a new `/me` request. Epoch checks discard an old response;
an AbortController cancels obsolete verification waits. Returned ID, role and `mode`
must match the expected demo identity before private screens render. AccountGate
keys its subtree by session scope, and seat-selection views remount across scopes.
Async operations capture the original caller and use mounted/alive guards so an old
result does not navigate the newly selected user into another identity's private page.

Account selection lives under `seatline.account.v1:<encoded API base>` and syncs
across tabs. It is a preference, not a server session. Private cache/intent keys are
separate for each account/API URL. The server remains the final ownership authority;
editing browser storage or the UI does not grant another role.

### Seat interaction and responsive presentation

Actual API x/y coordinates are scaled into a map; they are layout units, not pixels
or geography. Seats are real labelled buttons. Roving tabindex keeps one seat in
the tab order while arrow keys move focus spatially, Home/End jump within a row,
and Enter/Space select. Selection caps at eight and supports removal/clear without
reserving. Icons/shapes distinguish selection, hold and booking states beyond colour.
Unavailable seats are labelled/aria-disabled and do not become selectable ownership.

Desktop puts the map beside a sticky summary. Mobile provides zoom/scroll and an
expandable bottom selection tray. Filter controls use a native dialog on mobile.
Focus styling, live status announcements and reduced-motion rules are implemented;
they are not a claim of a complete screen-reader/device accessibility audit.

### Countdown and uncertain-result presentation

[clock.ts](../frontend/src/lib/seatline/clock.ts) samples SeatMap `asOf` and then
adds monotonic `performance.now()` elapsed time. Before the first server sample it
starts from browser time. Network delay means this remains an estimate. The timer
uses returned `expiresAt`, never a new fixed-duration timer on reload/replay.

At zero, checkout stops new payment actions and refreshes hold/map state. It waits
for effective server status before offering reselection as expired. CONFIRMED or
REFUNDED holds resolve through the known booking reference or paginated history.
An unresolved POST takes precedence over apparent expiry and shows Checking your
booking, followed by explicit Check original checkout if bounded retries exhaust.
Loading skeletons, empty catalogue/history, conflicts, declines, storage failure,
role restrictions and backend-unavailable retry states are separate UI cases.

### Artwork and v0 adaptation

The export supplied Seatline's charcoal/warm-white/lime design, Bricolage Grotesque
display type, Geist interface type, generated artwork, home/details and partial
selection components. The integrated app adapts those to Vite/React Router, replaces
Next-specific pieces and browser mock operations, and completes checkout/history/
organiser journeys against real API hooks. It is not a generated frontend left
attached to a pretend API.

`Event.artworkKey` resolves through the local manifest; unknown keys use a studio
fallback. Category labels, the featured event and city/category options are explicit
presentation configuration because the backend has no taxonomy/featured endpoints.
The seed's trailing Fictional event sentence is removed from editorial copy; event
records and actual start dates are not rewritten. Fonts/art are self-hosted and
[ASSETS.md](../frontend/ASSETS.md) preserves provenance/licences. The ignored export
is reference material, not a build dependency. The original navigation bug's precise
root cause was not established; the replacement anchor routing was verified directly.

## 9. Payment form

The exact rules are in [payment.ts](../frontend/src/lib/seatline/payment.ts).
The latest behaviour intentionally separates incomplete input from a completed
but declined payment attempt.

| Check                    | Current implementation                                                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name                     | Nonblank trimmed name; UI length is bounded. No real identity lookup.                                                                                                      |
| Number characters/length | Display formatting strips non-digits, limits to 19 digits and inserts groups. Validation accepts digits/whitespace/hyphens and lengths appropriate to the chosen network.  |
| Visa                     | Starts 4; accepted lengths 13, 16 or 19.                                                                                                                                   |
| Mastercard               | Length 16; prefixes 51-55 or four-digit prefixes 2221-2720. Merely starting with any 2/5 is insufficient.                                                                  |
| American Express         | Length 15; prefix 34 or 37; display grouping 4-6-remaining digits.                                                                                                         |
| Checksum                 | Luhn: moving right-to-left, double alternating digits, subtract 9 above 9, require the total divisible by 10. Checks internal number consistency, not account existence.   |
| Expiry                   | MM/YY or MM/YYYY, month 01-12; two-digit years interpreted as 2000+YY. Compare year/month to advisory server-derived UTC time; the current month is valid through its end. |
| Security code            | Exactly three digits for Visa/Mastercard; four for Amex. No issuer verification of the value.                                                                              |

`validateCard` returns small inline errors for missing/incomplete numbers, invalid
expiry, missing name or wrong security-code length. It does **not** reject a complete
number solely because its checksum is wrong. Once these field checks pass,
`paymentDeclineReason` first checks Luhn, then network matching. Wrong checksum gives
INVALID_CARD_NUMBER; mismatch gives NETWORK_MISMATCH. Either yields a DECLINE POST.
Otherwise the outcome is SUCCESS. A correctly shaped but nonexistent card can pass
these rules; no bank authorises it.

The backend receives only `{"outcome":"SUCCESS"}` or `{"outcome":"DECLINE"}` with
the hold URL, bearer token, key and request ID headers. It validates hold ownership,
terminal state/expiry/allocations and applies its outcome semantics. It does not
receive the PAN (card number), cardholder name, expiry or CVV and cannot independently
verify a card. A direct API caller can select an outcome by design.

Only after an actual 402 does the UI show Payment declined with the locally retained
reason and current backend request ID. The hold remains active. For example
`4242 4242 4242 4241` has Visa length/prefix but incorrect checksum digits; submitting
it exercises a real backend decline. Correcting to `4242 4242 4242 4242` and paying
deliberately creates a fresh intent/key. Missing or incomplete input never sends POST.

### What is kept where

| Data                                 | Where it goes                                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Entered name, number, expiry and CVV | React component memory only; cleared on reload/unmount/account scope change, never intentionally logged, stored or sent. |
| Pending outcome, hold ID and key     | Local durable checkout intent before POST; request outcome/key go to the API.                                            |
| Decline reason enum                  | Local intent during uncertainty and client checkout state; not transmitted as card data or a backend decision.           |
| Recorded server response             | PostgreSQL idempotency outcome; contains business result/error, no entered card fields.                                  |
| Confirmed booking/refund             | PostgreSQL history with selected seats/amounts and API identifiers, no card fields.                                      |

The form only offers the current account's quick-fill plus Guest; anonymous form
context would offer Guest alone. In the actual application Guest/Organiser cannot
access customer checkout, so profiles do not override role gates. Public sample
numbers exist for all four profiles; Alice is Visa, Bob is Mastercard, Organiser is
Amex and Guest is Mastercard 2-series. Quick-fill generates December expiry three
years ahead from the advisory current time and does not change the signed-in user.
Samples are identified in source as public test values from Stripe documentation;
there is no Stripe dependency/integration. Client validation is UX/simulator logic,
not a security substitute for real payment authorisation.

## 10. Backend implementation

### Request path and responsibility

[CatalogueController](../backend/src/main/java/dev/seatline/api/CatalogueController.java)
handles catalogue routes; [ReservationController](../backend/src/main/java/dev/seatline/api/ReservationController.java)
binds owned hold/booking requests and wraps keyed results; OperationsController
provides identity/meta, organiser summary/list/refund routes. Controllers delegate
to capability services. Reservations owns explicit SQL, transaction boundaries,
locks and state transitions. Catalogue owns read/filter/map SQL and optional caching.
Idempotency wraps mutation work; DatabaseTime provides the database clock seam.

Spring MVC serves JSON with Jackson (`tools.jackson` imports in this Boot version).
Jakarta validation constrains request records; method/domain checks enforce rules
that require inventory/context. Spring Security supplies stateless bearer filtering
and route roles. JDBC uses `JdbcTemplate` plus Spring-managed transactions and a
Hikari connection pool. There is no ORM/entity manager, message broker, asynchronous
payment queue, distributed tracing stack or external identity/payment integration.

### Authentication and validation boundaries

Only the explicit demo profile permits the fixed token map and seed location.
Without that profile the security configuration throws Production authentication
is not configured. Auth is stateless: HTTP sessions, form login and basic auth are
disabled. The API does not trust user/role fields in request bodies; unknown JSON
properties are rejected. An invalid supplied token is rejected even on an otherwise
public route, which is why anonymous catalogue requests omit Authorization.

Spring Security restricts organiser/diagnostic paths to ORGANISER and hold/booking
paths to CUSTOMER. Service ownership checks use the authenticated principal; hidden
private resources return 404 rather than exposing another owner. Bean/domain validation
requires 1-8 nonnull, unique seats in one event. Page bounds are 0-10000 and size 1-50,
default 0/20. Text filters are trimmed and bounded: q 100, category 40, city 80.
Events sort by start/ID; bookings sort newest confirmation/ID. JSON request bodies
are additionally bounded to 16 KiB by [BoundedBody](../backend/src/main/java/dev/seatline/operations/BoundedBody.java).

### Errors and correlation

Errors have `{code,message,requestId}`. Typical cases are:

| HTTP                  | Codes / meaning                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 400                   | INVALID_REQUEST, INVALID_SEATS, DUPLICATE_SEATS, INVALID_PAGINATION, INVALID_FILTER, INVALID_IDEMPOTENCY_KEY                    |
| 401 / 403             | UNAUTHENTICATED / FORBIDDEN                                                                                                     |
| 404                   | NOT_FOUND, including another customer's private resource                                                                        |
| 402                   | PAYMENT_DECLINED; retain the active hold                                                                                        |
| 409                   | SEAT_UNAVAILABLE, IDEMPOTENCY_CONFLICT, HOLD_CANCELLED, HOLD_CONFIRMED, HOLD_UNAVAILABLE, BOOKING_REFUNDED, BOOKING_UNAVAILABLE |
| 410                   | HOLD_EXPIRED                                                                                                                    |
| 503                   | DATABASE_UNAVAILABLE; includes busy/lock/data-access failures, retry uncertain writes with the same key                         |
| 500                   | INTERNAL_ERROR; no raw SQL/stack trace in response                                                                              |
| 405 / 406 / 413 / 415 | Unsupported method/representation, oversized body or incorrect media type                                                       |

[Errors.java](../backend/src/main/java/dev/seatline/api/Errors.java) handles exceptions;
ReservationController reconstructs keyed business errors using the current request
ID. [RequestIds](../backend/src/main/java/dev/seatline/operations/RequestIds.java)
accepts a bounded 1-64-character ASCII ID or generates a UUID, adds X-Request-ID and
MDC logging context, and logs method, matched route template, status, error code and
duration. It does not log bearer credentials, card fields, request bodies, raw query
strings or customer identity. Request IDs correlate individual requests/logs; they
are not a distributed trace or the durable idempotency key. Each retry has a new
request ID but retains its logical operation key.

OpenAPI is generated at `/api/openapi`; Swagger UI is `/docs`, both outside `/api/v1`.
The configured exact browser CORS origin permits JSON/auth/key/request-ID headers
and exposes request-ID/replay response headers. CORS is a browser policy, not auth.

### Health and diagnostics

Liveness `/actuator/health/liveness` measures process availability. Readiness
`/actuator/health/readiness` includes database health and readiness state; PostgreSQL
failure produces 503 while liveness can remain 200. Redis is explicitly excluded
from readiness. Detailed health information is hidden and other management paths
are denied. Health is not an inventory mutation or a guarantee the next request wins.

Public `/api/v1/meta` describes application/API version and implemented capabilities.
Organiser summary includes catalogue-cache diagnostics. With both `demo,diagnostic`
profiles, [DiagnosticController](../backend/src/main/java/dev/seatline/operations/DiagnosticController.java)
adds organiser-only `GET /api/v1/diagnostics/holds/{id}`: database time, persisted
status, expiry and allocation/selection counts plus booking ID. It is a read-only
engineering endpoint, not arbitrary SQL or fault injection. No clock-changing or
shell/trace execution endpoint exists. This contract is usable by a future tool,
but no MCP workbench is implemented.

## 11. Redis

[CatalogueCache](../backend/src/main/java/dev/seatline/catalogue/CatalogueCache.java)
implements cache-aside reads: try Redis; on miss load PostgreSQL and try to populate
the cache. Event detail and bounded filtered pages are eligible. Existence/currency
checks used by seat inventory reads go directly to the database, not cached detail.

```text
catalogue:v1:<CATALOGUE_VERSION>:<SHA256(logical key)>
```

The logical key is `event:<UUID>` or a page/size/query/category/city encoding. Query
components include lengths to avoid ambiguous concatenations. JSON entries live
60 seconds. Inventory, user holds, bookings, refunds and live seat availability
never use Redis as authority. CATALOGUE_VERSION is distinct from API/application
version: increment it on all API instances after an operator-managed catalogue change.
Old keys expire; there is no UI event-editing/invalidation endpoint or pub/sub bus.

Redis connect and operation timeouts are 250 ms. A failure increments a per-process
counter, records wall-clock lastFailure for diagnostics, and sets a five-second
backoff using monotonic `System.nanoTime()`. During backoff eligible reads go directly
to PostgreSQL. Subtraction-based elapsed checks handle arbitrary/negative nanoTime
origins and wrap, as tested. Invalid JSON or JSON null is a degraded cache failure,
not authoritative absence. Redis SET failure does not discard a successful DB read.
A database exception from the actual loader propagates; the cache does not fabricate
success. Logging warns on transition into degradation rather than every read.

Diagnostics report DEGRADED or NO_KNOWN_FAILURE, failures, lastFailure and optional.
NO_KNOWN_FAILURE is not a continuous health probe; successful cache use/write clears
the degraded flag. These observations are process-local, not fleet-wide metrics.
The local Redis container has no persistence, a 64 MiB memory limit and allkeys-lru
eviction. Losing Redis data is acceptable for this catalogue cache.

Cache hits can serve catalogue content during a database outage until TTL expiry;
inventory mutations still require PostgreSQL. Potential future work includes hit/miss
metrics, jittered backoff to reduce simultaneous retries, catalogue-change events,
and distributed invalidation if an editing system is added. None is required to make
the current inventory protocol correct, and none is claimed as implemented.

## 12. Docker local execution and CI

### Containers and addresses

[compose.yaml](../compose.yaml) defines project `seatline`. PostgreSQL persists at
`/var/lib/postgresql` in its project volume; Redis is optional ephemeral cache. API
uses Docker DNS `postgres:5432` and `redis:6379`, regardless of host port overrides.
The optional `frontend` profile adds the website.

| Service  | Container role                            | Default loopback host port |
| -------- | ----------------------------------------- | -------------------------- |
| postgres | PostgreSQL 18.6, database/user `seatline` | 5432                       |
| redis    | Redis 8.4.10                              | 6379                       |
| api      | Java application on container 8080        | 8080                       |
| frontend | Node/Vite on container 5173               | 5173                       |

`POSTGRES_PORT`/`REDIS_PORT` alter host bindings, not internal DNS ports. Browser JS
runs on the user's machine and cannot use Docker-only `api`/`postgres` hostnames in
ordinary local execution. VITE_API_BASE_URL therefore defaults to browser-visible
`http://localhost:<API_PORT>/api/v1`. Backend FRONTEND_ORIGIN permits one exact
origin, usually `http://localhost:5173`; update it with FRONTEND_PORT if changing
the website port. `localhost` and `127.0.0.1` are different browser origins.

Root `.env` feeds Compose interpolation. Native Spring does not automatically read
that file. Host Vite reads `frontend/.env.local`; public VITE variables must not
contain secrets. [The environment example](../.env.example) uses intentional public
local values; actual `.env` variants are ignored by Git. Normal startup needs no
ignored binaries, reference export, cloud account or host JDK/Node toolchain.

### Build/start sequence

[backend/Dockerfile](../backend/Dockerfile) is multi-stage. The JDK stage copies the
Wrapper/manifests, resolves dependencies, copies sources and packages the executable
JAR. The final JRE image copies that JAR and runs a dedicated non-root `seatline`
user. Runtime health probes readiness with curl. Packaging uses `-DskipTests`; tests
are separately required by CI before runtime build. The image is not proof tests ran.

Flyway starts before database-backed use: V1 inventory, demo V2 fixtures, V3 refunds.
Repeated startup validates checksums instead of overwriting bookings. Never edit an
applied migration; add a versioned migration. API startup depends on healthy
PostgreSQL, frontend on healthy API; Redis need only start because it is optional.
Pool initialization, Flyway retries and Compose/health deadlines bound startup.

[frontend/Dockerfile](../frontend/Dockerfile) is a single Node stage: `npm ci`, copy
source, run TypeScript/production build, then `npm run dev`. It deliberately serves
Vite development, not `dist/`. Changing a container's sources requires rebuilding;
host development runs `npm run dev` for direct editing. Future static deployment
would serve the generated `dist/`, build VITE_API_BASE_URL appropriately and configure
SPA navigation fallback/TLS. No hosting is implemented by this repository task.

The Wrapper pins Maven 3.9.12 with distribution SHA-256 in
[maven-wrapper.properties](../backend/.mvn/wrapper/maven-wrapper.properties).
The shell wrapper prefers curl with bounded retries/connection/total attempt limits,
then wget when curl is absent. Authenticated fallback retains its Java downloader.
Minimal JDK images can extract the pinned ZIP with `jar` if `unzip` is absent;
the extracted launcher receives executable permission. Checksum verification remains
enabled; the fix did not silently switch archives without updating their digest.
Windows uses the committed `.cmd` wrapper. Maven dependencies follow explicit
versions and Boot/Testcontainers BOMs; npm uses exact versions plus package-lock
integrity. Most runtime images are digest-pinned; the Playwright test image is pinned
to version `v1.66.0-noble`, not to a manifest digest.

### Native development and isolation

From the root, `docker compose up -d --wait --wait-timeout 120` starts backing
services/API without the frontend profile. Stop a previously running Compose frontend
before starting host Vite on the same port. With Node 24/npm installed:

```powershell
cd frontend
npm ci
# Optional: Copy-Item .env.example .env.local
npm run dev
```

Host Maven builds need JDK 21/JAVA_HOME, but not separately installed Maven.
Workstation-specific `.tools` caches/native PostgreSQL history are recorded in
[status.md](status.md), not prerequisites for another machine's checkout.

[compose.e2e.yaml](../compose.e2e.yaml) is a separate `seatline-e2e` project/network,
not the normal persistent demo database. Its PostgreSQL database is `seatline_e2e`,
uses tmpfs, exposes no host database ports and runs with 30-second holds. Browser
tests require explicit E2E_API_URL/E2E_DATABASE_URL and verify `current_database()`
before truncating business tables, including refunds/idempotency. They do not
truncate `event` or `event_seat`; migrations establish the fixture.

The browser container uses the version-matched Playwright image and its browsers,
starts Vite at localhost:5173 inside that environment, and calls `http://api:8080/api/v1`.
That is valid **inside the test container's browser**, unlike a user's ordinary
host browser. Reports/traces/screenshots are bind-mounted into ignored output
directories. `docker compose -f compose.e2e.yaml down --volumes` removes only that
test project. Normal `down` retains project DB data; normal `down --volumes` deletes
it. Never substitute a personal/demo database into a test reset command.

### Actual GitHub Actions responsibilities

| Workflow                                          | Required steps                                                                                                                                                                                                                         |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [backend.yml](../.github/workflows/backend.yml)   | Ubuntu 24.04, JDK 21, reachable Docker, Maven Wrapper verify (unit + actual PostgreSQL/Redis), Compose validation, runtime image build, runtime startup, PowerShell HTTP smoke, logs/isolated CI volume cleanup, test-report artifact. |
| [frontend.yml](../.github/workflows/frontend.yml) | Ubuntu 24.04, Node 24.24.0, npm ci, formatting/TypeScript/production bundle, Docker/isolated Compose validation, API/browser images, full Playwright suite against backing services, cleanup and report artifacts.                     |

Both run on push and pull request with read-only repository-content permissions,
version/SHA-pinned actions and bounded job timeouts (20/25 minutes). Neither publishes
images, deploys services or needs paid/cloud credentials. CI checkout/build/startup
also exercises the absence of ignored workstation tools/export files. These workflows
have no documentation-only path exclusion, so a docs push may trigger their normal
checks; reading their old results is different from rerunning suites locally.

The later [pages.yml](../.github/workflows/pages.yml) workflow adds a separate
15-minute build/test job for both build modes and Chromium browser-local journeys,
then a 10-minute Pages deployment job with only `pages: write`/`id-token: write`.
It uploads `frontend/dist`, publishes on main, and verifies pull requests without
deployment. It uses no backend services or cloud credentials. The resulting public
site is a static local-data demonstration, not a hosted Spring/PostgreSQL system.

## 13. Testing and evidence

### Evidence baseline, not accumulated totals

The following counts belong to implementation commit
[`a793c99`](https://github.com/rishiplawat/seatline/commit/a793c99), not to a new
execution during this documentation task. Existing CI logs were inspected for this
guide. Later documentation commits do not change the behaviour tested there.

| Evidence                                                                                     | Observed result                                                                     | Scope                                                                                                                              |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| [Backend run 49797291267](https://github.com/rishiplawat/seatline/actions/runs/49797291267)  | 10 unit + 24 integration tests, zero failures/errors/skips; BUILD SUCCESS           | Actual PostgreSQL/Redis tests, runtime image, Compose startup and HTTP smoke                                                       |
| [Frontend run 49797291199](https://github.com/rishiplawat/seatline/actions/runs/49797291199) | 30 checks passed; formatting/TypeScript/bundle steps passed                         | 26 browser/integration checks, including representative Firefox/WebKit flows, plus 4 pure payment-rule tests                       |
| Earlier local card-decline check at `7c356dd`                                                | 8 selected checks passed                                                            | Wrong digits, inline errors, decline retry/recovery and payment rules; not 8 additional independent capabilities to add to CI's 30 |
| Cold Wrapper download for `a793c99`                                                          | Pinned Maven 3.9.12 installed and ran in the pinned JDK image with empty Maven home | Distribution download/extraction/checksum path, not another full application test run                                              |

The earlier backend milestone had 10 unit + 22 integration tests; refunds added two
integration tests. Frontend history includes 19, then 25, then 29 checks before the
current 30. These are successive suite revisions, not numbers to sum into a larger
coverage or performance claim. Native/local runs, Docker builds and CI runs also
exercise overlapping code; saying it passed several times does not create a larger
test suite.

### What each kind of test establishes

- [ContractTest](../backend/src/test/java/dev/seatline/ContractTest.java) checks stable
  hashing and page bounds. [CatalogueCacheTest](../backend/src/test/java/dev/seatline/catalogue/CatalogueCacheTest.java)
  tests cache failure/backoff details, including arbitrary monotonic-clock origins.
- [ReservationIT](../backend/src/test/java/dev/seatline/ReservationIT.java) uses real
  PostgreSQL for competing customers, multi-seat rollback, invalid input, expiry
  boundaries, confirmation/cancellation races, duplicate keys, privacy/roles, replay,
  restarts/multiple app contexts, diagnostics, and refund/reallocation races.
- [CacheAndHealthIT](../backend/src/test/java/dev/seatline/CacheAndHealthIT.java) uses
  actual Redis/PostgreSQL for hits, TTL/version changes, corruption/outage fallback,
  booking independence from Redis and readiness/liveness under database failure.
- [booking.spec.ts](../frontend/tests/booking.spec.ts) drives browsers against a real
  API and asserts persisted results through API/isolated database reads. It covers
  navigation, keyboard selection, roles, successful/declined checkout, recovery,
  cancellation, expiry, account isolation, mobile layouts and organiser refunds.
- [payment.spec.ts](../frontend/tests/payment.spec.ts) tests pure form rules: expiry
  month boundaries, number/decline distinction, security-code lengths, Mastercard
  prefix ranges and future sample-card expiry across selected years.

Backend tests normally require Testcontainers. An explicitly configured external
PostgreSQL test mode exists for the historical native workstation path; it truncates
business tables and is safe only with a dedicated disposable database. It is not a
substitute for the Redis/container health suite or permission to point tests at the
normal demo database.

### Deliberate overlap, not timing luck

ReservationIT's `overlap` helper opens a separate JDBC connection with autocommit off
and locks a chosen seat. Two worker threads meet at a `CyclicBarrier` and invoke
competing service transactions. The helper queries `pg_stat_activity` until both
application connections are waiting on database locks, then commits the blocking
connection. Assertions inspect committed allocations/bookings/outcomes. This provides
evidence that the contenders actually overlap inside PostgreSQL, rather than merely
starting threads and hoping the scheduler interleaves them.

Expiry tests replace the injectable DatabaseTime provider with controlled test time.
The post-lock test advances that clock while confirmation is blocked and checks a
410 after release. There is no runtime clock-control endpoint. Browser expiry uses
the real 30-second E2E hold; browser-clock advancement in the availability test
exercises polling without changing the server clock.

### Real commits with deliberately lost delivery

Playwright route handlers call `route.fetch()` to reach the actual backend, inspect
the real response/commit, then `route.abort('failed')` to prevent delivery to the app.
Recovery is checked after bounded retries and/or reload. Assertions require the
original key/outcome, the same booking or refund, and no duplicate persisted effect.
Wrong-digits decline recovery also checks a replayed 402 and its fresh request ID.

These are simulated transport faults around real backend work, not fabricated mock
successes and not proof of every physical network failure. Other explicit `[transport]`
cases block API delivery to inspect backend-unavailable presentation. Per-test
network observations distinguish expected 4xx business results and intentional
faults from unexpected failures. Browser page errors are asserted separately.

### Coverage boundaries

Chromium provides the principal journey/interaction coverage. Two additional cases
launch Firefox and WebKit for discovery, direct refresh, keyboard selection and
successful booking. That is representative engine coverage, not an exhaustive
browser matrix, a test of every Safari device, or accessibility certification.
Playwright uses one worker and zero automatic test retries in the checked-in config.

Reports and traces live in ignored output directories and GitHub artifacts. The
committed discovery screenshot is a real-API capture, not evidence of measured
latency or capacity. No throughput benchmark, production traffic, commercial users,
chaos/failover programme or sustained-load result is established by this suite.

## 14. Development history and engineering challenges

### What the records can and cannot establish

The history is short: the first Git checkpoint already contains the completed
backend. Earlier setup stages are described in [status.md](status.md), not a complete
commit-by-commit transcript. Git proves file changes and checkpoints, not who typed
each line, elapsed effort or undocumented intentions. The project-owner context is
that they set requirements, installed the system JDK/Docker/Node tools, supplied the
v0 direction/screenshots, manually reviewed the website and requested the payment,
copy, autofill and refund revisions. This authorship context is not independently
recoverable from commit metadata alone.

v0 supplied the initial visual implementation and generated artwork before its
booking-flow generation was interrupted. Codex assisted with implementation,
integration, test execution, debugging and documentation under those requirements.
Neither the v0 task list nor an AI claim was treated as verification; executable
code, real-service checks and manual feedback determined the resulting changes.
Do not describe all code/art as hand-authored without assistance, or imply v0
implemented the verified backend/concurrency protocol.

### Checkpoints

| Commit                                                              | Recorded change                                                                                           |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [`26d84da`](https://github.com/rishiplawat/seatline/commit/26d84da) | Backend milestone and frontend handoff checkpoint; earlier native/Docker setup recorded in status notes   |
| [`be9b466`](https://github.com/rishiplawat/seatline/commit/be9b466) | React/TypeScript/Vite integration, durable browser recovery, local frontend runtime and browser CI        |
| [`d36b879`](https://github.com/rishiplawat/seatline/commit/d36b879) | Reduced repeated scope copy, local validated card form, quick-fill and availability polling               |
| [`16770fe`](https://github.com/rishiplawat/seatline/commit/16770fe) | Account-limited quick-fill, organiser refunds/V3, release review and public repository preparation        |
| [`7c356dd`](https://github.com/rishiplawat/seatline/commit/7c356dd) | Complete wrong-digit numbers routed through backend decline, with reason/request ID and recovery coverage |
| [`a793c99`](https://github.com/rishiplawat/seatline/commit/a793c99) | Bounded Maven distribution download retries in Linux builds; implementation baseline for this guide       |

### Substantial problems and their evidence

| Problem / symptom                                                                        | Established cause or uncertainty                                                                                                   | Solution                                                                                                               | Verification recorded                                                                                     |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Initial Java/Docker prerequisites were unavailable in the execution environment          | Environment setup was still in progress; host installation did not by itself prove agent daemon access                             | Preserve project-local tools/native PostgreSQL path; owner installed system tools; recheck actual shell/daemon access  | Native real-PostgreSQL evidence, then full Docker-backed verification; no H2 substitution                 |
| Windows host binding of PostgreSQL port 5432 failed                                      | Binding was rejected; the records do not establish a particular unrelated service/process as the cause                             | Use ignored local host ports 15432/16379, leaving container ports unchanged                                            | Compose health/start and smoke passed; normal data volume persisted                                       |
| Minimal Linux JDK image lacked unzip                                                     | Wrapper would switch ZIP to tar.gz while retaining the ZIP checksum                                                                | Use JDK `jar` extraction for the pinned ZIP and restore executable launcher permission                                 | Actual container builds/cold wrapper path; checksum remained enabled                                      |
| Node MSI was installed but the existing process could not find node/npm                  | Process PATH was stale; absolute installed executable paths worked                                                                 | Use `C:\Program Files\nodejs` executables and process-local PATH during checks                                         | Native npm install, formatting, type-check and bundle passed                                              |
| Partial v0 export claimed more completion than it contained                              | Home/detail and partial selection existed, but mock state/operations and missing journeys remained                                 | Preserve the reference, replace mocks with typed API hooks and implement the missing flows in Vite                     | Real booking/contention/recovery/browser tests; 64 reference-file hashes were unchanged at release review |
| Fresh homepage detail clicks failed in the old prototype                                 | The exact root cause was not established from export source; it is not justified to blame a specific Next.js hydration/overlay bug | Replace framework-specific routing with real React Router anchors                                                      | Fresh click, keyboard, modifier-click/new tab, direct URL, refresh and history tests                      |
| Expiry reconciliation could run at the timer's initial zero and miss the actual deadline | Recorded browser failure and code review identified a stale initial timer value/guard                                              | Compute remaining time from the current hold immediately and reconcile at the real boundary                            | Real elapsed-time expiry, reload and server 410 checks passed                                             |
| Repeated demo text disrupted the intended consumer experience                            | Owner's manual review, not a backend correctness failure                                                                           | Keep one banner/account labels; simplify product copy                                                                  | Rendered screen review and copy assertions                                                                |
| Robust card checks prevented the desired declined-payment journey for wrong digits       | Checksum validation rejected the input before POST                                                                                 | Separate incomplete-field errors from complete-number classification; submit DECLINE and retain a reason enum          | Actual 402, request-ID, original-key replay after lost delivery, and corrected retry tests                |
| Refunds needed to release seats without erasing history or damaging later owners         | New required lifecycle, not an existing payment-provider integration                                                               | Unique refund ledger, REFUNDED state, inventory/hold locking, hold-specific allocation deletion and cache invalidation | Duplicate refund/confirmation races, replacement allocation safety, customer history and dialog tests     |
| V3 exposed an authentication test failing before reaching the intended guard             | The test reused a demo-migrated schema with a non-demo Flyway location, so migration validation failed first                       | Use an empty non-demo schema for the production-auth startup test                                                      | Full backend verify passed; the auth guard itself was not bypassed                                        |
| A refund browser check failed after switching to mobile                                  | A shared helper expected desktop-only explanatory text while the mobile tray was collapsed                                         | Restore the intended viewport for that desktop helper                                                                  | Focused refund test passed; later full CI passed                                                          |
| Backend CI image build failed twice downloading Maven while tests passed                 | Logs establish wget distribution-fetch failure; they do not prove a precise remote HTTP/TLS root cause                             | Prefer curl with bounded retries, time limits and visible errors; keep version/checksum                                | Fresh uncached Maven download in pinned JDK image, then both CI workflows succeeded                       |

The useful interview lesson is to distinguish business correctness, test-fixture
errors, UI regressions and environment/download failures. A red CI job is not
automatically a domain bug, but it still requires inspection and an honest final
result. Conversely, replacing a broken path successfully does not establish the
unobserved root cause of the original failure.

## 15. Interview preparation

### Questions, concise answers and follow-ups

#### 1. What is the most important invariant?

At most one valid current allocation owns a seat. Follow-up: `allocation.seat_id`
is a PK, but expiry and terminal-state semantics also require the transaction
protocol. Historical hold/booking rows can reference the same seat after refunds;
they are not simultaneous valid allocations.

#### 2. Why not just check AVAILABLE and then insert?

Two requests can read AVAILABLE before either writes. Follow-up: the check must
occur after acquiring the seat row lock, in the same transaction as allocation.
A unique constraint catches collisions but alone cannot express atomic multi-seat
acquisition, expiry and confirmation ownership.

#### 3. Why lock inventory rows rather than allocation rows?

An available seat may have no allocation row to lock. `event_seat` exists throughout
the event lifecycle. Follow-up: locking stable inventory rows coordinates creation,
confirmation, cancellation and refunds, including stale allocation removal.

#### 4. Why sort locks by UUID?

All mutations agree on one acquisition order for overlapping sets. Follow-up:
opposite request order must not create a circular wait. Sorting by UUID is an
implementation choice; another stable global seat order could work if every writer
used it consistently. Lock/statement timeouts still bound failures.

#### 5. Is READ COMMITTED sufficient?

For this protocol, explicit locks protect the mutable inventory decision, followed
by fresh reads. Follow-up: this is not a claim every read is serializable or every
arbitrary writer is safe. Raising isolation would introduce different retry/conflict
behaviour and still require correct lifecycle handling.

#### 6. What makes the multi-seat operation atomic?

One transaction locks/validates the whole set before inserting all snapshots and
allocations. Follow-up: if any requested seat is unavailable, no inventory is written;
the negative idempotency outcome may still commit. Unexpected SQL failures roll
back all business changes.

#### 7. Why PostgreSQL clock_timestamp instead of now or Java time?

It measures current database wall time after lock waits rather than transaction
start or a potentially skewed application clock. Follow-up: explain the request
starting before expiry but obtaining its lock after expiry. The time seam is replaced
only in tests for deterministic boundary checks.

#### 8. Can checkout finish after the countdown reaches zero?

Yes, if its post-lock validity decision happened strictly before expiry. Follow-up:
the browser cannot conclude failure from zero or a timeout; it must resolve the
same keyed request. Tests distinguish the linearisation decision from commit time.

#### 9. What happens if confirmation and customer cancellation race?

Both lock the same seats then hold; one terminal action wins. Follow-up: the loser
sees committed CONFIRMED/CANCELLED state and cannot turn it into another booking.
A confirmed booking uses organiser refund, not customer hold cancellation.

#### 10. Does cleanup timing affect overselling?

No scheduled cleanup is required for effective expiry. Follow-up: the allocation
row can remain, but public availability/acquisition evaluate the hold's expiry.
Reclamation only happens after locking the requested seats, preserving history.

#### 11. How are duplicate requests coordinated across instances?

PostgreSQL's idempotency PK/insert conflict and row lock serialize the same
caller/operation/key. Follow-up: the JSON outcome commits alongside the inventory
effect. A process-local map would disappear on restart and would not cover another JVM.

#### 12. Why store a request fingerprint?

The same key must not silently stand for different input. Follow-up: sorted seat
IDs produce the same canonical creation input in any order; changing a hold/outcome
on confirmation gives a different fingerprint. A new deliberate operation needs a
new key rather than overwriting the original record.

#### 13. Why persist failed business outcomes?

A client needs a stable interpretation of the original request, including a decline
or seat conflict. Follow-up: otherwise a retry could change meaning when inventory
changes. Reuse the key to recover; choose a new key only after resolving the failure.

#### 14. Are replays current snapshots?

No. They are historical HTTP outcomes. Follow-up: a 201 ACTIVE replay can predate
expiry, and a confirmed booking replay can predate refund. That is why Checkout and
Confirmation read current owned resources and do not treat cached response text as
new ownership.

#### 15. Is this exactly-once processing?

Not exactly-once delivery. The implementation prevents duplicate committed effects
for the keyed operation under the database protocol. Follow-up: response loss,
database durability/failover and client references are separate concerns. Do not
claim a cross-system exactly-once payment protocol where there is no payment provider.

#### 16. Why save browser intent before POST?

If POST commits before the browser receives its ID, a saved key/body is the recovery
reference. Follow-up: saving after send leaves a crash window. Saving the result
before deleting pending state leaves a safe interrupted-completion path.

#### 17. What do Web Locks add if the database is correct?

They stop cooperating same-origin tabs from overwriting local pending records or
starting redundant intents. Follow-up: the database still handles independent users,
browsers and API replicas. Web Locks are a UX/recovery aid, not inventory authority.

#### 18. How do you isolate account switches?

Hide private content while `/me` validates the new selection, discard stale epoch
responses and namespace private caches/intents by caller/API base. Follow-up:
operations capture their original identity, and component guards prevent late
navigation under another account. Server ownership checks remain necessary.

#### 19. Why is Redis optional?

Only catalogue content is cached. Inventory/ownership reads and writes go to
PostgreSQL. Follow-up: a cache outage can increase DB read load and show DEGRADED,
but must not permit overselling or block valid booking solely due to cache failure.

#### 20. How does catalogue invalidation work?

Entries expire after 60 seconds; operator changes can increment CATALOGUE_VERSION
on every instance. Follow-up: there is no event editor/change-event bus. If one were
added, explicit invalidation and fleet-wide observability would need design work.

#### 21. Why not validate all card details in the API?

The simulator intentionally sends only a chosen outcome, not sensitive card fields.
Follow-up: current browser checks model UX and possible declines, not real authorisation.
A real integration would use a provider's hosted/tokenised fields and server-side
payment-state reconciliation, not trust a browser SUCCESS field.

#### 22. Why does a complete invalid number reach checkout?

To exercise the declined-payment lifecycle. Missing/incomplete inputs remain inline
errors; a complete invalid checksum/network selects DECLINE and awaits a real 402.
Follow-up: the reason is local enum metadata, whereas expiry, ownership, idempotency
and the recorded outcome are server decisions.

#### 23. Why is refund naturally idempotent?

It has a fixed booking ID and a unique full-refund record. Follow-up: the same URL
always targets the same whole booking/amount; retries return that record. Partial
or multiple staged refunds would need a different operation model and constraints.

#### 24. How do old refunds avoid releasing a new customer's seat?

The method returns the existing refund under the same locks before deleting, and
allocation deletion is scoped to the old hold ID. Follow-up: historical seat IDs
alone are not sufficient deletion predicates. The regression test actually reallocates
those seats to Bob before repeating Alice's old refund.

#### 25. How do the tests prove overlap?

Separate JDBC transactions are blocked on a deliberately held seat row, synchronized
at a barrier, and observed waiting in `pg_stat_activity` before release. Follow-up:
starting two futures or adding arbitrary sleeps would provide weaker evidence. The
browser contention test also synchronizes real POST dispatch from independent contexts.

#### 26. What do lost-response tests prove?

The real API commits or records the business outcome before delivery is aborted;
the client recovers its original key/result without duplication. Follow-up: this
checks the commit/delivery ambiguity, not every routing failure or production network.
Intentional transport failures are labelled and separated from unexpected errors.

#### 27. Why is the non-demo auth startup test isolated in its own schema?

It must fail at missing production authentication, not earlier because demo-only
migration history is unavailable in a production profile. Follow-up: V3 exposed
that fixture coupling. The fix isolates the test schema instead of weakening auth
or ignoring migration validation in application configuration.

#### 28. What limits scaling first?

Likely candidates are hot inventory row contention, PostgreSQL connection budgets,
read amplification and database I/O; none is measured as the demonstrated bottleneck.
Follow-up: replicas add pools but still share one primary and the same seat locks.
Measure latency distributions/lock waits before choosing partitioning, queues or
different storage. Do not invent a current throughput number.

#### 29. What would real authentication/payments change?

Replace public demo tokens with a real identity model and provider-backed verification;
replace client outcomes with authorised server payment states. Follow-up: define
webhook verification/deduplication, late payment versus expiry/refund reconciliation,
credential management and customer privacy. These are future work, not hidden current
features or proof of production payment readiness.

#### 30. How would you deploy and operate it beyond localhost?

Serve the static client with route fallback, configure the API origin/TLS and provide
managed secrets, DB backups and observability. Follow-up: define migrations during
rolling releases, retention for idempotency/history/refunds, rate limits and recovery
objectives. Request IDs/JSON logs exist now; metrics, tracing, SLOs and tested failover
would be separate additions, not claims about this local Compose environment.

### Concrete demonstration route

Use disposable test data or accept that manual purchases consume seats. Never reset
the normal database just to prepare a presentation without intending to delete it.

1. Start using the README Docker command. Show the catalogue, a direct details URL
   and keyboard selection. Explain that the database has not reserved selected seats.
2. Open independent browser/private contexts for Alice and Bob, select the same free
   seat, then reserve from each. Show one hold, one conflict and a refreshed map.
3. For Alice, use quick-fill, alter the final digit to make
   `4242 4242 4242 4241`, and Pay. Show decline, reason, request ID and retained timer.
4. Restore `4242 4242 4242 4242` and Pay deliberately. Show confirmation and My bookings.
5. On another free seat, reserve then cancel. On a separate short-duration environment,
   reserve and wait for real expiry; do not change the server clock.
6. Switch to Organiser, inspect totals and the booking, open Remove reservation,
   cancel the dialog once, then confirm refund. Switch to Alice and show retained
   refunded history; refresh the map and show availability/new ownership.
7. Use the labelled automated transport tests for genuine commit-before-response-loss
   recovery. Browser offline toggling alone does not prove the API committed first.

For API inspection, these read-only PowerShell commands do not consume seats:

```powershell
$base = 'http://localhost:8080/api/v1'
Invoke-RestMethod "$base/meta"
Invoke-RestMethod "$base/events?q=aurora&category=MUSIC&city=London&page=0&size=10"
Invoke-RestMethod "$base/me" -Headers @{ Authorization = 'Bearer demo-alice-token' }
Invoke-RestMethod 'http://localhost:8080/actuator/health/readiness'
```

The optional `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/smoke.ps1`
is different: it creates/commits a booking on its target API. The execution-policy
override applies to that process only, not machine-wide settings.

### Troubleshooting reference

| Symptom                                                       | Check / safe next action                                                                                                                                                                              |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker exists but commands cannot reach a daemon              | Run `docker info` from the actual terminal/environment; start Docker Desktop/Linux engine or resolve its documented connection/permissions. A Windows install does not prove WSL/remote reachability. |
| Bind failure on 5432/6379                                     | Change host dependency ports in `.env`; do not change API container DNS ports or stop unrelated services blindly.                                                                                     |
| Website cannot reach API                                      | Inspect VITE_API_BASE_URL including `/api/v1`, API readiness, exact CORS origin and whether the URL is browser-reachable. Rebuild/restart the relevant Vite execution after env changes.              |
| Native Vite cannot bind 5173                                  | Stop the Compose frontend or choose/configure another host port/origin; strictPort intentionally does not silently move it.                                                                           |
| Direct client route works on Vite but fails on another server | Configure SPA `index.html` fallback for that server; there is no Next.js server route handler.                                                                                                        |
| Node/JDK just installed but commands still missing            | Open a new terminal or use installed executable paths/process-local PATH. Do not substitute a new global toolchain unnecessarily.                                                                     |
| Maven download/build fails                                    | Inspect actual download error, network and cache; preserve pinned version/checksum. Do not turn off verification or report a cached build as a tested fresh download.                                 |
| 401 / 403 / private 404                                       | Validate `/me`, role and owner. An unowned private UUID is intentionally hidden, not a reason to reveal another customer.                                                                             |
| 409 seat conflict                                             | None of the requested set was acquired; refresh, reselect and create a new deliberate intent after resolving the previous response.                                                                   |
| Payment inline error vs decline                               | Incomplete fields prevent POST; complete bad checksum/network reaches 402. Correct format first; a definite decline permits a new keyed attempt while the hold remains valid.                         |
| Checking your booking / uncertain refund                      | Keep the original intent or refund booking-ID URL; retry the same operation. Do not infer failure from a timeout or create a replacement purchase automatically.                                      |
| Browser storage error                                         | Restore intact site storage before new writes; do not clear unknown pending state and pretend it never committed. Confirmed history remains server-side.                                              |
| Catalogue works but inventory fails                           | Inspect DB readiness and request ID. A Redis hit may outlive DB availability briefly; it is not proof inventory is writable.                                                                          |
| Redis DEGRADED                                                | Catalogue falls back to DB; restore Redis and allow the five-second backoff before observing recovery. Do not withdraw booking solely due to optional cache.                                          |
| Flyway checksum/version error                                 | Verify the exact database/environment and applied migration history; add a new migration for changes. Never repair/reset a personal database merely to make tests pass.                               |
| Test wants to truncate data                                   | Require the isolated E2E DB name or explicit disposable backend test DB; normal demo data is not test setup material.                                                                                 |

## 16. CV preparation

### Short description

Full-stack event booking application using React/TypeScript and Spring Boot, with
PostgreSQL-coordinated seat reservations, durable checkout recovery, optional Redis
catalogue caching and organiser refunds, verified against real backing services.

### Three defensible bullets

- Implemented atomic multi-seat reservations and expiry-safe checkout using PostgreSQL
  transactions, ordered row locks and allocation constraints, with tests that force
  overlapping requests and verify committed ownership across application contexts.
- Integrated a typed React/TypeScript client with durable account/environment-scoped
  operation keys, multi-tab coordination and lost-response recovery; added validated
  card entry and whole-booking refunds that retain history and release inventory safely.
- Containerised the application and configured GitHub Actions verification using
  JUnit/Testcontainers and Playwright with actual PostgreSQL/Redis, including browser
  contention, role isolation, refund retries and representative Firefox/WebKit checks.

Use first-person wording only if you can explain the implementation and your role.
If asked about process, describe the AI assistance accurately: owner requirements,
manual decisions/reviews, v0 visual starting point and Codex-assisted engineering.
Do not equate prompting alone with independent implementation expertise; practise
the concrete code/SQL reasoning in this guide.

### Claims to avoid

Do not claim real payment settlement, a production identity system, commercial users,
measured throughput/latency improvements, production-scale operation, a deployed
public backend service, universal exactly-once processing or exhaustive cross-browser/
accessibility certification. Do not claim custom implementations of PostgreSQL row
locking, React, Luhn as an original algorithm, or technologies absent here such as
Hibernate/JPA, Kafka, Kubernetes, distributed tracing or cloud preview infrastructure.
If citing test counts, identify the revision/run from section 13 rather than adding
historical totals. Strong claims are the implemented protocol and the evidence
that exercises it, with their limits stated plainly.
