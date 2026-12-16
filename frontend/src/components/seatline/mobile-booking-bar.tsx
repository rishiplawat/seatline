'use client'

import { ArrowRight } from 'lucide-react'
import { formatEventDate } from '@/lib/seatline/format'
import type { ApiEvent } from '@/lib/seatline/types'
import { AppLink } from './app-link'
import { buttonStyles } from './button-styles'
import { FromPrice } from './from-price'

export function MobileBookingBar({ event }: { event: ApiEvent }) {
  const date = formatEventDate(event.startsAt)
  return (
    <div className="on-ink fixed inset-x-0 bottom-0 z-30 border-t border-ink-border bg-ink text-ink-foreground lg:hidden">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex min-w-0 flex-col">
          <FromPrice
            eventId={event.id}
            className="font-display text-lg font-semibold"
          />
          <span className="truncate text-xs text-ink-muted">
            {date.weekdayShort} {date.day} {date.monthShort} · {event.venue}
          </span>
        </div>
        <AppLink
          href={`/events/${event.id}/seats`}
          className={buttonStyles({ variant: 'lime', size: 'md' })}
        >
          Choose seats
          <ArrowRight aria-hidden="true" className="size-4" />
        </AppLink>
      </div>
    </div>
  )
}
