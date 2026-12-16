'use client'

import { ChevronUp, Loader2, X } from 'lucide-react'
import { useState } from 'react'
import { formatMoney } from '@/lib/seatline/format'
import type { ApiSeat, DemoAccount } from '@/lib/seatline/types'
import { cn } from '@/lib/utils'
import { buttonStyles } from './button-styles'
import { useDemoAccount } from './demo-account-provider'
import { describeSeat, MAX_SEATS } from './seat-glyph'

export type SelectionState = {
  seats: ApiSeat[]
  currency: string
  account: DemoAccount | null
  ready: boolean
  pending: boolean
  retrying: boolean
  holdBlocking: boolean
  notice: string | null
  problem: string | null
  conflict: { labels: string[]; requestId: string } | null
  onRemove: (id: string) => void
  onClear: () => void
  onReserve: () => void
}

function total(seats: ApiSeat[]) {
  return seats.reduce((sum, seat) => sum + seat.priceMinor, 0)
}

function SelectionList({
  state,
  onInk,
}: {
  state: SelectionState
  onInk?: boolean
}) {
  if (state.seats.length === 0) {
    return (
      <p
        className={cn(
          'text-sm leading-relaxed',
          onInk ? 'text-ink-muted' : 'text-muted-foreground',
        )}
      >
        Choose up to {MAX_SEATS} seats on the map. Seats stay available to
        others until you reserve them.
      </p>
    )
  }
  return (
    <ul className="flex flex-col gap-2">
      {state.seats.map((seat) => (
        <li
          key={seat.id}
          className={cn(
            'flex items-center gap-3 rounded-xl border px-3 py-2 text-sm',
            onInk ? 'border-ink-border' : 'border-border bg-background',
          )}
        >
          <span className="min-w-0 flex-1">
            <span className="block font-medium">
              {seat.section} · Row {seat.row} · Seat {seat.label}
            </span>
          </span>
          <span className="tabular-nums">
            {formatMoney(seat.priceMinor, seat.currency)}
          </span>
          <button
            type="button"
            onClick={() => state.onRemove(seat.id)}
            aria-label={`Remove ${describeSeat(seat)}`}
            className={cn(
              'flex size-8 shrink-0 items-center justify-center rounded-full transition-colors',
              onInk ? 'hover:bg-ink-foreground/10' : 'hover:bg-muted',
            )}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Live and error messages. Kept in one container so assistive tech hears changes. */
function SelectionMessages({
  state,
  onInk,
}: {
  state: SelectionState
  onInk?: boolean
}) {
  const calm = onInk ? 'text-ink-muted' : 'text-muted-foreground'
  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      {state.retrying && (
        <p
          role="status"
          className={cn(
            'rounded-xl border border-dashed p-3 text-sm leading-relaxed',
            onInk && 'border-ink-border',
          )}
        >
          We haven&apos;t had a reply yet, so we&apos;re checking whether your
          reservation went through. Please don&apos;t reserve again.
        </p>
      )}
      {state.conflict && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/60 p-3 text-sm leading-relaxed"
        >
          <p className="font-medium">Those seats were just taken</p>
          <p className={calm}>
            {state.conflict.labels.join('; ')}{' '}
            {state.conflict.labels.length === 1 ? 'is' : 'are'} no longer
            available, and none of your seats were reserved. The map is up to
            date. Choose replacements and try again.
          </p>
          <p className={cn('mt-1 text-xs', calm)}>
            Reference {state.conflict.requestId}
          </p>
        </div>
      )}
      {state.problem && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/60 p-3 text-sm leading-relaxed"
        >
          {state.problem}
        </p>
      )}
      {state.notice && <p className={cn('text-sm', calm)}>{state.notice}</p>}
    </div>
  )
}

function GuestChoice({ onInk }: { onInk?: boolean }) {
  const { selectAccount } = useDemoAccount()
  return (
    <div className="flex flex-col gap-3">
      <p
        className={cn(
          'text-sm leading-relaxed',
          onInk ? 'text-ink-muted' : 'text-muted-foreground',
        )}
      >
        Choose a demo account to reserve these seats. Your selection will be
        kept.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonStyles({
            variant: onInk ? 'lime' : 'ink',
            size: 'sm',
          })}
          onClick={() => selectAccount('alice')}
        >
          Continue as Alice
        </button>
        <button
          type="button"
          className={buttonStyles({
            variant: onInk ? 'outlineOnInk' : 'outline',
            size: 'sm',
          })}
          onClick={() => selectAccount('bob')}
        >
          Continue as Bob
        </button>
      </div>
    </div>
  )
}

function ReserveNote({
  state,
  onInk,
}: {
  state: SelectionState
  onInk?: boolean
}) {
  const calm = onInk ? 'text-ink-muted' : 'text-muted-foreground'
  if (!state.ready) return null
  if (!state.account) return <GuestChoice onInk={onInk} />
  if (state.account.role !== 'CUSTOMER') {
    return (
      <p className={cn('text-sm leading-relaxed', calm)}>
        The Organiser account can&apos;t reserve seats. Switch to Alice or Bob
        to book.
      </p>
    )
  }
  if (state.holdBlocking) {
    return (
      <p className={cn('text-sm leading-relaxed', calm)}>
        You already hold seats for this event. Resume checkout or release them
        to choose different seats.
      </p>
    )
  }
  return (
    <p className={cn('text-sm leading-relaxed', calm)}>
      Reserving holds your seats briefly while you check out. Payment is
      simulated and nothing is charged.
    </p>
  )
}

function ReserveButton({
  state,
  onInk,
  onGuest,
}: {
  state: SelectionState
  onInk?: boolean
  onGuest?: () => void
}) {
  const isCustomer = state.account?.role === 'CUSTOMER'
  const count = state.seats.length
  const disabled =
    !state.ready ||
    state.pending ||
    (isCustomer && (count === 0 || state.holdBlocking))
  const variant = onInk ? 'lime' : 'ink'

  if (state.ready && !state.account) {
    return (
      <button
        type="button"
        onClick={onGuest}
        disabled={count === 0 || !onGuest}
        className={buttonStyles({ variant, size: 'lg' })}
      >
        {onGuest
          ? `Reserve ${count || ''} ${count === 1 ? 'seat' : 'seats'}`
          : 'Choose a demo account below'}
      </button>
    )
  }
  if (state.ready && !isCustomer) {
    return (
      <button
        type="button"
        disabled
        className={buttonStyles({ variant, size: 'lg' })}
      >
        Customers only
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={state.onReserve}
      disabled={disabled}
      aria-disabled={disabled}
      className={buttonStyles({ variant, size: 'lg' })}
    >
      {state.pending ? (
        <>
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          {state.retrying ? 'Confirming…' : 'Reserving…'}
        </>
      ) : count === 0 ? (
        'Select seats to reserve'
      ) : (
        `Reserve ${count} ${count === 1 ? 'seat' : 'seats'}`
      )}
    </button>
  )
}

export function SelectionPanel({ state }: { state: SelectionState }) {
  const count = state.seats.length
  return (
    <section
      aria-labelledby="selection-heading"
      className="flex flex-col gap-4 rounded-2xl border bg-card p-5"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="selection-heading"
          className="font-display text-2xl font-bold tracking-tight"
        >
          Your seats
        </h2>
        <span className="text-sm text-muted-foreground tabular-nums">
          {count} of {MAX_SEATS}
        </span>
      </div>
      <SelectionList state={state} />
      {count > 0 && (
        <button
          type="button"
          onClick={state.onClear}
          className="self-start text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          Clear selection
        </button>
      )}
      <div className="flex items-baseline justify-between border-t pt-4">
        <span className="text-sm text-muted-foreground">Total</span>
        <span className="font-display text-3xl font-bold tabular-nums">
          {formatMoney(total(state.seats), state.currency)}
        </span>
      </div>
      <ReserveButton state={state} />
      <ReserveNote state={state} />
      <SelectionMessages state={state} />
    </section>
  )
}

export function SelectionTray({ state }: { state: SelectionState }) {
  const [expanded, setExpanded] = useState(false)
  const count = state.seats.length
  const needsDetails = !state.account || state.account.role !== 'CUSTOMER'

  return (
    <div className="on-ink fixed inset-x-0 bottom-0 z-30 border-t border-ink-border bg-ink text-ink-foreground lg:hidden">
      {(expanded || state.conflict || state.problem || state.retrying) && (
        <div
          id="selection-tray-details"
          className="flex max-h-[55vh] flex-col gap-4 overflow-y-auto px-4 pt-4"
        >
          <SelectionList state={state} onInk />
          <SelectionMessages state={state} onInk />
          <ReserveNote state={state} onInk />
        </div>
      )}
      <div className="flex items-center gap-3 px-4 py-3">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="selection-tray-details"
          onClick={() => setExpanded((value) => !value)}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left"
        >
          <span className="min-w-0">
            <span className="block text-sm text-ink-muted">
              {count} {count === 1 ? 'seat' : 'seats'} selected
            </span>
            <span className="block font-display text-xl font-bold tabular-nums">
              {formatMoney(total(state.seats), state.currency)}
            </span>
          </span>
          <ChevronUp
            aria-hidden="true"
            className={cn(
              'size-4 shrink-0 transition-transform',
              expanded && 'rotate-180',
            )}
          />
        </button>
        <ReserveButton state={state} onInk onGuest={() => setExpanded(true)} />
      </div>
      {needsDetails && !expanded && (
        <span className="sr-only">Open the seat summary to continue.</span>
      )}
    </div>
  )
}
