import type {
  ApiBooking,
  ApiHold,
  ApiPage,
  ApiRefund,
  DemoAccount,
} from '../types'
import { events, eventSeats } from './catalogue'

type StoredHold = ApiHold & { owner: string }
type Outcome = { status: number; data: unknown; replayed?: boolean }
type Recorded = Outcome & { fingerprint: string }
type State = {
  version: 1
  holds: StoredHold[]
  bookings: ApiBooking[]
  refunds: ApiRefund[]
  idempotency: Record<string, Recorded>
}
type Options = {
  method?: string
  account?: DemoAccount | null
  body?: unknown
  key?: string
  signal?: AbortSignal
  requestId: string
}
class Failure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}
const fail = (status: number, code: string, message: string): never => {
  throw new Failure(status, code, message)
}
const ok = (data: unknown, status = 200): Outcome => ({ status, data })
const errorOutcome = (e: Failure): Outcome => ({
  status: e.status,
  data: { code: e.code, message: e.message },
})
const iso = (time: number) => new Date(time).toISOString()
const HOLD_MS = 5 * 60_000
const DB_NAME = `seatline-browser-demo-v1:${import.meta.env.BASE_URL}`
let database: Promise<IDBDatabase> | undefined

function openDatabase() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('state')
    request.onerror = () => {
      database = undefined
      reject(request.error)
    }
    request.onblocked = () => {
      database = undefined
      reject(
        new Error(
          'Local database upgrade blocked. Close other Seatline tabs and retry.',
        ),
      )
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        db.close()
        database = undefined
      }
      resolve(db)
    }
  }))
}

function effective(hold: StoredHold, now: number): ApiHold {
  const { owner: _owner, ...dto } = hold
  return {
    ...dto,
    status:
      dto.status === 'ACTIVE' && Date.parse(dto.expiresAt) <= now
        ? 'EXPIRED'
        : dto.status,
  }
}
function occupies(hold: StoredHold, now: number) {
  return (
    hold.status === 'CONFIRMED' ||
    (hold.status === 'ACTIVE' && Date.parse(hold.expiresAt) > now)
  )
}
function owned(state: State, id: string, caller: string) {
  return (
    state.holds.find((h) => h.id === id && h.owner === caller) ??
    fail(404, 'NOT_FOUND', 'Hold not found')
  )
}
function page<T>(items: T[], query: URLSearchParams): ApiPage<T> {
  const p = Number(query.get('page') ?? 0),
    size = Number(query.get('size') ?? 20)
  if (
    !Number.isInteger(p) ||
    p < 0 ||
    p > 10000 ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 50
  )
    fail(400, 'INVALID_PAGINATION', 'Page must be 0-10000 and size 1-50')
  return {
    items: items.slice(p * size, (p + 1) * size),
    page: p,
    size,
    total: items.length,
  }
}
function body(options: Options, fields: string[]): Record<string, unknown> {
  const value = options.body
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !fields.includes(k))
  )
    return fail(400, 'INVALID_REQUEST', 'Invalid request body')
  return value as Record<string, unknown>
}
function keyed(
  state: State,
  options: Options,
  caller: string,
  operation: string,
  fingerprint: string,
  run: () => Outcome,
): Outcome {
  if (!options.key || !/^[A-Za-z0-9_.:-]{1,100}$/.test(options.key))
    return fail(
      400,
      'INVALID_IDEMPOTENCY_KEY',
      'Provide a valid idempotency key',
    )
  const key = JSON.stringify([caller, operation, options.key])
  const previous = state.idempotency[key]
  if (previous) {
    if (previous.fingerprint !== fingerprint)
      return fail(
        409,
        'IDEMPOTENCY_CONFLICT',
        'Key already used with different input',
      )
    return { status: previous.status, data: previous.data, replayed: true }
  }
  let result: Outcome
  try {
    result = run()
  } catch (e) {
    if (!(e instanceof Failure)) throw e
    result = errorOutcome(e)
  }
  // Only canonical business inputs/outcomes are retained. No form/card data.
  state.idempotency[key] = { ...structuredClone(result), fingerprint }
  return result
}

// Synchronous routing inside one IndexedDB read/write transaction. All tabs of
// this origin serialize through the same store. Other visitors have separate DBs.
function dispatch(state: State, path: string, options: Options): Outcome {
  const url = new URL(path, 'https://browser-local.invalid')
  const parts = url.pathname.split('/').filter(Boolean)
  const method = options.method ?? 'GET'
  const now = Date.now() // read only after the IndexedDB transaction acquired access
  const token = options.account?.token
  const caller = token?.match(/^demo-(alice|bob|organiser)-token$/)?.[1]
  if (token && !caller)
    return fail(401, 'UNAUTHENTICATED', 'Invalid demo token')
  const organiser = caller === 'organiser'
  const requireRole = (role: 'CUSTOMER' | 'ORGANISER') => {
    if (!caller) return fail(401, 'UNAUTHENTICATED', 'Choose a demo account')
    if ((role === 'ORGANISER') !== organiser)
      return fail(
        403,
        'FORBIDDEN',
        'This account cannot perform that operation',
      )
  }
  if (parts[0] === 'me' && method === 'GET') {
    if (!caller) return fail(401, 'UNAUTHENTICATED', 'Choose a demo account')
    return ok({
      id: caller,
      role: organiser ? 'ORGANISER' : 'CUSTOMER',
      mode: 'demo',
    })
  }
  if (parts[0] === 'events' && method === 'GET') {
    if (!parts[1]) {
      const filters = ['q', 'category', 'city'].map((k, i) => {
        const value = (url.searchParams.get(k) ?? '').trim().toLowerCase()
        if (value.length > [100, 40, 80][i])
          fail(400, 'INVALID_FILTER', 'Filter is too long')
        return value
      })
      const [q, category, city] = filters
      return ok(
        page(
          events.filter(
            (e) =>
              (!q || `${e.title} ${e.description}`.toLowerCase().includes(q)) &&
              (!category || e.category.toLowerCase() === category) &&
              (!city || e.city.toLowerCase() === city),
          ),
          url.searchParams,
        ),
      )
    }
    const event =
      events.find((e) => e.id === parts[1]) ??
      fail(404, 'NOT_FOUND', 'Event not found')
    if (parts[2] === 'seats')
      return ok({
        eventId: event.id,
        asOf: iso(now),
        seats: eventSeats(event).map((s) => {
          const allocation = state.holds.find(
            (h) =>
              h.eventId === event.id &&
              occupies(h, now) &&
              h.seats.some((held) => held.id === s.id),
          )
          return {
            ...s,
            availability: allocation
              ? allocation.status === 'CONFIRMED'
                ? 'BOOKED'
                : 'HELD'
              : 'AVAILABLE',
          }
        }),
      })
    return ok(event)
  }
  if (parts[0] === 'holds') {
    requireRole('CUSTOMER')
    if (!parts[1] && method === 'POST') {
      const input = body(options, ['eventId', 'seatIds'])
      if (
        typeof input.eventId !== 'string' ||
        !Array.isArray(input.seatIds) ||
        input.seatIds.length < 1 ||
        input.seatIds.length > 8 ||
        input.seatIds.some((s) => typeof s !== 'string')
      )
        return fail(400, 'INVALID_SEATS', 'Choose 1-8 valid seats')
      const ids = input.seatIds as string[]
      if (new Set(ids).size !== ids.length)
        return fail(400, 'DUPLICATE_SEATS', 'Choose each seat once')
      return keyed(
        state,
        options,
        caller!,
        'create-hold',
        JSON.stringify([input.eventId, [...ids].sort()]),
        () => {
          const event =
            events.find((e) => e.id === input.eventId) ??
            fail(404, 'NOT_FOUND', 'Event not found')
          const inventory = eventSeats(event)
          const selected = ids.map(
            (id) =>
              inventory.find((s) => s.id === id) ??
              fail(400, 'INVALID_SEATS', 'Seat does not belong to this event'),
          )
          if (
            state.holds.some(
              (h) =>
                occupies(h, now) && h.seats.some((s) => ids.includes(s.id)),
            )
          )
            return fail(
              409,
              'SEAT_UNAVAILABLE',
              'One or more seats are no longer available',
            )
          const hold: StoredHold = {
            id: crypto.randomUUID(),
            owner: caller!,
            eventId: event.id,
            status: 'ACTIVE',
            createdAt: iso(now),
            expiresAt: iso(now + HOLD_MS),
            currency: event.currency,
            totalMinor: selected.reduce((t, s) => t + s.priceMinor, 0),
            seats: selected.map(({ id, section, row, label, priceMinor }) => ({
              id,
              section,
              row,
              label,
              priceMinor,
            })),
          }
          state.holds.push(hold)
          return ok(effective(hold, now), 201)
        },
      )
    }
    if (parts[2] === 'simulated-checkout' && method === 'POST') {
      const input = body(options, ['outcome'])
      if (!['SUCCESS', 'DECLINE'].includes(String(input.outcome)))
        return fail(400, 'INVALID_REQUEST', 'Invalid checkout outcome')
      return keyed(
        state,
        options,
        caller!,
        'confirm',
        JSON.stringify([parts[1], input.outcome]),
        () => {
          const hold = owned(state, parts[1], caller!)
          if (hold.status === 'CONFIRMED')
            return ok(state.bookings.find((b) => b.holdId === hold.id)!)
          if (hold.status === 'REFUNDED')
            return fail(409, 'BOOKING_REFUNDED', 'Booking was refunded')
          if (hold.status === 'CANCELLED')
            return fail(409, 'HOLD_CANCELLED', 'Hold was cancelled')
          if (effective(hold, now).status === 'EXPIRED')
            return fail(410, 'HOLD_EXPIRED', 'Your reservation has expired')
          if (input.outcome === 'DECLINE')
            return fail(
              402,
              'PAYMENT_DECLINED',
              'Payment declined; your hold remains active',
            )
          const booking: ApiBooking = {
            id: crypto.randomUUID(),
            holdId: hold.id,
            eventId: hold.eventId,
            confirmedAt: iso(now),
            currency: hold.currency,
            totalMinor: hold.totalMinor,
            seats: hold.seats,
            status: 'CONFIRMED',
            refundedAt: null,
          }
          hold.status = 'CONFIRMED'
          state.bookings.push(booking)
          return ok(booking)
        },
      )
    }
    const hold = owned(state, parts[1], caller!)
    if (method === 'GET') return ok(effective(hold, now))
    if (method === 'DELETE') {
      if (hold.status === 'CONFIRMED' || hold.status === 'REFUNDED')
        return fail(
          409,
          'HOLD_CONFIRMED',
          'Booking requires an organiser refund',
        )
      if (effective(hold, now).status === 'EXPIRED')
        return fail(410, 'HOLD_EXPIRED', 'Your reservation has expired')
      hold.status = 'CANCELLED'
      return ok(effective(hold, now))
    }
  }
  const bookingPage = () =>
    page(
      [...state.bookings]
        .filter(
          (b) =>
            organiser ||
            state.holds.some((h) => h.id === b.holdId && h.owner === caller),
        )
        .sort(
          (a, b) =>
            b.confirmedAt.localeCompare(a.confirmedAt) ||
            a.id.localeCompare(b.id),
        ),
      url.searchParams,
    )
  if (parts[0] === 'bookings' && method === 'GET') {
    requireRole('CUSTOMER')
    if (!parts[1]) return ok(bookingPage())
    const booking =
      state.bookings.find((b) => b.id === parts[1]) ??
      fail(404, 'NOT_FOUND', 'Booking not found')
    owned(state, booking.holdId, caller!)
    return ok(booking)
  }
  if (parts[0] === 'organiser') {
    requireRole('ORGANISER')
    if (parts[1] === 'summary' && method === 'GET')
      return ok({
        asOf: iso(now),
        catalogueCache: {
          status: 'BROWSER_LOCAL',
          failures: 0,
          lastFailure: '',
          optional: true,
        },
        events: events.map((e) => {
          const holds = state.holds.filter((h) => h.eventId === e.id)
          const confirmed = holds.filter((h) => h.status === 'CONFIRMED')
          return {
            event_id: e.id,
            title: e.title,
            currency: e.currency,
            total_seats: eventSeats(e).length,
            booked_seats: confirmed.reduce((n, h) => n + h.seats.length, 0),
            held_seats: holds
              .filter((h) => h.status === 'ACTIVE' && occupies(h, now))
              .reduce((n, h) => n + h.seats.length, 0),
            simulated_revenue_minor: confirmed.reduce(
              (n, h) => n + h.totalMinor,
              0,
            ),
          }
        }),
      })
    if (parts[1] === 'bookings' && !parts[2] && method === 'GET')
      return ok(bookingPage())
    if (parts[1] === 'bookings' && parts[3] === 'refund' && method === 'POST') {
      const booking =
        state.bookings.find((b) => b.id === parts[2]) ??
        fail(404, 'NOT_FOUND', 'Booking not found')
      const existing = state.refunds.find((r) => r.bookingId === booking.id)
      if (existing) return ok(existing)
      const hold = state.holds.find((h) => h.id === booking.holdId)!
      if (hold.status !== 'CONFIRMED')
        return fail(409, 'BOOKING_UNAVAILABLE', 'Booking cannot be refunded')
      const refund: ApiRefund = {
        id: crypto.randomUUID(),
        bookingId: booking.id,
        refundedAt: iso(now),
        amountMinor: booking.totalMinor,
        currency: booking.currency,
      }
      hold.status = 'REFUNDED'
      booking.status = 'REFUNDED'
      booking.refundedAt = refund.refundedAt
      state.refunds.push(refund)
      return ok(refund)
    }
  }
  return fail(404, 'NOT_FOUND', 'Resource not found')
}

export async function browserRequest(
  path: string,
  options: Options,
): Promise<Response> {
  try {
    const db = await openDatabase()
    options.signal?.throwIfAborted()
    const result = await new Promise<Outcome>((resolve, reject) => {
      const transaction = db.transaction('state', 'readwrite')
      const store = transaction.objectStore('state')
      const read = store.get('inventory')
      let outcome: Outcome
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('Local transaction aborted'))
      transaction.oncomplete = () => resolve(outcome)
      read.onsuccess = () => {
        try {
          options.signal?.throwIfAborted()
          const state: State = read.result ?? {
            version: 1,
            holds: [],
            bookings: [],
            refunds: [],
            idempotency: {},
          }
          if (
            state.version !== 1 ||
            !Array.isArray(state.holds) ||
            !Array.isArray(state.bookings) ||
            !Array.isArray(state.refunds) ||
            !state.idempotency
          )
            throw new Error('Unrecognised local data')
          try {
            outcome = dispatch(state, path, options)
          } catch (e) {
            if (!(e instanceof Failure)) throw e
            outcome = errorOutcome(e)
          }
          store.put(state, 'inventory')
        } catch (e) {
          reject(e)
          transaction.abort()
        }
      }
    })
    options.signal?.throwIfAborted()
    const data =
      result.status >= 400
        ? { ...(result.data as object), requestId: options.requestId }
        : result.data
    return Response.json(data, {
      status: result.status,
      headers: {
        'X-Request-ID': options.requestId,
        ...(result.replayed ? { 'Idempotency-Replayed': 'true' } : {}),
      },
    })
  } catch (e) {
    if (options.signal?.aborted) throw e
    return Response.json(
      {
        code: 'LOCAL_STORAGE_UNAVAILABLE',
        message:
          'Browser data could not be read or saved. Allow site storage and retry the original operation.',
        requestId: options.requestId,
      },
      { status: 503, headers: { 'X-Request-ID': options.requestId } },
    )
  }
}
