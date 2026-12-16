'use client'

import { ArrowRight, Loader2 } from 'lucide-react'
import type { ApiHold } from '@/lib/seatline/types'
import { AppLink } from './app-link'
import { buttonStyles } from './button-styles'
import { HoldCountdown } from './hold-countdown'

type ActiveHoldBannerProps = {
  hold: ApiHold
  releasing: boolean
  onRelease: () => void
  onExpired: () => void
}

export function ActiveHoldBanner({
  hold,
  releasing,
  onRelease,
  onExpired,
}: ActiveHoldBannerProps) {
  const labels = hold.seats
    .map((seat) => `${seat.section} ${seat.row}${seat.label}`)
    .join(', ')
  return (
    <section
      aria-labelledby="active-hold-heading"
      className="mb-8 flex flex-col gap-5 rounded-2xl border-2 border-ink bg-card p-5 md:flex-row md:items-center md:justify-between md:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2
          id="active-hold-heading"
          className="font-display text-2xl font-bold tracking-tight"
        >
          You&apos;re holding {hold.seats.length}{' '}
          {hold.seats.length === 1 ? 'seat' : 'seats'}
        </h2>
        <p className="text-sm text-muted-foreground">{labels}</p>
        <HoldCountdown
          expiresAt={hold.expiresAt}
          createdAt={hold.createdAt}
          onExpired={onExpired}
          className="mt-3 max-w-xs"
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <AppLink
          href={`/holds/${hold.id}`}
          className={buttonStyles({ variant: 'ink' })}
        >
          Resume checkout
          <ArrowRight aria-hidden="true" className="size-4" />
        </AppLink>
        <button
          type="button"
          onClick={onRelease}
          disabled={releasing}
          className={buttonStyles({ variant: 'outline' })}
        >
          {releasing && (
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          )}
          Release seats
        </button>
      </div>
    </section>
  )
}
