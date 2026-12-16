import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { cancelHold } from '@/lib/seatline/api'
import {
  resumeCheckout,
  startCheckout,
  useCheckoutState,
} from '@/lib/seatline/booking-flow'
import {
  clearKnownHold,
  getCheckoutIntent,
  getKnownBooking,
} from '@/lib/seatline/client-store'
import {
  useBookingByHold,
  useEvent,
  useHold,
  useSeatMap,
} from '@/lib/seatline/hooks'
import { formatEventDate, formatMoney } from '@/lib/seatline/format'
import type { ApiHoldSeat, DemoAccount } from '@/lib/seatline/types'
import { AppLink } from './app-link'
import { buttonStyles } from './button-styles'
import { HoldCountdown, useHoldRemaining } from './hold-countdown'
import { Loading, Problem } from './status-panel'
import { EventArtwork } from './event-artwork'

export function SeatSummary({
  seats,
  currency,
}: {
  seats: ApiHoldSeat[]
  currency: string
}) {
  return (
    <ul className="divide-y">
      {seats.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3 py-3">
          <span>
            {s.section} · Row {s.row} · Seat {s.label}
          </span>
          <span className="tabular-nums">
            {formatMoney(s.priceMinor, currency)}
          </span>
        </li>
      ))}
    </ul>
  )
}
export function Checkout({
  account,
  id,
}: {
  account: DemoAccount
  id: string
}) {
  const navigate = useNavigate()
  const { data: hold, error, mutate } = useHold(account, id)
  const remaining = useHoldRemaining(hold?.expiresAt)
  const { data: event } = useEvent(hold?.eventId)
  const { mutate: refreshMap } = useSeatMap(hold?.eventId)
  const state = useCheckoutState(account.id, id)
  const pending = getCheckoutIntent(account.id, id)
  const unresolved =
    !!pending || ['submitting', 'checking', 'stalled'].includes(state.phase)
  const { data: existing, error: historyError } = useBookingByHold(
    account,
    id,
    hold?.status === 'CONFIRMED' &&
      !unresolved &&
      !getKnownBooking(account.id, id),
  )
  const [releaseError, setReleaseError] = useState<unknown>(null)
  const [releasing, setReleasing] = useState(false)
  const releaseRunning = useRef(false)
  const expiryChecked = useRef<string | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    resumeCheckout(account, id)
    return () => {
      alive.current = false
    }
  }, [account, id])
  useEffect(() => {
    if (state.booking)
      navigate(`/bookings/${state.booking.id}`, { replace: true })
  }, [state.booking, navigate])
  useEffect(() => {
    if (!unresolved && hold?.status === 'CONFIRMED') {
      const bookingId = getKnownBooking(account.id, id) ?? existing?.id
      if (bookingId) navigate(`/bookings/${bookingId}`, { replace: true })
    }
  }, [hold, existing, unresolved, account.id, id, navigate])
  useEffect(() => {
    if (['declined', 'expired', 'failed'].includes(state.phase))
      void mutate().catch(() => undefined)
  }, [state.phase, mutate])
  useEffect(() => {
    if (remaining > 0) expiryChecked.current = null
    if (
      !hold ||
      remaining > 0 ||
      hold.status !== 'ACTIVE' ||
      unresolved ||
      expiryChecked.current === hold.id
    )
      return
    expiryChecked.current = hold.id
    // The countdown cannot establish expiry or rule out a confirmation in another tab.
    void Promise.allSettled([mutate(), refreshMap()])
  }, [hold, remaining, unresolved, mutate, refreshMap])
  if (error && !unresolved)
    return (
      <Problem
        error={error}
        onRetry={() => void mutate().catch(() => undefined)}
      />
    )
  if (!hold)
    return unresolved ? (
      <section className="mx-auto flex max-w-3xl flex-col items-start gap-5 px-4 py-16">
        <h1 className="font-display text-4xl font-bold">
          Checking your booking
        </h1>
        <p role="status">
          The original checkout is still unresolved. Keep its saved request; a
          connection failure does not mean no booking was created.
        </p>
        <button
          disabled={state.phase === 'submitting' || state.phase === 'checking'}
          onClick={() => {
            resumeCheckout(account, id)
            void mutate().catch(() => undefined)
          }}
          className={buttonStyles({ variant: 'lime' })}
        >
          Check original checkout
        </button>
        {error && (
          <Problem
            error={error}
            onRetry={() => void mutate().catch(() => undefined)}
          />
        )}
      </section>
    ) : (
      <Loading label="Loading your hold" />
    )
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:px-8 md:py-16">
      <AppLink
        href={`/events/${hold.eventId}/seats`}
        className="text-sm underline underline-offset-4"
      >
        Back to seat map
      </AppLink>
      <h1 className="mt-6 font-display text-5xl font-bold tracking-tight md:text-6xl">
        Your seats, almost yours.
      </h1>
      <p className="mt-3 text-muted-foreground">
        Checkout simulator · No money is charged. No card details are needed.
      </p>
      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <section
          className="flex flex-col gap-5 rounded-3xl border bg-card p-6 md:p-8"
          aria-labelledby="hold-summary"
        >
          {event && (
            <>
              <EventArtwork
                artworkKey={event.artworkKey}
                className="aspect-[21/9] rounded-2xl"
              />
              <h2 id="hold-summary" className="font-display text-3xl font-bold">
                {event.title}
              </h2>
              <p className="text-sm text-muted-foreground">
                {formatEventDate(event.startsAt).long} · {event.venue},{' '}
                {event.city}
              </p>
            </>
          )}
          <SeatSummary seats={hold.seats} currency={hold.currency} />
          <p className="flex justify-between border-t pt-5">
            <span>Total</span>
            <strong className="font-display text-3xl">
              {formatMoney(hold.totalMinor, hold.currency)}
            </strong>
          </p>
          <p className="break-all text-xs text-muted-foreground">
            Hold reference: {hold.id}
          </p>
        </section>
        <section
          className="flex flex-col items-start gap-6 rounded-3xl border bg-card p-6 md:p-8"
          aria-label="Payment simulator"
        >
          {renderPaymentControls()}
        </section>
      </div>
    </div>
  )
  function renderPaymentControls() {
    if (unresolved)
      return (
        <>
          <h2 className="font-display text-3xl font-bold">
            Checking your booking
          </h2>
          <p role="status">
            {state.phase === 'stalled'
              ? 'The result is still uncertain. Check the original request again when connected.'
              : 'Resolving the original simulated checkout. Please keep this request while we check.'}
          </p>
          <p className="text-sm text-muted-foreground">
            A timeout or elapsed countdown does not mean checkout failed. No new
            purchase will be created.
          </p>
          {state.error && (
            <p className="break-words text-sm">
              Request ID: {state.error.requestId}
            </p>
          )}
          <button
            className={buttonStyles({ variant: 'lime', size: 'lg' })}
            disabled={
              state.phase === 'checking' || state.phase === 'submitting'
            }
            onClick={() => resumeCheckout(account, id)}
          >
            Check original checkout
          </button>
          <AppLink href="/bookings" className="text-sm underline">
            My bookings
          </AppLink>
        </>
      )
    if (hold!.status === 'CONFIRMED')
      return (
        <>
          <h2 className="font-display text-3xl font-bold">
            Finding your confirmed booking
          </h2>
          <p role="status">
            Retrieving the booking that already owns these seats.
          </p>
          {historyError && <Problem error={historyError} />}
          <AppLink
            href="/bookings"
            className={buttonStyles({ variant: 'ink' })}
          >
            My bookings
          </AppLink>
        </>
      )
    if (hold!.status === 'CANCELLED')
      return (
        <>
          <h2 className="font-display text-3xl font-bold">
            Your seats were released
          </h2>
          <p>No booking was created by cancelling this hold.</p>
          <AppLink
            href={`/events/${hold!.eventId}/seats`}
            className={buttonStyles({ variant: 'lime', size: 'lg' })}
          >
            Choose seats again
          </AppLink>
        </>
      )
    if (hold!.status === 'EXPIRED' || state.phase === 'expired')
      return (
        <>
          <h2 className="font-display text-3xl font-bold">
            This hold has expired
          </h2>
          <p role="status">
            The hold time is up. Refresh the map to see current availability.
          </p>
          <AppLink
            href={`/events/${hold!.eventId}/seats`}
            className={buttonStyles({ variant: 'lime', size: 'lg' })}
          >
            Choose seats again
          </AppLink>
        </>
      )
    if (remaining <= 0)
      return (
        <>
          <h2 className="font-display text-3xl font-bold">
            Checking current hold
          </h2>
          <p role="status">
            The countdown is over. We’re checking the server before offering
            another reservation.
          </p>
          <button
            onClick={() => void Promise.allSettled([mutate(), refreshMap()])}
            className={buttonStyles({ variant: 'outline' })}
          >
            Refresh hold status
          </button>
        </>
      )
    return (
      <>
        <h2 className="font-display text-3xl font-bold">
          Complete your simulated booking
        </h2>
        <HoldCountdown
          createdAt={hold!.createdAt}
          expiresAt={hold!.expiresAt}
          onExpired={() => void mutate().catch(() => undefined)}
        />
        {state.phase === 'declined' && (
          <div
            role="alert"
            className="rounded-xl border border-destructive/50 p-4"
          >
            <h3 className="font-semibold">Simulated payment declined</h3>
            <p className="mt-2 text-sm">
              Your hold is still active. A deliberate retry uses a new request
              key.
            </p>
          </div>
        )}
        {state.phase === 'failed' && state.error && (
          <p role="alert">
            {state.error.message} · Request ID: {state.error.requestId}
          </p>
        )}
        {releaseError && (
          <p role="alert">
            {releaseError instanceof Error
              ? releaseError.message
              : 'Release not confirmed. Retry release.'}
          </p>
        )}
        <div className="flex w-full flex-col gap-3">
          <button
            disabled={releasing}
            onClick={() => startCheckout(account, id, 'SUCCESS')}
            className={buttonStyles({ variant: 'lime', size: 'lg' })}
          >
            Simulate successful payment
          </button>
          <button
            disabled={releasing}
            onClick={() => startCheckout(account, id, 'DECLINE')}
            className={buttonStyles({ variant: 'outline', size: 'lg' })}
          >
            Simulate declined payment
          </button>
          <button
            disabled={releasing}
            onClick={async () => {
              if (releaseRunning.current) return
              releaseRunning.current = true
              setReleasing(true)
              setReleaseError(null)
              try {
                const cancelled = await cancelHold(account, id)
                if (!alive.current) return
                await mutate(cancelled, { revalidate: false })
                clearKnownHold(account.id, hold!.eventId, id)
              } catch (e) {
                if (alive.current) {
                  setReleaseError(e)
                  void mutate().catch(() => undefined)
                }
              } finally {
                releaseRunning.current = false
                if (alive.current) setReleasing(false)
              }
            }}
            className={buttonStyles({ variant: 'ghost' })}
          >
            {releasing ? 'Releasing…' : 'Cancel hold and release seats'}
          </button>
        </div>
      </>
    )
  }
}
