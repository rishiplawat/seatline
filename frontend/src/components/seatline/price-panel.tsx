'use client'

import { ArrowRight } from 'lucide-react'
import {
  formatEventDate,
  formatMoney,
  summarizeSeatMap,
} from '@/lib/seatline/format'
import { useSeatMap } from '@/lib/seatline/hooks'
import type { ApiEvent } from '@/lib/seatline/types'
import { cn } from '@/lib/utils'
import { AppLink } from './app-link'
import { buttonStyles } from './button-styles'

export function PricePanel({ event }: { event: ApiEvent }) {
  const { data: map, error, mutate } = useSeatMap(event.id)
  const summary = map ? summarizeSeatMap(map) : null
  const soldOut = summary?.availableSeats === 0
  const asOf = map ? formatEventDate(map.asOf) : null

  return (
    <section
      aria-labelledby="prices-title"
      className="flex flex-col gap-6 rounded-3xl border border-border bg-card p-6 md:p-8"
    >
      <div className="flex items-baseline justify-between gap-4">
        <h2
          id="prices-title"
          className="font-display text-3xl font-semibold tracking-tight"
        >
          Prices
        </h2>
        <p className="text-sm text-muted-foreground">per seat</p>
      </div>

      {error ? (
        <div role="alert">
          <p>Live prices and availability are unavailable.</p>
          <button
            className="mt-3 underline"
            onClick={() => void mutate().catch(() => undefined)}
          >
            Retry availability
          </button>
        </div>
      ) : summary ? (
        <ul className="flex flex-col">
          {summary.sections.map((s) => {
            const ratio = s.total ? s.available / s.total : 0
            return (
              <li
                key={`${s.section}-${s.priceMinor}`}
                className="flex flex-col gap-3 border-t border-border py-4 first:border-t-0 first:pt-0"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-lg font-medium">{s.section}</span>
                  <span className="font-display text-2xl font-semibold">
                    {formatMoney(s.priceMinor, s.currency)}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full bg-ink"
                      style={{ width: `${Math.round(ratio * 100)}%` }}
                    />
                  </div>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {s.available === 0
                      ? 'None left'
                      : `${s.available} of ${s.total} available`}
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <div
          className="flex flex-col gap-4"
          aria-busy="true"
          aria-label="Loading prices"
        >
          <div className="h-14 animate-pulse rounded-xl bg-muted" />
          <div className="h-14 animate-pulse rounded-xl bg-muted" />
        </div>
      )}

      {soldOut ? (
        <p
          role="status"
          className="rounded-xl bg-muted p-4 text-sm leading-relaxed"
        >
          No seats are available right now. Held seats can return if they are
          released.
        </p>
      ) : null}

      <AppLink
        href={`/events/${event.id}/seats`}
        aria-disabled={!summary || soldOut || error ? true : undefined}
        tabIndex={!summary || soldOut || error ? -1 : undefined}
        className={cn(buttonStyles({ variant: 'lime', size: 'lg' }), 'w-full')}
      >
        Choose seats
        <ArrowRight aria-hidden="true" className="size-4" />
      </AppLink>

      {asOf && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Availability as of {asOf.medium}, {asOf.time} {asOf.zone}. Seats are
          only reserved once you confirm a hold.
        </p>
      )}
    </section>
  )
}
