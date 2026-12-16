import { cn } from '@/lib/utils'

/** Seatline symbol: a curved row of three seats, yours highlighted in lime. */
export function SeatlineSymbol({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn('size-7', className)}
    >
      <rect
        x="3.5"
        y="9"
        width="6.5"
        height="9.5"
        rx="2.2"
        fill="currentColor"
        transform="rotate(-8 6.75 13.75)"
      />
      <rect
        x="12.75"
        y="7"
        width="6.5"
        height="9.5"
        rx="2.2"
        fill="var(--lime)"
      />
      <rect
        x="22"
        y="9"
        width="6.5"
        height="9.5"
        rx="2.2"
        fill="currentColor"
        transform="rotate(8 25.25 13.75)"
      />
      <path
        d="M4 23.5 Q16 29.5 28 23.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function SeatlineLogo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <SeatlineSymbol />
      <span className="font-display text-2xl font-bold leading-none tracking-tight">
        seatline<span className="text-lime">.</span>
      </span>
    </span>
  )
}
