import { useOrganiserSummary } from '@/lib/seatline/hooks'
import { formatMoney } from '@/lib/seatline/format'
import type { DemoAccount } from '@/lib/seatline/types'
import { Loading, Problem } from './status-panel'
import { buttonStyles } from './button-styles'
import { OrganiserBookings } from './organiser-bookings'
import { BROWSER_DEMO } from '@/lib/seatline/runtime'
export function Organiser({ account }: { account: DemoAccount }) {
  const { data, error, mutate, isValidating } = useOrganiserSummary(account)
  if (error)
    return (
      <Problem
        error={error}
        onRetry={() => void mutate().catch(() => undefined)}
      />
    )
  if (!data) return <Loading label="Loading organiser summary" />
  return (
    <section className="mx-auto max-w-7xl px-4 py-12 md:px-8 md:py-20">
      <p className="mb-3 text-sm uppercase tracking-wide text-muted-foreground">
        Organiser
      </p>
      <h1 className="font-display text-5xl font-bold tracking-tight md:text-6xl">
        A view from backstage.
      </h1>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
        <p className="text-muted-foreground">
          Event totals and revenue. Snapshot:{' '}
          {new Date(data.asOf).toLocaleString('en-GB')}.
        </p>
        <button
          onClick={() => void mutate().catch(() => undefined)}
          disabled={isValidating}
          className={buttonStyles({ variant: 'outline' })}
        >
          {isValidating ? 'Refreshing…' : 'Refresh summary'}
        </button>
      </div>
      <ul className="mt-10 grid gap-5 md:grid-cols-2">
        {data.events.map((e) => (
          <li key={e.event_id} className="rounded-3xl border bg-card p-6">
            <h2 className="font-display text-3xl font-bold">{e.title}</h2>
            <dl className="mt-6 grid grid-cols-2 gap-5 sm:grid-cols-4">
              {[
                ['Total', e.total_seats],
                ['Available', e.total_seats - e.booked_seats - e.held_seats],
                ['Held', e.held_seats],
                ['Booked', e.booked_seats],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="font-display text-3xl font-bold">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 border-t pt-4 text-sm">
              Revenue after refunds{' '}
              <strong className="float-right">
                {formatMoney(e.simulated_revenue_minor, e.currency)}
              </strong>
            </p>
          </li>
        ))}
      </ul>
      <OrganiserBookings
        account={account}
        eventTitles={Object.fromEntries(
          data.events.map((event) => [event.event_id, event.title]),
        )}
        onRefund={() => void mutate().catch(() => undefined)}
      />
      <p role="status" className="mt-8 text-sm text-muted-foreground">
        {BROWSER_DEMO ? 'Catalogue: ' : 'Optional catalogue cache: '}
        {BROWSER_DEMO ? (
          'Local.'
        ) : (
          <>
            {data.catalogueCache.status === 'DEGRADED'
              ? 'Degraded - catalogue reads fall back to PostgreSQL.'
              : 'No known failure.'}
          </>
        )}{' '}
        No event editing or customer management is available.
      </p>
    </section>
  )
}
