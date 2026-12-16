import { useEffect, useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import {
  API_BASE,
  ApiError,
  listOrganiserBookings,
  refundBooking,
} from '@/lib/seatline/api'
import { formatMoney } from '@/lib/seatline/format'
import type { ApiBooking, DemoAccount } from '@/lib/seatline/types'
import { buttonStyles } from './button-styles'
import { Problem, Loading } from './status-panel'

export function OrganiserBookings({
  account,
  onRefund,
  eventTitles,
}: {
  account: DemoAccount
  onRefund: () => void
  eventTitles: Record<string, string>
}) {
  const { mutate: invalidate } = useSWRConfig()
  const [page, setPage] = useState(0)
  const { data, error, mutate } = useSWR(
    [API_BASE, 'organiser-bookings', account.id, page],
    () => listOrganiserBookings(account, page),
    { shouldRetryOnError: false },
  )
  const [selected, setSelected] = useState<ApiBooking | null>(null)
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState<unknown>(null)
  const [notice, setNotice] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const running = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    if (selected) dialog.current?.showModal()
    else dialog.current?.close()
  }, [selected])
  async function confirm() {
    if (!selected || running.current) return
    running.current = true
    setPending(true)
    setProblem(null)
    try {
      const result = await refundBooking(account, selected.id)
      if (!alive.current) return
      setNotice(
        `Refund complete: ${formatMoney(result.amountMinor, result.currency)}. The booking was cancelled and its seats released.`,
      )
      setSelected(null)
      onRefund()
      await invalidate(
        (key) =>
          Array.isArray(key) &&
          key[0] === API_BASE &&
          ['booking', 'bookings', 'booking-by-hold', 'hold', 'seats'].includes(
            key[1],
          ),
        undefined,
        { revalidate: true },
      )
      await mutate()
    } catch (e) {
      if (alive.current) {
        setProblem(e)
        void mutate().catch(() => undefined)
        onRefund()
      }
    } finally {
      running.current = false
      if (alive.current) setPending(false)
    }
  }
  return (
    <section className="mt-12" aria-labelledby="organiser-bookings-title">
      <h2
        id="organiser-bookings-title"
        className="font-display text-3xl font-bold"
      >
        Bookings
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Cancel a booking in full and refund its original total.
      </p>
      {notice && (
        <p role="status" className="mt-4 rounded-xl border p-4">
          {notice}
        </p>
      )}
      {error ? (
        <Problem
          error={error}
          onRetry={() => void mutate().catch(() => undefined)}
        />
      ) : !data ? (
        <Loading label="Loading bookings" />
      ) : data.items.length === 0 ? (
        <p className="mt-6 text-muted-foreground">No bookings yet.</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-4">
          {data.items.map((booking) => (
            <li
              key={booking.id}
              className="flex flex-col gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <h3 className="font-display text-xl font-semibold">
                  {eventTitles[booking.eventId] ?? 'Event booking'}
                </h3>
                <p className="mt-2 break-all text-xs text-muted-foreground">
                  Reference {booking.id}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {booking.seats
                    .map((seat) => `${seat.section} ${seat.row}${seat.label}`)
                    .join(', ')}{' '}
                  · {formatMoney(booking.totalMinor, booking.currency)}
                </p>
                <p className="mt-1 text-sm font-medium">
                  {booking.status === 'REFUNDED'
                    ? 'Cancelled - refunded'
                    : 'Confirmed'}
                </p>
              </div>
              {booking.status !== 'REFUNDED' && (
                <button
                  className={buttonStyles({ variant: 'outline' })}
                  onClick={() => {
                    setProblem(null)
                    setSelected(booking)
                  }}
                >
                  Remove reservation
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && (
        <nav
          aria-label="Organiser booking pages"
          className="mt-6 flex items-center justify-between gap-3"
        >
          <button
            className={buttonStyles({ variant: 'outline' })}
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span className="text-sm">
            Page {page + 1} · {data.total} bookings
          </span>
          <button
            className={buttonStyles({ variant: 'outline' })}
            disabled={(page + 1) * data.size >= data.total}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </nav>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="refund-title"
        onCancel={(e) => {
          if (pending) e.preventDefault()
        }}
        onClose={() => {
          if (!pending) setSelected(null)
        }}
        className="m-auto w-[calc(100%_-_2rem)] max-w-lg rounded-3xl border bg-card p-6 text-foreground backdrop:bg-ink/60"
      >
        {selected && (
          <>
            <h2 id="refund-title" className="font-display text-3xl font-bold">
              Cancel and refund booking?
            </h2>
            <p className="mt-4 leading-relaxed">
              Refund {formatMoney(selected.totalMinor, selected.currency)} and
              release {selected.seats.length}{' '}
              {selected.seats.length === 1 ? 'seat' : 'seats'} in this booking.
              This cannot be undone.
            </p>
            <p className="mt-3 break-all text-xs text-muted-foreground">
              Booking reference: {selected.id}
            </p>
            {problem && (
              <p role="alert" className="mt-4 text-sm text-destructive">
                {problem instanceof ApiError && problem.isUncertain
                  ? 'The result is uncertain. Check the same refund again; it cannot be issued twice.'
                  : problem instanceof Error
                    ? problem.message
                    : 'Please retry this refund.'}
              </p>
            )}
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                autoFocus
                disabled={pending}
                className={buttonStyles({ variant: 'outline' })}
                onClick={() => setSelected(null)}
              >
                {problem ? 'Close' : 'Keep booking'}
              </button>
              <button
                disabled={pending}
                onClick={() => void confirm()}
                className={buttonStyles({ variant: 'ink' })}
              >
                {pending
                  ? 'Processing refund…'
                  : problem
                    ? 'Check refund'
                    : 'Confirm refund'}
              </button>
            </div>
          </>
        )}
      </dialog>
    </section>
  )
}
