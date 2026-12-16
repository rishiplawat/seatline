import { formatEventDate } from '@/lib/seatline/format'
import { categoryLabel } from '@/lib/seatline/presentation'
import type { ApiEvent } from '@/lib/seatline/types'
import { AppLink } from './app-link'
import { EventArtwork } from './event-artwork'
import { FromPrice } from './from-price'

export function EventCard({
  event,
  index = 0,
}: {
  event: ApiEvent
  index?: number
}) {
  const date = formatEventDate(event.startsAt)
  return (
    <li className="animate-rise" style={{ animationDelay: `${index * 70}ms` }}>
      <AppLink
        href={`/events/${event.id}`}
        className="group flex h-full flex-col gap-4 rounded-2xl outline-offset-4"
      >
        <div className="relative">
          <EventArtwork
            artworkKey={event.artworkKey}
            className="aspect-[4/3] rounded-2xl"
            imgClassName="transition-transform duration-700 ease-out group-hover:scale-[1.04]"
          />
          <div className="absolute top-3 left-3 flex flex-col items-center rounded-xl bg-background px-3 py-2 text-foreground">
            <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              {date.monthShort}
            </span>
            <span className="font-display text-2xl leading-none font-bold">
              {date.day}
            </span>
          </div>
          {event.category === 'DEMO' && (
            <span className="absolute top-3 right-3 rounded-full bg-ink px-2.5 py-1 text-xs text-ink-foreground">
              Studio session
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 px-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {categoryLabel(event.category)} · {event.city}
          </p>
          <h3 className="font-display text-2xl leading-tight font-semibold tracking-tight text-balance underline-offset-4 group-hover:underline">
            {event.title}
          </h3>
          <p className="text-sm text-muted-foreground">
            {event.venue} · {date.weekdayShort} {date.time} {date.zone}
          </p>
          <FromPrice
            eventId={event.id}
            className="mt-auto pt-2 text-sm font-semibold"
          />
        </div>
      </AppLink>
    </li>
  )
}

export function EventCardSkeleton() {
  return (
    <li className="flex flex-col gap-4" aria-hidden="true">
      <div className="aspect-[4/3] animate-pulse rounded-2xl bg-muted" />
      <div className="flex flex-col gap-2 px-1">
        <div className="h-3 w-24 animate-pulse rounded bg-muted" />
        <div className="h-7 w-3/4 animate-pulse rounded bg-muted" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
      </div>
    </li>
  )
}
