import { Bookmark, Check, Clock, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ApiSeat } from '@/lib/seatline/types'

export const MAX_SEATS = 8

/** Every state differs by shape/icon as well as colour. */
export type SeatVisual = 'available' | 'selected' | 'mine' | 'held' | 'booked'

export const SEAT_STYLES: Record<SeatVisual, string> = {
  available:
    'border-2 border-foreground/55 bg-card text-foreground hover:border-foreground hover:bg-lime/60',
  selected:
    'border-2 border-ink bg-ink text-ink-foreground ring-2 ring-lime ring-offset-1 ring-offset-card',
  mine: 'border-2 border-ink/50 bg-lime text-lime-foreground',
  held: 'border-2 border-dashed border-muted-foreground/70 bg-[repeating-linear-gradient(135deg,transparent_0_3px,var(--border)_3px_5px)] text-muted-foreground',
  booked: 'border-2 border-transparent bg-foreground/15 text-muted-foreground',
}

export const VISUAL_TEXT: Record<SeatVisual, string> = {
  available: 'Available',
  selected: 'Selected',
  mine: 'Held by you',
  held: 'Held (owner private)',
  booked: 'Booked',
}

export function describeSeat(seat: Pick<ApiSeat, 'section' | 'row' | 'label'>) {
  return `${seat.section}, row ${seat.row}, seat ${seat.label}`
}

export function SeatCell({
  visual,
  label,
}: {
  visual: SeatVisual
  label: string
}) {
  const icon = 'size-[58%]'
  if (visual === 'selected')
    return <Check aria-hidden="true" className={icon} strokeWidth={3} />
  if (visual === 'mine')
    return <Bookmark aria-hidden="true" className={icon} strokeWidth={2.5} />
  if (visual === 'held')
    return <Clock aria-hidden="true" className={icon} strokeWidth={2.5} />
  if (visual === 'booked')
    return <X aria-hidden="true" className={icon} strokeWidth={2.5} />
  return <span aria-hidden="true">{label}</span>
}

export function SeatSwatch({ visual }: { visual: SeatVisual }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-[35%_35%_15%_15%] text-[10px] font-medium',
        SEAT_STYLES[visual],
      )}
    >
      <SeatCell visual={visual} label="1" />
    </span>
  )
}

const LEGEND_ORDER: SeatVisual[] = [
  'available',
  'selected',
  'mine',
  'held',
  'booked',
]

export function SeatLegend({ showMine }: { showMine: boolean }) {
  return (
    <ul
      aria-label="Seat map key"
      className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground"
    >
      {LEGEND_ORDER.filter((visual) => showMine || visual !== 'mine').map(
        (visual) => (
          <li key={visual} className="flex items-center gap-2">
            <SeatSwatch visual={visual} />
            {VISUAL_TEXT[visual]}
          </li>
        ),
      )}
    </ul>
  )
}
