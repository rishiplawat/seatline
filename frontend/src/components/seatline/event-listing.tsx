import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useEvents } from '@/lib/seatline/hooks'
import { buttonStyles } from './button-styles'
import { EventCard, EventCardSkeleton } from './event-card'
import { EventFilters, type FilterState } from './event-filters'
import { Problem } from './status-panel'

export function EventListing() {
  const [params] = useSearchParams(),
    navigate = useNavigate()
  const filters: FilterState = {
    q: params.get('q') ?? '',
    category: params.get('category') ?? '',
    city: params.get('city') ?? '',
  }
  const [query, setQuery] = useState(filters.q)
  useEffect(() => {
    const timer = setTimeout(() => setQuery(filters.q), 250)
    return () => clearTimeout(timer)
  }, [filters.q])
  const rawPage = Number(params.get('page') ?? 0),
    page =
      Number.isInteger(rawPage) && rawPage >= 0 && rawPage <= 10000
        ? rawPage
        : 0
  const { data, error, isLoading, isValidating, mutate } = useEvents({
    q: query,
    category: filters.category,
    city: filters.city,
    page,
    size: 12,
  })
  function update(next: FilterState, newPage = 0) {
    const p = new URLSearchParams()
    Object.entries(next).forEach(([k, v]) => {
      if (v) p.set(k, v)
    })
    if (newPage) p.set('page', String(newPage))
    navigate(
      { pathname: '/', search: p.toString(), hash: '#whats-on' },
      { replace: next.q !== filters.q },
    )
  }
  return (
    <section
      id="whats-on"
      aria-labelledby="whats-on-title"
      className="scroll-mt-32"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-16 md:px-8 md:py-24">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <h2
            id="whats-on-title"
            className="font-display text-5xl font-bold tracking-tight md:text-6xl"
          >
            What's on
          </h2>
          <p role="status" className="text-sm text-muted-foreground">
            {data
              ? `${data.total} ${data.total === 1 ? 'event' : 'events'}`
              : 'Loading events'}
            {isValidating && data ? ' · updating' : ''}
          </p>
        </div>
        <EventFilters
          value={filters}
          onChange={(value) => update(value)}
          onReset={() => {
            setQuery('')
            update({ q: '', category: '', city: '' })
          }}
        />
        {error ? (
          <Problem
            error={error}
            onRetry={() => void mutate().catch(() => undefined)}
            title="We couldn’t load events"
          />
        ) : isLoading && !data ? (
          <ul
            className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3"
            aria-label="Loading events"
          >
            {[0, 1, 2].map((i) => (
              <EventCardSkeleton key={i} />
            ))}
          </ul>
        ) : data?.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed px-6 py-14">
            <h3 className="font-display text-3xl font-semibold">
              No events match those filters
            </h3>
            <p className="mt-3 text-muted-foreground">
              Try a different search, category or city.
            </p>
            <button
              onClick={() => {
                setQuery('')
                update({ q: '', category: '', city: '' })
              }}
              className={buttonStyles({ variant: 'ink' }) + ' mt-6'}
            >
              Reset filters
            </button>
          </div>
        ) : (
          <ul className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {data?.items.map((event, i) => (
              <EventCard key={event.id} event={event} index={i} />
            ))}
          </ul>
        )}
        {data && data.total > 12 && (
          <nav
            aria-label="Event pages"
            className="flex items-center justify-between"
          >
            <button
              disabled={page === 0}
              className={buttonStyles({ variant: 'outline' })}
              onClick={() => update(filters, page - 1)}
            >
              Previous
            </button>
            <span>Page {page + 1}</span>
            <button
              disabled={(page + 1) * data.size >= data.total}
              className={buttonStyles({ variant: 'outline' })}
              onClick={() => update(filters, page + 1)}
            >
              Next
            </button>
          </nav>
        )}
      </div>
    </section>
  )
}
