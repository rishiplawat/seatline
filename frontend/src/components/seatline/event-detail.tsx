'use client'

import { ArrowLeft, CalendarDays, Clock, MapPin } from 'lucide-react'
import { formatEventDate } from '@/lib/seatline/format'
import { useEvent } from '@/lib/seatline/hooks'
import { ApiError } from '@/lib/seatline/api'
import { artworkFor, categoryLabel } from '@/lib/seatline/presentation'
import type { ApiEvent } from '@/lib/seatline/types'
import { AppLink } from './app-link'
import { buttonStyles } from './button-styles'
import { EventArtwork } from './event-artwork'
import { MobileBookingBar } from './mobile-booking-bar'
import { PricePanel } from './price-panel'

export function EventDetail({ id }: { id: string }) {
  const { data: event, error } = useEvent(id)

  if (error) {
    const notFound = error instanceof ApiError && error.status === 404
    return (
      <div className="mx-auto flex max-w-3xl flex-col items-start gap-5 px-4 py-24 md:px-8">
        <h1 className="font-display text-5xl font-bold tracking-tight">
          {notFound ? "We can't find that event" : 'Something went wrong'}
        </h1>
        <p className="text-lg text-muted-foreground">
          {notFound
            ? 'It may have been removed, or the link is incorrect.'
            : 'Please try again in a moment.'}
        </p>
        <AppLink href="/" className={buttonStyles({ variant: 'ink' })}>
          Browse events
        </AppLink>
      </div>
    )
  }

  if (!event) return <EventDetailSkeleton />

  return (
    <article className="pb-28 lg:pb-0">
      <EventHero event={event} />
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-14 md:px-8 md:py-20 lg:grid-cols-12">
        <div className="flex flex-col gap-12 lg:col-span-7">
          <section
            aria-labelledby="about-title"
            className="flex flex-col gap-4"
          >
            <h2
              id="about-title"
              className="font-display text-3xl font-semibold tracking-tight"
            >
              About the event
            </h2>
            <p className="max-w-2xl text-xl leading-relaxed text-pretty">
              {event.description}
            </p>
          </section>
          <EventFacts event={event} />
          <section
            aria-labelledby="know-title"
            className="flex flex-col gap-3 rounded-2xl bg-muted p-6"
          >
            <h2 id="know-title" className="font-display text-xl font-semibold">
              How booking works here
            </h2>
            <p className="leading-relaxed text-muted-foreground">
              Choose your seats on the map, then reserve them to hold them for a
              few minutes while you check out. Checkout is simulated: no card
              details are taken and no real tickets are issued.
            </p>
          </section>
        </div>
        <aside className="lg:col-span-5">
          <div className="lg:sticky lg:top-32">
            <PricePanel event={event} />
          </div>
        </aside>
      </div>
      <MobileBookingBar event={event} />
    </article>
  )
}

function EventHero({ event }: { event: ApiEvent }) {
  const art = artworkFor(event.artworkKey)
  return (
    <section className="on-ink bg-ink text-ink-foreground">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 pt-6 pb-10 md:px-8 md:pt-8 md:pb-14">
        <AppLink
          href="/"
          className="inline-flex w-fit items-center gap-2 rounded-md text-sm text-ink-muted transition-colors hover:text-ink-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          All events
        </AppLink>
        <div className="flex flex-col gap-4">
          <p className="animate-rise text-sm font-medium tracking-wide text-lime uppercase">
            {categoryLabel(event.category)} · {event.city}
          </p>
          <h1 className="animate-rise font-display text-6xl leading-[0.9] font-bold tracking-tight text-balance [animation-delay:80ms] md:text-8xl">
            {event.title}
          </h1>
        </div>
        <figure className="-mx-4 flex animate-rise flex-col gap-3 [animation-delay:160ms] md:mx-0">
          <EventArtwork
            artworkKey={event.artworkKey}
            priority
            className="aspect-[4/3] md:aspect-[21/9] md:rounded-2xl"
          />
          <figcaption className="px-4 text-xs text-ink-muted md:px-0">
            {art.credit}
          </figcaption>
        </figure>
      </div>
    </section>
  )
}

function EventFacts({ event }: { event: ApiEvent }) {
  const date = formatEventDate(event.startsAt)
  const facts = [
    { icon: CalendarDays, label: 'Date', value: date.long },
    {
      icon: Clock,
      label: 'Starts',
      value: `${date.time} ${date.zone} (UK time)`,
    },
    { icon: MapPin, label: 'Venue', value: `${event.venue}, ${event.city}` },
  ]
  return (
    <section aria-labelledby="details-title" className="flex flex-col gap-4">
      <h2
        id="details-title"
        className="font-display text-3xl font-semibold tracking-tight"
      >
        Details
      </h2>
      <dl className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-3">
        {facts.map(({ icon: Icon, label, value }) => (
          <div key={label} className="flex flex-col gap-2 bg-card p-5">
            <dt className="flex items-center gap-2 text-sm text-muted-foreground">
              <Icon aria-hidden="true" className="size-4" />
              {label}
            </dt>
            <dd className="font-medium leading-snug">
              {label === 'Date' ? (
                <time dateTime={event.startsAt}>{value}</time>
              ) : (
                value
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function EventDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading event">
      <div className="bg-ink">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 pt-8 pb-14 md:px-8">
          <div className="h-4 w-24 animate-pulse rounded bg-ink-border/60" />
          <div className="h-20 w-3/4 animate-pulse rounded-xl bg-ink-border/60" />
          <div className="aspect-[4/3] animate-pulse rounded-2xl bg-ink-border/60 md:aspect-[21/9]" />
        </div>
      </div>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-14 md:px-8 lg:grid-cols-12">
        <div className="h-40 animate-pulse rounded-2xl bg-muted lg:col-span-7" />
        <div className="h-72 animate-pulse rounded-2xl bg-muted lg:col-span-5" />
      </div>
    </div>
  )
}
