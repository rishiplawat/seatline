'use client'

import { ArrowLeft, Minus, Plus, RefreshCw } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { reserveSeats } from '@/lib/seatline/booking-flow'
import {
  clearKnownHold,
  getKnownHold,
  getPendingCheckout,
  getReserveIntent,
} from '@/lib/seatline/client-store'
import {
  formatEventDate,
  formatMoney,
  summarizeSeatMap,
} from '@/lib/seatline/format'
import { useEvent, useHold, useSeatMap } from '@/lib/seatline/hooks'
import { ApiError, cancelHold } from '@/lib/seatline/api'
import type { ApiSeat, DemoAccount } from '@/lib/seatline/types'
import { ActiveHoldBanner } from './active-hold-banner'
import { AppLink } from './app-link'
import { buttonStyles } from './button-styles'
import { useDemoAccount } from './demo-account-provider'
import { SeatLegend, describeSeat, MAX_SEATS } from './seat-glyph'
import { SeatMap } from './seat-map'
import {
  SelectionPanel,
  SelectionTray,
  type SelectionState,
} from './selection-panel'
import { Problem } from './status-panel'

const ZOOM_STEPS = [1, 1.25, 1.6, 2, 2.5]

type Conflict = { labels: string[]; requestId: string }

export function SeatSelection({ id }: { id: string }) {
  const { account, ready, scope, error: authError, retry } = useDemoAccount()
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // A selection survives guest -> customer, but never leaks from one customer to another.
  const previousAccount = useRef<string | null>(null)
  useEffect(() => {
    const current = account?.id ?? null
    if (
      previousAccount.current &&
      current &&
      previousAccount.current !== current
    )
      setSelectedIds([])
    if (current) previousAccount.current = current
  }, [account?.id])

  if (authError)
    return (
      <Problem
        error={new Error(authError)}
        onRetry={retry}
        title="We couldn’t verify your demo account"
      />
    )
  return (
    <SeatSelectionView
      key={scope}
      id={id}
      account={account}
      ready={ready}
      selectedIds={selectedIds}
      setSelectedIds={setSelectedIds}
    />
  )
}

type ViewProps = {
  id: string
  account: DemoAccount | null
  ready: boolean
  selectedIds: string[]
  setSelectedIds: (ids: string[]) => void
}

function SeatSelectionView({
  id,
  account,
  ready,
  selectedIds,
  setSelectedIds,
}: ViewProps) {
  const navigate = useNavigate()
  const isCustomer = account?.role === 'CUSTOMER'
  const { data: event, error: eventError } = useEvent(id)
  const {
    data: map,
    error: mapError,
    mutate: mutateMap,
    isValidating,
  } = useSeatMap(id)

  const [holdId, setHoldId] = useState<string | null>(() =>
    account?.role === 'CUSTOMER' ? getKnownHold(account.id, id) : null,
  )
  const { data: hold, mutate: mutateHold } = useHold(
    isCustomer ? account : null,
    holdId ?? undefined,
  )
  const activeHold = hold && hold.status === 'ACTIVE' ? hold : null
  const pendingReserve = isCustomer ? getReserveIntent(account.id) : null
  const pendingCheckout = isCustomer ? getPendingCheckout(account.id) : null

  const [zoom, setZoom] = useState(1)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [reserving, setReserving] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [releasing, setReleasing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [conflict, setConflict] = useState<Conflict | null>(null)

  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => {
    if (window.matchMedia('(max-width: 767px)').matches) setZoom(1.6)
  }, [])

  // Resume a reservation whose response was lost before a reload.
  useEffect(() => {
    if (!account || account.role !== 'CUSTOMER') return
    const intent = getReserveIntent(account.id)
    if (!intent) return
    setReserving(true)
    setRetrying(true)
    reserveSeats(account, intent.eventId, intent.seatIds, {})
      .then((resumed) => {
        if (alive.current) navigate(`/holds/${resumed.id}`)
      })
      .catch((error: unknown) => {
        if (!alive.current) return
        setReserving(false)
        setRetrying(false)
        setProblem(
          error instanceof ApiError && error.code === 'SEAT_UNAVAILABLE'
            ? 'Your earlier reservation did not go through because those seats were taken. Choose seats again.'
            : 'We could not confirm your earlier reservation. Try reserving again.',
        )
      })
  }, [account, navigate])

  const seatsById = useMemo(
    () => new Map((map?.seats ?? []).map((seat) => [seat.id, seat])),
    [map],
  )
  const mineIds = useMemo(
    () => new Set(activeHold?.seats.map((seat) => seat.id) ?? []),
    [activeHold],
  )
  const selectedSeats = useMemo(
    () =>
      selectedIds
        .map((seatId) => seatsById.get(seatId))
        .filter((seat): seat is ApiSeat => Boolean(seat)),
    [selectedIds, seatsById],
  )

  // Drop selected seats that someone else has since taken.
  useEffect(() => {
    if (!map || reserving) return
    const stillFree = selectedIds.filter(
      (seatId) => seatsById.get(seatId)?.availability === 'AVAILABLE',
    )
    if (stillFree.length !== selectedIds.length) {
      const removed = selectedIds.length - stillFree.length
      setSelectedIds(stillFree)
      setNotice(
        `${removed} ${removed === 1 ? 'seat' : 'seats'} you selected ${removed === 1 ? 'was' : 'were'} taken by someone else and removed from your selection.`,
      )
    }
  }, [map, reserving, selectedIds, seatsById, setSelectedIds])

  const toggleSeat = useCallback(
    (seat: ApiSeat) => {
      if (reserving || (account && getReserveIntent(account.id)))
        return setProblem(
          'Recover your original reservation before changing seats.',
        )
      setProblem(null)
      setConflict(null)
      if (mineIds.has(seat.id))
        return setNotice(`${describeSeat(seat)} is in your current hold.`)
      if (selectedIds.includes(seat.id)) {
        setNotice(null)
        return setSelectedIds(
          selectedIds.filter((seatId) => seatId !== seat.id),
        )
      }
      if (seat.availability !== 'AVAILABLE') {
        return setNotice(
          `${describeSeat(seat)} is ${seat.availability === 'HELD' ? 'held (ownership is private)' : 'booked'} and can't be selected.`,
        )
      }
      if (selectedIds.length >= MAX_SEATS)
        return setNotice(
          `You can select up to ${MAX_SEATS} seats per reservation.`,
        )
      setNotice(null)
      setSelectedIds([...selectedIds, seat.id])
    },
    [account, reserving, mineIds, selectedIds, setSelectedIds],
  )

  async function reserve() {
    if (
      !account ||
      account.role !== 'CUSTOMER' ||
      reserving ||
      (!pendingReserve && (selectedIds.length === 0 || activeHold))
    )
      return
    setReserving(true)
    setProblem(null)
    setConflict(null)
    setNotice(null)
    try {
      const created = await reserveSeats(account, id, selectedIds, {
        onRetry: () => setRetrying(true),
      })
      if (alive.current) navigate(`/holds/${created.id}`)
    } catch (error) {
      if (!alive.current) return
      setReserving(false)
      setRetrying(false)
      if (error instanceof ApiError && error.code === 'SEAT_UNAVAILABLE') {
        const fresh = await mutateMap().catch(() => undefined)
        const freshById = new Map(
          (fresh?.seats ?? []).map((seat) => [seat.id, seat]),
        )
        const taken = fresh
          ? selectedIds.filter(
              (seatId) => freshById.get(seatId)?.availability !== 'AVAILABLE',
            )
          : []
        const labels = taken.map((seatId) =>
          describeSeat(freshById.get(seatId) ?? seatsById.get(seatId)!),
        )
        setSelectedIds(selectedIds.filter((seatId) => !taken.includes(seatId)))
        setConflict({ labels, requestId: error.requestId })
      } else if (error instanceof ApiError && error.isUncertain) {
        setProblem(
          'We could not confirm the reservation. Check the connection and try again; we will not create duplicates.',
        )
      } else {
        setProblem(
          error instanceof Error
            ? error.message
            : 'Something went wrong. Try again.',
        )
      }
    }
  }

  async function release() {
    if (!account || !activeHold) return
    setReleasing(true)
    try {
      await cancelHold(account, activeHold.id)
      clearKnownHold(account.id, id, activeHold.id)
      setHoldId(null)
      await Promise.all([
        mutateHold(undefined, { revalidate: false }),
        mutateMap(),
      ])
      setNotice('Your seats were released.')
    } catch (error) {
      setProblem(
        error instanceof Error ? error.message : 'Could not release the seats.',
      )
    } finally {
      setReleasing(false)
    }
  }

  const reconcileHold = useCallback(() => {
    void mutateHold().catch(() => undefined)
    void mutateMap().catch(() => undefined)
  }, [mutateHold, mutateMap])

  if (eventError)
    return (
      <Problem error={eventError} onRetry={() => window.location.reload()} />
    )

  const summary = map ? summarizeSeatMap(map) : null
  const date = event ? formatEventDate(event.startsAt) : null
  const currency = event?.currency ?? 'GBP'

  const selection: SelectionState = {
    seats: selectedSeats,
    currency,
    account,
    ready,
    pending: reserving || !ready || Boolean(mapError),
    retrying,
    holdBlocking: Boolean(activeHold),
    notice,
    problem,
    conflict,
    onRemove: (seatId) => {
      if (reserving || (account && getReserveIntent(account.id))) return
      setNotice(null)
      setSelectedIds(selectedIds.filter((other) => other !== seatId))
    },
    onClear: () => {
      if (reserving || (account && getReserveIntent(account.id))) return
      setNotice(null)
      setSelectedIds([])
    },
    onReserve: reserve,
  }

  const zoomIndex = ZOOM_STEPS.indexOf(zoom)
  const stepZoom = (delta: number) =>
    setZoom(
      ZOOM_STEPS[
        Math.min(
          ZOOM_STEPS.length - 1,
          Math.max(0, (zoomIndex === -1 ? 0 : zoomIndex) + delta),
        )
      ],
    )

  return (
    <div>
      <div className="on-ink bg-ink text-ink-foreground">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 md:px-8">
          <AppLink
            href={`/events/${id}`}
            className="inline-flex items-center gap-2 self-start rounded-md text-sm text-ink-muted transition-colors hover:text-ink-foreground"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Event details
          </AppLink>
          {event && date ? (
            <>
              <h1 className="font-display text-4xl leading-none font-bold tracking-tight text-balance md:text-6xl">
                {event.title}
              </h1>
              <p className="text-ink-muted">
                {date.medium} · {date.time} {date.zone} · {event.venue},{' '}
                {event.city}
              </p>
            </>
          ) : (
            <div aria-busy="true" className="flex flex-col gap-3">
              <div className="h-10 w-2/3 animate-pulse rounded-lg bg-ink-border" />
              <div className="h-5 w-1/2 animate-pulse rounded bg-ink-border" />
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 pb-40 md:px-8 lg:pb-12">
        {pendingCheckout && (
          <section
            className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border p-5"
            aria-label="Unresolved checkout"
          >
            <p className="flex-1" role="status">
              Your earlier checkout still needs a confirmed result. Resolve that
              request before reserving again.
            </p>
            <AppLink
              href={`/holds/${pendingCheckout.holdId}`}
              className={buttonStyles({ variant: 'ink' })}
            >
              Check original checkout
            </AppLink>
          </section>
        )}
        {pendingReserve && !reserving && (
          <section
            className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border p-5"
            aria-label="Unresolved reservation"
          >
            <p className="flex-1" role="status">
              Recover the original reservation before selecting or reserving
              different seats.
            </p>
            <button
              onClick={reserve}
              className={buttonStyles({ variant: 'ink' })}
            >
              Check original reservation
            </button>
          </section>
        )}
        {activeHold && (
          <ActiveHoldBanner
            hold={activeHold}
            releasing={releasing}
            onRelease={release}
            onExpired={reconcileHold}
          />
        )}

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section
            aria-labelledby="map-heading"
            className="flex min-w-0 flex-col gap-4"
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2
                  id="map-heading"
                  className="font-display text-3xl font-bold tracking-tight"
                >
                  Choose your seats
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {summary
                    ? `${summary.availableSeats} of ${summary.totalSeats} seats available. `
                    : 'Loading availability. '}
                  Use the arrow keys to move between seats, Space or Enter to
                  select.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div
                  className="flex items-center rounded-full border"
                  role="group"
                  aria-label="Zoom seat map"
                >
                  <button
                    type="button"
                    onClick={() => stepZoom(-1)}
                    disabled={zoom === ZOOM_STEPS[0]}
                    aria-label="Zoom out"
                    className="flex size-10 items-center justify-center rounded-full hover:bg-muted disabled:opacity-40"
                  >
                    <Minus aria-hidden="true" className="size-4" />
                  </button>
                  <span
                    className="w-12 text-center text-sm tabular-nums"
                    aria-live="polite"
                  >
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => stepZoom(1)}
                    disabled={zoom === ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                    aria-label="Zoom in"
                    className="flex size-10 items-center justify-center rounded-full hover:bg-muted disabled:opacity-40"
                  >
                    <Plus aria-hidden="true" className="size-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void mutateMap().catch(() => undefined)}
                  className={buttonStyles({ variant: 'outline', size: 'sm' })}
                >
                  <RefreshCw
                    aria-hidden="true"
                    className={isValidating ? 'size-4 animate-spin' : 'size-4'}
                  />
                  Refresh
                </button>
              </div>
            </div>

            {mapError ? (
              <Problem
                error={mapError}
                onRetry={() => void mutateMap().catch(() => undefined)}
              />
            ) : map ? (
              <SeatMap
                seats={map.seats}
                selectedIds={selectedIds}
                mineIds={mineIds}
                onToggle={toggleSeat}
                zoom={zoom}
                focusedId={focusedId}
                onFocusSeat={setFocusedId}
                label={`Seat map for ${event?.title ?? 'this event'}`}
              />
            ) : (
              <div
                aria-busy="true"
                aria-label="Loading seat map"
                className="aspect-[4/3] animate-pulse rounded-2xl bg-muted"
              />
            )}

            <SeatLegend showMine={Boolean(activeHold)} />

            {summary && (
              <ul className="flex flex-wrap gap-2" aria-label="Price tiers">
                {summary.sections.map((section) => (
                  <li
                    key={`${section.section}-${section.priceMinor}`}
                    className="rounded-full border px-4 py-2 text-sm"
                  >
                    <span className="font-medium">{section.section}</span>{' '}
                    <span className="tabular-nums">
                      {formatMoney(section.priceMinor, section.currency)}
                    </span>
                    <span className="text-muted-foreground">
                      {' '}
                      · {section.available} left
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {map && (
              <p className="text-xs text-muted-foreground">
                Availability updated{' '}
                {new Date(map.asOf).toLocaleTimeString('en-GB', {
                  timeZone: 'Europe/London',
                })}
                . It can change at any moment; seats are only yours once
                reserved.
              </p>
            )}
          </section>

          <aside className="hidden lg:block" aria-label="Your selection">
            <div className="sticky top-28">
              <SelectionPanel state={selection} />
            </div>
          </aside>
        </div>
      </div>

      <SelectionTray state={selection} />
    </div>
  )
}
