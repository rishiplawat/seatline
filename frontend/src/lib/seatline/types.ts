// Shapes mirror the Seatline API v1 contract (docs/frontend-handoff.md).
// Only fields the backend actually returns belong here.

export type CategoryCode =
  'MUSIC' | 'CLASSICAL' | 'THEATRE' | 'DEMO' | (string & {})

export type ApiEvent = {
  id: string
  slug: string
  title: string
  category: CategoryCode
  description: string
  venue: string
  city: string
  startsAt: string
  artworkKey: string
  currency: string
}

export type SeatAvailability = 'AVAILABLE' | 'HELD' | 'BOOKED'

export type ApiSeat = {
  id: string
  section: string
  row: string
  label: string
  x: number
  y: number
  priceMinor: number
  currency: string
  availability: SeatAvailability
}

export type ApiSeatMap = {
  eventId: string
  asOf: string
  seats: ApiSeat[]
}

export type ApiPage<T> = {
  items: T[]
  page: number
  size: number
  total: number
}

export type ApiErrorBody = {
  code: string
  message: string
  requestId: string
}

export type EventQuery = {
  q?: string
  category?: string
  city?: string
  page?: number
  size?: number
}

/** Hold and Booking seats carry only these fields (no coordinates or availability). */
export type ApiHoldSeat = {
  id: string
  section: string
  row: string
  label: string
  priceMinor: number
}

export type HoldStatus =
  'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'CONFIRMED' | 'REFUNDED'

export type ApiHold = {
  id: string
  eventId: string
  status: HoldStatus
  createdAt: string
  expiresAt: string
  currency: string
  totalMinor: number
  seats: ApiHoldSeat[]
}

export type ApiBooking = {
  id: string
  holdId: string
  eventId: string
  confirmedAt: string
  currency: string
  totalMinor: number
  seats: ApiHoldSeat[]
  status: 'CONFIRMED' | 'REFUNDED'
  refundedAt: string | null
}

export type ApiRefund = {
  id: string
  bookingId: string
  refundedAt: string
  amountMinor: number
  currency: string
}

export type CheckoutOutcome = 'SUCCESS' | 'DECLINE'

export type ApiOrganiserEvent = {
  event_id: string
  title: string
  currency: string
  total_seats: number
  booked_seats: number
  held_seats: number
  simulated_revenue_minor: number
}

export type ApiOrganiserSummary = {
  asOf: string
  events: ApiOrganiserEvent[]
  catalogueCache: {
    status: string
    failures: number
    lastFailure: string
    optional: boolean
  }
}

/** Write responses carry the Idempotency-Replayed flag and request ID. */
export type ApiResult<T> = {
  data: T
  replayed: boolean
  requestId: string
}

export type DemoAccountId = 'alice' | 'bob' | 'organiser'

export type DemoAccount = {
  id: DemoAccountId
  name: string
  role: 'CUSTOMER' | 'ORGANISER'
  token: string
}
