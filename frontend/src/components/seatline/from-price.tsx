'use client'

import { formatMoney, summarizeSeatMap } from '@/lib/seatline/format'
import { useSeatMap } from '@/lib/seatline/hooks'
import { cn } from '@/lib/utils'

/** "From £35" derived from the seat map — the catalogue has no starting-price field. */
export function FromPrice({
  eventId,
  className,
}: {
  eventId: string
  className?: string
}) {
  const { data, error } = useSeatMap(eventId)
  if (error) return <span className={className}>Prices unavailable</span>
  if (!data) {
    return (
      <span
        className={cn(
          'inline-block h-5 w-20 animate-pulse rounded bg-current/10',
          className,
        )}
        aria-hidden="true"
      />
    )
  }
  const summary = summarizeSeatMap(data)
  if (!summary.lowest) return null
  if (summary.availableSeats === 0) {
    return <span className={className}>No seats available</span>
  }
  return (
    <span className={className}>
      <span className="opacity-70">From </span>
      {formatMoney(summary.lowest.priceMinor, summary.lowest.currency)}
    </span>
  )
}
