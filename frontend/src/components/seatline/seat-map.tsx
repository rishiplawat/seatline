'use client'

import { useMemo, useRef } from 'react'
import { formatMoney } from '@/lib/seatline/format'
import type { ApiSeat } from '@/lib/seatline/types'
import { cn } from '@/lib/utils'
import {
  describeSeat,
  SEAT_STYLES,
  SeatCell,
  VISUAL_TEXT,
  type SeatVisual,
} from './seat-glyph'

// Seat x/y are layout coordinates from the API. We map them into a fixed
// aspect-ratio box and position real buttons by percentage, so the map scales
// with its container and every seat stays a focusable, labelled control.

const SEAT_SIZE = 20
const TOP_OFFSET = 30
const RIGHT_PAD = 28
const BOTTOM_PAD = 20

type SeatMapProps = {
  seats: ApiSeat[]
  selectedIds: string[]
  mineIds: Set<string>
  onToggle: (seat: ApiSeat) => void
  zoom: number
  focusedId: string | null
  onFocusSeat: (id: string) => void
  label: string
}

function nearestSeat(
  seats: ApiSeat[],
  from: ApiSeat,
  key: string,
): ApiSeat | null {
  const sameRow = (a: number, b: number) => Math.abs(a - b) < 1
  if (
    key === 'ArrowLeft' ||
    key === 'ArrowRight' ||
    key === 'Home' ||
    key === 'End'
  ) {
    const row = seats
      .filter((s) => sameRow(s.y, from.y))
      .sort((a, b) => a.x - b.x)
    if (key === 'Home') return row[0] ?? null
    if (key === 'End') return row[row.length - 1] ?? null
    const dir = key === 'ArrowRight' ? 1 : -1
    return (
      row
        .filter((s) => (s.x - from.x) * dir > 0)
        .sort((a, b) => (a.x - b.x) * dir)[0] ?? null
    )
  }
  const dir = key === 'ArrowDown' ? 1 : -1
  const others = seats.filter((s) => (s.y - from.y) * dir > 0)
  if (!others.length) return null
  const nearestY = others.reduce(
    (best, s) =>
      Math.abs(s.y - from.y) < Math.abs(best - from.y) ? s.y : best,
    others[0].y,
  )
  return (
    others
      .filter((s) => sameRow(s.y, nearestY))
      .sort((a, b) => Math.abs(a.x - from.x) - Math.abs(b.x - from.x))[0] ??
    null
  )
}

export function SeatMap({
  seats,
  selectedIds,
  mineIds,
  onToggle,
  zoom,
  focusedId,
  onFocusSeat,
  label,
}: SeatMapProps) {
  const refs = useRef(new Map<string, HTMLButtonElement>())
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])

  const layout = useMemo(() => {
    const xs = seats.map((s) => s.x)
    const ys = seats.map((s) => s.y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const width = maxX + RIGHT_PAD
    const height = Math.max(...ys) + TOP_OFFSET + BOTTOM_PAD

    const sections = new Map<
      string,
      { name: string; minY: number; priceMinor: number; currency: string }
    >()
    const rows = new Map<string, { row: string; y: number }>()
    for (const seat of seats) {
      const section = sections.get(seat.section)
      if (!section || seat.y < section.minY) {
        sections.set(seat.section, {
          name: seat.section,
          minY: seat.y,
          priceMinor: seat.priceMinor,
          currency: seat.currency,
        })
      }
      rows.set(`${seat.section}|${seat.row}`, { row: seat.row, y: seat.y })
    }
    const firstSeat = [...seats].sort((a, b) => a.y - b.y || a.x - b.x)[0]
    return {
      minX,
      maxX,
      width,
      height,
      sections: [...sections.values()],
      rows: [...rows.values()],
      firstSeat,
    }
  }, [seats])

  const tabbableId = seats.some((s) => s.id === focusedId)
    ? focusedId
    : layout.firstSeat?.id

  const pctX = (value: number) => `${(value / layout.width) * 100}%`
  const pctY = (value: number) => `${(value / layout.height) * 100}%`

  function visualFor(seat: ApiSeat): SeatVisual {
    if (mineIds.has(seat.id)) return 'mine'
    if (selected.has(seat.id)) return 'selected'
    if (seat.availability === 'AVAILABLE') return 'available'
    return seat.availability === 'HELD' ? 'held' : 'booked'
  }

  function handleKeyDown(event: React.KeyboardEvent, seat: ApiSeat) {
    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Home',
        'End',
      ].includes(event.key)
    )
      return
    event.preventDefault()
    const next = nearestSeat(seats, seat, event.key)
    if (!next) return
    onFocusSeat(next.id)
    refs.current.get(next.id)?.focus()
  }

  if (!seats.length)
    return (
      <p className="rounded-2xl border bg-card p-8">
        No seats are configured for this event.
      </p>
    )

  return (
    <div className="overflow-x-auto overscroll-x-contain rounded-2xl border bg-card p-3 md:p-6">
      <div
        role="group"
        aria-label={label}
        className="relative mx-auto"
        style={{
          width: `${zoom * 100}%`,
          aspectRatio: `${layout.width} / ${layout.height}`,
          containerType: 'inline-size',
        }}
      >
        <div
          aria-hidden="true"
          className="absolute flex items-center justify-center rounded-b-[999px] bg-ink font-medium tracking-[0.3em] text-ink-foreground uppercase"
          style={{
            left: pctX(layout.minX - 12),
            width: pctX(layout.maxX - layout.minX + 24),
            top: 0,
            height: pctY(14),
            fontSize: 'max(9px, 2.4cqw)',
          }}
        >
          Stage
        </div>

        {layout.sections.map((section) => (
          <div
            key={section.name}
            className="absolute flex items-center gap-2 font-medium whitespace-nowrap"
            style={{
              left: pctX(layout.minX - 10),
              top: pctY(section.minY + TOP_OFFSET - 28),
              height: pctY(14),
              fontSize: 'max(11px, 3.2cqw)',
            }}
          >
            <span>{section.name}</span>
            <span className="text-muted-foreground">
              {formatMoney(section.priceMinor, section.currency)}
            </span>
          </div>
        ))}

        {layout.rows.map((row) => (
          <span
            key={`${row.row}-${row.y}`}
            aria-hidden="true"
            className="absolute flex items-center justify-center font-medium text-muted-foreground"
            style={{
              left: pctX(4),
              width: pctX(16),
              top: pctY(row.y + TOP_OFFSET - SEAT_SIZE / 2),
              height: pctY(SEAT_SIZE),
              fontSize: 'max(10px, 3.2cqw)',
            }}
          >
            {row.row}
          </span>
        ))}

        {seats.map((seat) => {
          const visual = visualFor(seat)
          const interactive = visual === 'available' || visual === 'selected'
          const price = formatMoney(seat.priceMinor, seat.currency)
          const text = `${describeSeat(seat)}, ${price}, ${VISUAL_TEXT[visual].toLowerCase()}${interactive ? '' : ', unavailable'}`
          return (
            <button
              key={seat.id}
              ref={(element) => {
                if (element) refs.current.set(seat.id, element)
                else refs.current.delete(seat.id)
              }}
              type="button"
              tabIndex={seat.id === tabbableId ? 0 : -1}
              aria-label={text}
              aria-pressed={interactive ? visual === 'selected' : undefined}
              aria-disabled={interactive ? undefined : true}
              title={text}
              onClick={() => onToggle(seat)}
              onFocus={() => onFocusSeat(seat.id)}
              onKeyDown={(event) => handleKeyDown(event, seat)}
              className={cn(
                'absolute flex items-center justify-center rounded-[35%_35%_15%_15%] leading-none font-medium transition-colors duration-150 focus-visible:z-10',
                SEAT_STYLES[visual],
                interactive ? 'cursor-pointer' : 'cursor-not-allowed',
              )}
              style={{
                left: pctX(seat.x - SEAT_SIZE / 2),
                top: pctY(seat.y + TOP_OFFSET - SEAT_SIZE / 2),
                width: pctX(SEAT_SIZE),
                height: pctY(SEAT_SIZE),
                fontSize: 'max(10px, 3.6cqw)',
              }}
            >
              <SeatCell visual={visual} label={seat.label} />
            </button>
          )
        })}
      </div>
    </div>
  )
}
