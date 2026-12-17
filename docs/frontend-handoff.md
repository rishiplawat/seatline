# Frontend handoff and v0 brief - API v1

Reviewed against the implementation on 16 December 2026: [DTOs](../backend/src/main/java/dev/seatline/api/Models.java),
[reservation logic](../backend/src/main/java/dev/seatline/reservations/Reservations.java),
[organiser query](../backend/src/main/java/dev/seatline/operations/OperationsController.java)
and [demo seed](../backend/src/main/resources/db/demo/V2__fictional_catalogue.sql).
This is the single frontend contract/design handoff. The integrated React/TypeScript/
Vite application is now implemented under `frontend/`; startup and verification are
in [README](../README.md). The v0 brief below is retained as design context.

Client routes: `/`, `/events/:id`, `/events/:id/seats`, `/holds/:id`,
`/bookings/:id`, `/bookings`, `/organiser`. React Router anchors support fresh-load
clicks, direct URLs, refresh, history, keyboard and new tabs. Artwork/category/city
presentation data lives in `frontend/src/lib/seatline/presentation.ts`; provenance
is in `frontend/ASSETS.md`. Fonts are self-hosted. No v0 mock operations are used.

The typed client in `frontend/src/lib/seatline/api.ts` uses 12-second request bounds.
`client-store.ts` persists independent v2 records by API URL/caller/operation; Web
Locks coordinate tabs. `booking-flow.ts` coalesces submissions and retries original
keys (three hold attempts / four checkout attempts), then offers explicit recovery.
Receipt writes precede pending-key removal. Selecting an account revalidates `/me`
and immediately hides private views; delayed responses cannot restore an old account.
Confirmed bookings are displayed only after owned booking retrieval. At countdown
zero the client stops new checkout and refreshes server hold/map state; unresolved
checkout takes priority over apparent expiry. These are browser recovery aids;
PostgreSQL still enforces all inventory and ownership guarantees.

Current checkout uses a local card form instead of outcome buttons. It validates
name, number length, expiry through the end of the stated UTC month,
and a 3-digit CVV (4 for Amex). Missing/incomplete numbers fail inline. A full-length
number with an invalid Luhn checksum or mismatched network submits
`DECLINE`; a matching Visa/Mastercard/Amex format submits `SUCCESS`. Mastercard
prefixes are 51-55 and 2221-2720; Visa starts 4, Amex 34/37. This is form validation,
not issuer authorisation. **Card fields never leave component memory**: requests
contain only the existing outcome. Saved intents additionally contain hold ID,
idempotency key and an optional reason enum (`INVALID_CARD_NUMBER` or
`NETWORK_MISMATCH`), never card fields. After a backend 402 the declined section
shows the reason and current request ID. Uncertain responses retain the same saved
key/outcome/reason across reload; a deliberate corrected attempt uses a new key.
Only the selected identity's profile and Guest are offered (Guest alone for anonymous
form use). Profiles use [public test cards](https://docs.stripe.com/testing#cards)
and future expiries; they do not switch identity or relax roles. On a definite
decline, fields remain for correction; reload clears fields, and pending checkout
recovery replays the saved outcome without requiring them again.

Product copy uses one persistent “Demo - fictional events and simulated payments”
banner and `(demo)` account labels. Editorial descriptions omit the seed's trailing
“Fictional event.” sentence; backend catalogue records and API routes are unchanged.
Live seat maps poll every 15 seconds while visible and refresh on focus. `asOf` is
the last server snapshot time. Event dates remain fixed 2027 catalogue dates; no
display-only date shifting or automatic retiming of existing bookings is implemented.

## Integration and demo identity

Target React, TypeScript and Vite under `frontend/`. Configure
`VITE_API_BASE_URL=http://localhost:8080/api/v1`; paths below are relative to it.
Backend `FRONTEND_ORIGIN` permits one exact origin, default `http://localhost:5173`.
A hosted v0 preview needs a reachable backend and matching CORS origin to use live
data; otherwise use explicitly labelled design fixtures. OpenAPI: `/api/openapi`;
Swagger UI: `/docs` (both outside the `/api/v1` base).

| Demo account | Token sent as `Authorization: Bearer <token>` | `/me` identity / role |
|---|---|---|
| Alice | `demo-alice-token` | `alice` / `CUSTOMER` |
| Bob | `demo-bob-token` | `bob` / `CUSTOMER` |
| Organiser | `demo-organiser-token` | `organiser` / `ORGANISER` |

`GET /me` returns, for example, `{"id":"alice","role":"CUSTOMER","mode":"demo"}`.
Use a clearly labelled account switcher; these fixed public tokens exist only in
the explicit `demo` profile. There is no login/signup/token-refresh endpoint,
password flow, or server session; logout clears the UI's selection. Never submit
user IDs/roles as authentication. Tokens are fixed opaque strings with no expiry.
On switching accounts, isolate private caches
and pending actions by caller and API base URL. An invalid token causes 401 even
on public routes; anonymous catalogue requests should omit Authorization.

## Implemented journeys and routes

| Journey / route | Access | Result |
|---|---|---|
| Discover: `GET /events` | Public | 200 `{items: Event[], page, size, total}` |
| Details: `GET /events/{id}` | Public | 200 Event; UUID lookup, no slug lookup |
| Select: `GET /events/{id}/seats` | Public | 200 full SeatMap, uncached |
| Reserve: `POST /holds` | Customer + idempotency key | 201 Hold; 1–8 distinct seats, all acquired or none |
| Resume: `GET /holds/{id}` | Owning customer | 200 Hold with effective status |
| Release: `DELETE /holds/{id}` | Owning customer | 200 cancelled Hold; repeated cancellation also 200 |
| Checkout: `POST /holds/{id}/simulated-checkout` | Owning customer + key | 200 Booking on SUCCESS; 402 on DECLINE |
| Confirmation: `GET /bookings/{id}` | Owning customer | 200 Booking |
| My bookings: `GET /bookings` | Customer | 200 `{items: Booking[], page, size, total}` |
| Organiser: `GET /organiser/summary` | Organiser only | 200 aggregate summary described below |
| Manage bookings: `GET /organiser/bookings?page=0&size=10` | Organiser only | 200 paged Booking records, without customer identities |
| Full refund: `POST /organiser/bookings/{id}/refund` | Organiser only | 200 Refund; naturally idempotent by booking ID, no body/key required |
| Capabilities: `GET /meta` | Public | Application/version/API/contract/mode/capabilities; payments `simulated-only` |

Browse → details → select locally → explicitly reserve → review active hold →
simulate checkout → show saved booking → retrieve through My bookings. Selecting
a seat alone creates no hold. Offer cancellation while active. Another customer's
holds/bookings return 404. An organiser cannot use customer booking/hold endpoints.
There is no list-holds endpoint; retain the hold ID to resume it.

`GET /events?page=0&size=20&q=aurora&category=MUSIC&city=London` supports:

- `q`: case-insensitive substring of title/description, max 100 characters.
- `category` (max 40) and `city` (max 80): case-insensitive exact matches.
- Filters are trimmed; omitted/empty means no restriction. Multiple filters combine.
- Zero-based `page` 0–10000, `size` 1–50, defaults 0/20. Events sort by start then ID.
  Bookings use the same bounds/defaults, newest confirmation first then booking ID.

There are no date/price/availability filters, selectable sorting, autocomplete,
category-list endpoint, or booking search. The seat map is not paginated.

## Available data and consistent examples

Event/seat IDs and event content below match the seed. Availability is an example
snapshot; hold/booking IDs and June 2027 action times are illustrative, not live records.
`GET /events/10000000-0000-0000-0000-000000000001`:

```json
{
  "id":"10000000-0000-0000-0000-000000000001",
  "slug":"aurora-after-dark","title":"Aurora After Dark","category":"MUSIC",
  "description":"An atmospheric evening of electronic soul, live strings and projected light. Fictional event.",
  "venue":"The Glasshouse","city":"London","startsAt":"2027-06-12T19:30:00Z",
  "artworkKey":"aurora-after-dark","currency":"GBP"
}
```

Venue data consists solely of `venue` and `city` strings on Event; there is no Venue
entity/API. Other seeded events: Orbit Chamber Ensemble (`CLASSICAL`, Meridian Hall,
Bristol, `2027-07-03T18:00:00Z`, artwork `orbit-chamber`) and The Last Lantern
(`THEATRE`, Lantern Theatre, Manchester, `2027-08-21T18:30:00Z`, artwork `last-lantern`).
Their event IDs end in `0002` and `0003` respectively using the same prefix above.
The six-seat Contention Lab fixture (`DEMO`, Seatline Studio, London) ends in `0004`
and is included in catalogue results. All current fixtures use GBP.

The three consumer events each have 96 seats: Stalls/Balcony, rows A–D, seats 1–12.
Aurora/Orbit prices are 5500/3500 minor units; Lantern prices are 6000/4000.
Contention Lab has Studio A1–A6, each 2500. The following SeatMap is an excerpt
containing Aurora's real Stalls A1; the API returns every seat:

```json
{"eventId":"10000000-0000-0000-0000-000000000001","asOf":"2027-06-01T12:00:00Z","seats":[{"id":"c8945f9f-af1f-0317-4eba-6adbd25d4f3a","section":"Stalls","row":"A","label":"1","x":32,"y":36,"priceMinor":5500,"currency":"GBP","availability":"AVAILABLE"}]}
```

`x/y` are layout coordinates, not browser pixels or geographic coordinates. Scale
them responsively; seat labels are strings. `POST /holds` with headers
`Authorization: Bearer demo-alice-token`, `Content-Type: application/json`,
`Idempotency-Key: 1c756886-fb30-4414-9ca1-231edec44f71`:

```json
{"eventId":"10000000-0000-0000-0000-000000000001","seatIds":["c8945f9f-af1f-0317-4eba-6adbd25d4f3a"]}
```

Example 201 Hold (also the shape returned by GET/cancel):

```json
{"id":"30000000-0000-4000-8000-000000000001","eventId":"10000000-0000-0000-0000-000000000001","status":"ACTIVE","createdAt":"2027-06-01T12:00:00Z","expiresAt":"2027-06-01T12:05:00Z","currency":"GBP","totalMinor":5500,"seats":[{"id":"c8945f9f-af1f-0317-4eba-6adbd25d4f3a","section":"Stalls","row":"A","label":"1","priceMinor":5500}]}
```

`POST /holds/30000000-0000-4000-8000-000000000001/simulated-checkout`, with the same
auth/content headers and a separate key `73fd0955-010f-4bcb-a79e-997b68285d98`:

```json
{"outcome":"SUCCESS"}
```

Example 200 Booking (also GET/history item shape):

```json
{"id":"40000000-0000-4000-8000-000000000001","holdId":"30000000-0000-4000-8000-000000000001","eventId":"10000000-0000-0000-0000-000000000001","confirmedAt":"2027-06-01T12:01:00Z","currency":"GBP","totalMinor":5500,"seats":[{"id":"c8945f9f-af1f-0317-4eba-6adbd25d4f3a","section":"Stalls","row":"A","label":"1","priceMinor":5500}]}
```

Hold/Booking seats contain only `id,section,row,label,priceMinor`, not coordinates
or availability. Fetch Event using `eventId` for title/venue/start in confirmation
and history; these are not embedded snapshots. Booking additionally has `status`
(`CONFIRMED` or `REFUNDED`) and nullable `refundedAt` (UTC ISO timestamp).
Hold seat prices are snapshots; use returned `totalMinor` for checkout. Money uses
integer minor units plus explicit currency (5500 GBP = £55.00). Current amounts fit
JavaScript safe integers; avoid floating-point total calculations. Timestamps are
UTC ISO-8601; format for the viewer and label the display timezone explicitly.

## Seat states, expiry and request recovery

| State | Exact meaning / UI |
|---|---|
| `AVAILABLE` | Snapshot shows no valid allocation; acquisition can still lose a race. |
| `HELD` | An unexpired ACTIVE hold owns it. Public map gives no owner/hold ID. |
| `BOOKED` | A confirmed hold owns it; unavailable, no expiry. |
| Selected / held by you | UI-only overlays from local selection or the current customer's known ACTIVE hold. Never infer ownership from HELD alone. |

Hold statuses: `ACTIVE` is currently valid; `EXPIRED` is ACTIVE at/after its expiry;
`CANCELLED` was released; `CONFIRMED` became a booking; `REFUNDED` was subsequently
cancelled/refunded by the organiser. Expired allocations may remain
physically stored but appear AVAILABLE. The database decides validity even if
cleanup is delayed. Confirmation checks time after acquiring inventory locks:
strictly before expiry can win; equality/later returns 410. Confirm/cancel races
have one terminal winner; a confirmed hold cannot be cancelled.

Default hold duration is five minutes, configurable from 10 seconds to 30 minutes.
Always use returned `expiresAt`, never restart a fixed timer on reload/replay.
Hold responses have no `serverNow`; SeatMap `asOf` provides a database-time sample
for an approximate clock offset. Use a monotonic elapsed timer between refreshes;
network delay makes this advisory. Refresh hold/map on return from background,
reload, conflict or countdown zero. At zero, stop starting new checkout actions and
offer reselection after reconciliation. A confirmation that passed its time check
may commit after the displayed deadline; an in-flight checkout must still resolve.

For each new hold or checkout intent, generate a key (UUID recommended) and persist
`{apiBase,caller,operation,key,body,holdId?,bookingId?}` in browser storage **before**
sending. Keep it across rerenders/navigation/reloads; isolate it across identities
and environments. Coalesce double-clicks into the same pending action. Keys are
caller + operation scoped, 1–100 ASCII letters/digits/`_ . : -`; seat order is immaterial.
Changing event/seats/hold/outcome requires a new deliberate intent/key after the
previous action is resolved. Reusing a key with different input gives 409.

Successes and business failures are stored durably; malformed input/key syntax may
be rejected before storage. `Idempotency-Replayed: true` returns the **original**
status/body, not fresh validity: a replay can say ACTIVE after expiry or repeat an
old seat conflict after availability changes. GET current state. A new attempt
after a resolved conflict/decline uses a new key. Backend keys have no automatic expiry.

- **Hold creation timeout:** retain selection, caller, body and key; retry that exact
  POST to recover its hold ID, then GET the hold. There is no customer hold-list API.
- **Checkout timeout/network loss/uncertain 5xx:** show “Checking your booking”, keep
  the original key/outcome/hold ID, and retry the same POST with bounded backoff. An
  aborted fetch does not cancel the transaction. A timeout, countdown zero, or a
  concurrent status read is not proof checkout failed. Do not start another purchase.
- **Recovery:** a successful replay yields the booking ID; GET that booking. GET hold
  provides status but no booking ID; paginated My bookings can also be matched by
  `holdId`. Even a new confirmation key on an already confirmed hold returns its
  existing booking, but original-key replay is the normal recovery path.

`{"outcome":"DECLINE"}` deterministically returns 402 and leaves an active hold
available for another simulator attempt until expiry/cancellation. Display the
decline, retain the countdown, and use a new key for a fresh SUCCESS/DECLINE attempt.
Never transmit/store card fields, contact a payment provider or present real ticket delivery.

## Errors and organiser scope

Errors contain `code,message,requestId`, for example:

```json
{"code":"SEAT_UNAVAILABLE","message":"At least one requested seat is unavailable; no seats were acquired","requestId":"demo-conflict-001"}
```

Every response has `X-Request-ID`; clients may supply 1–64 ASCII letters/digits/`_ -`.
Each retry/replayed error uses the current request ID. CORS exposes this header and
`Idempotency-Replayed`. Show a copyable request ID; branch on codes, not message text.

| HTTP / code | Frontend response |
|---|---|
| 400 `INVALID_REQUEST`, `INVALID_SEATS`, `DUPLICATE_SEATS`, `INVALID_PAGINATION`, `INVALID_FILTER`, `INVALID_IDEMPOTENCY_KEY` | Correct input; do not silently change a pending keyed request. |
| 401 `UNAUTHENTICATED` / 403 `FORBIDDEN` | Re-select/validate demo account / show role restriction. |
| 404 `NOT_FOUND` | Missing or unowned private resource; never reveal another customer. |
| 409 `SEAT_UNAVAILABLE` | None acquired; refresh map, explain conflict and allow reselection. |
| 409 `IDEMPOTENCY_CONFLICT` | Recover original action; do not auto-generate a replacement key. |
| 409 `HOLD_CANCELLED`, `HOLD_CONFIRMED`, `HOLD_UNAVAILABLE` | Refresh/reconcile hold and booking; offer a valid next step. |
| 410 `HOLD_EXPIRED` | Return to seats after resolving any uncertain checkout. |
| 402 `PAYMENT_DECLINED` | Hold retained; offer another simulated attempt or cancel. |
| 503 `DATABASE_UNAVAILABLE` / 500 `INTERNAL_ERROR` | Retry/reconcile pending writes with the same key, with backoff and visible status. |
| 405 / 406 / 415 | `METHOD_NOT_ALLOWED` / `NOT_ACCEPTABLE` / `UNSUPPORTED_MEDIA_TYPE`; fix API integration (JSON). |
| 413 `REQUEST_TOO_LARGE` | JSON request limit is 16 KiB. |

The organiser journey is switch account → inspect totals/bookings → Remove reservation
→ confirm full refund in an accessible dialog. Keep booking/Escape cancel the dialog
without mutation; pending confirmation disables dismissal and duplicate submits.
POST returns `{id,bookingId,refundedAt,amountMinor,currency}` with the same record on
every repeat. A lost response is recovered by retrying the same booking-ID URL or
refreshing its status. No external refund service is contacted. Original price totals
are refunded in full, with no partial refunds/fees. Seats are released atomically;
history remains accessible to its original customer with cancelled/refunded copy.
Private booking/hold and seat-map caches are invalidated after a successful refund.
Summary revenue is net of refunded bookings; refunded seats are available unless
subsequently acquired by another customer. Only the server may authorise this action.
`GET /organiser/summary` returns all events, counts and simulated revenue. Example
excerpt consistent with the booking above (event rows deliberately use snake_case):

```json
{"asOf":"2027-06-01T12:02:00Z","events":[{"event_id":"10000000-0000-0000-0000-000000000001","title":"Aurora After Dark","currency":"GBP","total_seats":96,"booked_seats":1,"held_seats":0,"simulated_revenue_minor":5500}],"catalogueCache":{"status":"NO_KNOWN_FAILURE","failures":0,"lastFailure":"never","optional":true}}
```

Derive available count as total minus booked minus held; keep revenue separated by
currency. Cache status may be `DEGRADED`; NO_KNOWN_FAILURE is not an active health
probe. There is no event/price editing, attendee list, customer profile lookup,
partial refunds, exports or sales time series. The optional diagnostic hold GET
requires `demo,diagnostic` plus organiser role; it is engineering tooling, not a
consumer/organiser product screen (see [operational contract](operational-contract-v1.md)).

## Presentation data the backend does not supply

| Available / derivable | Design-layer additions, explicitly separate from API data |
|---|---|
| `artworkKey` | Frontend asset manifest keyed by it: licensed photography, alt text, crops and credits; no backend image URLs. |
| Category codes `MUSIC`, `CLASSICAL`, `THEATRE`, `DEMO` | Display labels such as Music, Classical, Theatre, Demo; no taxonomy service. |
| Event title, description, start, venue and city | Branding/editorial hero treatment; no artist lineup, end time, venue timezone, address, coordinates, venue photos or accessibility details. |
| Seat coordinates, section/row/label and prices | Accessible visual layout/legend; no stage geometry, wheelchair/VIP classifications or automatic best-seat selection. |
| Seat-map prices; hold/booking totals | No catalogue starting-price field, list-level remaining count, fees, taxes, discounts or promo codes. Do not invent totals. |
| Booking UUID and confirmation time | Simulated booking reference; no QR/barcode, PDF ticket, email delivery or real payment receipt. |

## Concise brief to give v0

Design **Seatline**, a premium consumer event-booking website, for later React /
TypeScript / Vite integration. Use the fictional events and exact data contract
above. Establish original branding, expressive typography, generous spacing,
editorial event photography with clear rights/placeholders, restrained colour and
polished motion. Keep the design portable; no Next.js/server-action dependency.
Show a discreet persistent “Demo — fictional events and simulated payments” label
and explicit Alice/Bob/Organiser account selection.

| Required screen | Desktop and mobile journey |
|---|---|
| Discovery | Desktop editorial hero, search/filter bar and event grid; mobile stacked cards with a filter sheet using only q/category/city. |
| Event details | Prominent art, description, date/venue/city and clear seat-selection CTA; mobile content hierarchy and sticky CTA. |
| Seat selection | Desktop map plus selection/price summary; mobile zoomable map and expandable selection tray with sticky reserve CTA. Keyboard-operable seats, non-colour-only legend and readable row/seat labels. |
| Checkout | Owned hold, authoritative countdown, seats and total; desktop summary beside the validated card form, mobile stacked summary/actions. Pay CTA and inline validation/decline errors; card fields stay in browser memory. |
| Confirmation | Confirmed simulated booking reference, selected seats, total and event details; clear route to My bookings on either viewport. |
| My bookings | Paginated owned bookings with event details; desktop list/cards, mobile single-column cards and accessible paging. |
| Small organiser view | Per-event inventory/net revenue, paged bookings and a full-refund confirmation dialog; responsive cards. No event editing or customer records. |

Include skeleton/loading states; empty search with reset filters, empty history
with browse CTA, and no available seats. Design explicit atomic seat-conflict
reselection, expired-hold recovery, payment decline with retained countdown, and
uncertain checkout “Checking your booking” states. Disable duplicate submissions
while pending, keep selections readable, announce status changes accessibly and
respect reduced motion. Design mocks must label assets/fixtures as presentation
data and must not imply a successful booking until its response is resolved.
The separately labelled [GitHub Pages browser demo](https://rishiplawat.github.io/seatline/)
now uses this UI with an API-shaped IndexedDB implementation. The default build
remains backend-connected; browser-demo mode uses `/seatline/` and hash routing.
Its single banner identifies local bookings. Separate visitors do not share
inventory, device time governs expiry, and clearing site data loses local history.
Card fields remain memory-only in both modes. See the
[operational contract](operational-contract-v1.md#explicit-browser-demo-build) for
build/deployment and storage details. Backend failure never activates this mode.
