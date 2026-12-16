import { useState } from 'react'
import { useBooking, useBookings, useEvent } from '@/lib/seatline/hooks'
import { formatEventDate, formatMoney } from '@/lib/seatline/format'
import type { ApiBooking, DemoAccount } from '@/lib/seatline/types'
import { AppLink } from './app-link'
import { buttonStyles } from './button-styles'
import { Loading, Problem } from './status-panel'
import { SeatSummary } from './checkout'
import { EventArtwork } from './event-artwork'
export function Confirmation({
  account,
  id,
}: {
  account: DemoAccount
  id: string
}) {
  const { data: booking, error, mutate } = useBooking(account, id)
  const { data: event } = useEvent(booking?.eventId)
  if (error)
    return (
      <Problem
        error={error}
        onRetry={() => void mutate().catch(() => undefined)}
      />
    )
  if (!booking) return <Loading label="Retrieving confirmed booking" />
  return (
    <article className="mx-auto max-w-4xl px-4 py-12 md:px-8 md:py-20">
      <p className="mb-3 text-sm uppercase tracking-widest">
        Payment simulator · Nothing charged
      </p>
      <h1 className="font-display text-5xl font-bold tracking-tight md:text-7xl">
        You’re booked.
      </h1>
      <p className="mt-4 text-lg text-muted-foreground">
        Your simulated booking is confirmed, {account.name}.
      </p>
      <div className="mt-10 flex flex-col gap-5 rounded-3xl border bg-card p-6 md:p-8">
        {event && (
          <>
            <EventArtwork
              artworkKey={event.artworkKey}
              className="aspect-[21/9] rounded-2xl"
            />
            <h2 className="font-display text-3xl font-bold">{event.title}</h2>
            <p>
              {formatEventDate(event.startsAt).long} · {event.venue},{' '}
              {event.city}
            </p>
          </>
        )}
        <SeatSummary seats={booking.seats} currency={booking.currency} />
        <p className="flex justify-between border-t pt-4">
          <span>Total</span>
          <strong>{formatMoney(booking.totalMinor, booking.currency)}</strong>
        </p>
        <dl className="grid gap-3 break-all text-sm">
          <div>
            <dt className="text-muted-foreground">Booking reference</dt>
            <dd data-testid="booking-id">{booking.id}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Confirmed</dt>
            <dd>
              {new Date(booking.confirmedAt).toLocaleString('en-GB', {
                timeZone: 'Europe/London',
              })}{' '}
              (UK time)
            </dd>
          </div>
        </dl>
        <p className="text-sm text-muted-foreground">
          Fictional event · No real ticket, email or payment receipt will be
          issued.
        </p>
      </div>
      <div className="mt-8 flex flex-wrap gap-3">
        <AppLink
          href="/bookings"
          className={buttonStyles({ variant: 'ink', size: 'lg' })}
        >
          My bookings
        </AppLink>
        <AppLink
          href="/"
          className={buttonStyles({ variant: 'outline', size: 'lg' })}
        >
          Discover more events
        </AppLink>
      </div>
    </article>
  )
}
function BookingRow({ booking }: { booking: ApiBooking }) {
  const { data: event } = useEvent(booking.eventId)
  return (
    <li>
      <AppLink
        href={`/bookings/${booking.id}`}
        className="group flex flex-col gap-5 rounded-3xl border bg-card p-5 sm:flex-row sm:items-center"
      >
        {event && (
          <EventArtwork
            artworkKey={event.artworkKey}
            className="aspect-[4/3] w-full shrink-0 rounded-xl sm:w-40"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            Confirmed · Simulated booking
          </p>
          <h2 className="font-display text-2xl font-bold group-hover:underline">
            {event?.title ?? 'Your event'}
          </h2>
          {event && (
            <p className="text-sm text-muted-foreground">
              {event.venue}, {event.city} ·{' '}
              {formatEventDate(event.startsAt).medium}
            </p>
          )}
          <p className="text-sm">
            {booking.seats.length}{' '}
            {booking.seats.length === 1 ? 'seat' : 'seats'} ·{' '}
            {formatMoney(booking.totalMinor, booking.currency)}
          </p>
          <p className="break-all text-xs text-muted-foreground">
            Reference {booking.id}
          </p>
        </div>
      </AppLink>
    </li>
  )
}
export function MyBookings({ account }: { account: DemoAccount }) {
  const [page, setPage] = useState(0)
  const { data, error, mutate } = useBookings(account, page, 10)
  if (error)
    return (
      <Problem
        error={error}
        onRetry={() => void mutate().catch(() => undefined)}
      />
    )
  return (
    <section className="mx-auto max-w-5xl px-4 py-12 md:px-8 md:py-20">
      <p className="mb-3 text-sm text-muted-foreground">
        {account.name} · Demo customer
      </p>
      <h1 className="font-display text-5xl font-bold tracking-tight md:text-6xl">
        My bookings
      </h1>
      {!data ? (
        <Loading label="Loading your bookings" />
      ) : data.items.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed p-8">
          <h2 className="font-display text-3xl font-semibold">
            Your next night out starts here.
          </h2>
          <p className="mt-3 text-muted-foreground">
            No bookings on this page yet.
          </p>
          <AppLink
            href="/"
            className={buttonStyles({ variant: 'ink', size: 'lg' }) + ' mt-6'}
          >
            Browse events
          </AppLink>
        </div>
      ) : (
        <ul className="mt-8 flex flex-col gap-5">
          {data.items.map((b) => (
            <BookingRow key={b.id} booking={b} />
          ))}
        </ul>
      )}
      {data && (
        <nav
          aria-label="Booking pages"
          className="mt-8 flex items-center justify-between gap-4"
        >
          <button
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
            className={buttonStyles({ variant: 'outline' })}
          >
            Previous
          </button>
          <span className="text-sm">
            Page {page + 1} · {data.total} bookings
          </span>
          <button
            disabled={(page + 1) * data.size >= data.total}
            onClick={() => setPage((p) => p + 1)}
            className={buttonStyles({ variant: 'outline' })}
          >
            Next
          </button>
        </nav>
      )}
    </section>
  )
}
