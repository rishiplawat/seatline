'use client'

import { ArrowRight, CalendarDays, MapPin } from 'lucide-react'
import { formatEventDate } from '@/lib/seatline/format'
import { useEvent } from '@/lib/seatline/hooks'
import {
  categoryLabel,
  FEATURED_EVENT_ID,
  eventDescription,
} from '@/lib/seatline/presentation'
import { AppLink } from './app-link'
import { buttonStyles } from './button-styles'
import { EventArtwork } from './event-artwork'
import { FromPrice } from './from-price'

export function FeaturedEvent() {
  const { data: event, error, mutate } = useEvent(FEATURED_EVENT_ID)
  if (error)
    return (
      <section className="on-ink bg-ink px-4 py-20 text-ink-foreground md:px-8">
        <div className="mx-auto max-w-7xl">
          <h1 className="font-display text-6xl font-bold">
            Your next night out awaits.
          </h1>
          <p role="alert" className="mt-6 text-ink-muted">
            The backend is unavailable. We’ll show real events when it
            reconnects.
          </p>
          <button
            className={buttonStyles({ variant: 'lime' }) + ' mt-6'}
            onClick={() => void mutate().catch(() => undefined)}
          >
            Try again
          </button>
        </div>
      </section>
    )

  return (
    <section
      aria-labelledby="featured-title"
      className="on-ink bg-ink text-ink-foreground"
    >
      <div className="mx-auto grid max-w-7xl gap-8 px-0 pb-14 md:px-8 md:pt-10 md:pb-20 lg:grid-cols-12 lg:items-end lg:gap-12">
        <div className="order-1 lg:order-2 lg:col-span-7">
          {event ? (
            <EventArtwork
              artworkKey={event.artworkKey}
              priority
              className="aspect-[4/3] animate-rise md:aspect-[16/10] md:rounded-2xl"
            />
          ) : (
            <div className="aspect-[4/3] animate-pulse bg-ink-border/50 md:aspect-[16/10] md:rounded-2xl" />
          )}
        </div>

        <div className="order-2 flex flex-col gap-6 px-4 md:px-0 lg:order-1 lg:col-span-5 lg:pb-2">
          {event ? (
            <>
              <p className="flex animate-rise items-center gap-3 text-sm text-ink-muted">
                <span className="rounded-full bg-lime px-2.5 py-0.5 text-xs font-semibold text-lime-foreground">
                  Featured
                </span>
                {categoryLabel(event.category)}
              </p>
              <h1
                id="featured-title"
                className="animate-rise font-display text-6xl leading-[0.9] font-bold tracking-tight text-balance [animation-delay:80ms] sm:text-7xl xl:text-8xl"
              >
                {event.title}
              </h1>
              <p className="max-w-md animate-rise text-lg leading-relaxed text-ink-muted text-pretty [animation-delay:140ms]">
                {eventDescription(event.description)}
              </p>
              <FeaturedMeta
                startsAt={event.startsAt}
                venue={event.venue}
                city={event.city}
              />
              <div className="flex animate-rise flex-wrap items-center gap-3 pt-2 [animation-delay:260ms]">
                <AppLink
                  href={`/events/${event.id}/seats`}
                  className={buttonStyles({ variant: 'lime', size: 'lg' })}
                >
                  Book seats
                  <ArrowRight aria-hidden="true" className="size-4" />
                </AppLink>
                <AppLink
                  href={`/events/${event.id}`}
                  className={buttonStyles({
                    variant: 'outlineOnInk',
                    size: 'lg',
                  })}
                >
                  Event details
                </AppLink>
                <FromPrice
                  eventId={event.id}
                  className="ml-1 text-base font-medium"
                />
              </div>
            </>
          ) : (
            <FeaturedSkeleton />
          )}
        </div>
      </div>
    </section>
  )
}

function FeaturedMeta({
  startsAt,
  venue,
  city,
}: {
  startsAt: string
  venue: string
  city: string
}) {
  const date = formatEventDate(startsAt)
  return (
    <dl className="flex animate-rise flex-col gap-2 text-sm [animation-delay:200ms] sm:flex-row sm:gap-6">
      <div className="flex items-center gap-2">
        <CalendarDays aria-hidden="true" className="size-4 text-lime" />
        <dt className="sr-only">Date and time</dt>
        <dd>
          <time dateTime={startsAt}>
            {date.medium} · {date.time} {date.zone}
          </time>
        </dd>
      </div>
      <div className="flex items-center gap-2">
        <MapPin aria-hidden="true" className="size-4 text-lime" />
        <dt className="sr-only">Venue</dt>
        <dd>
          {venue}, {city}
        </dd>
      </div>
    </dl>
  )
}

function FeaturedSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      aria-label="Loading featured event"
    >
      <div className="h-6 w-32 animate-pulse rounded-full bg-ink-border/60" />
      <div className="h-32 w-full animate-pulse rounded-xl bg-ink-border/60" />
      <div className="h-14 w-4/5 animate-pulse rounded-lg bg-ink-border/60" />
      <div className="h-12 w-64 animate-pulse rounded-full bg-ink-border/60" />
    </div>
  )
}
