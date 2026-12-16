import type { ApiSeatMap } from './types'

// Venues are UK-based and the API supplies no venue timezone, so times are
// shown in UK time with the zone abbreviation labelled explicitly.
const DISPLAY_TIMEZONE = 'Europe/London'

export function formatMoney(minor: number, currency: string) {
  const hasPence = minor % 100 !== 0
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    minimumFractionDigits: hasPence ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(minor / 100)
}

export function formatEventDate(iso: string) {
  const date = new Date(iso)
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: DISPLAY_TIMEZONE,
      ...options,
    }).format(date)
  const zone =
    new Intl.DateTimeFormat('en-GB', {
      timeZone: DISPLAY_TIMEZONE,
      timeZoneName: 'short',
    })
      .formatToParts(date)
      .find((p) => p.type === 'timeZoneName')?.value ?? 'UK'

  return {
    weekdayShort: part({ weekday: 'short' }),
    day: part({ day: 'numeric' }),
    monthShort: part({ month: 'short' }),
    long: part({
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
    medium: part({
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
    time: part({ hour: '2-digit', minute: '2-digit', hour12: false }),
    zone,
  }
}

export type SectionSummary = {
  section: string
  priceMinor: number
  currency: string
  total: number
  available: number
}

/** Derives per-section price tiers and availability from a full seat map. */
export function summarizeSeatMap(map: ApiSeatMap) {
  const bySection = new Map<string, SectionSummary>()
  for (const seat of map.seats) {
    const key = `${seat.section}|${seat.priceMinor}|${seat.currency}`
    const entry = bySection.get(key) ?? {
      section: seat.section,
      priceMinor: seat.priceMinor,
      currency: seat.currency,
      total: 0,
      available: 0,
    }
    entry.total += 1
    if (seat.availability === 'AVAILABLE') entry.available += 1
    bySection.set(key, entry)
  }
  const sections = [...bySection.values()].sort(
    (a, b) => b.priceMinor - a.priceMinor,
  )
  const availableSeats = sections.reduce((sum, s) => sum + s.available, 0)
  const lowest = sections.length ? sections[sections.length - 1] : null
  return { sections, availableSeats, totalSeats: map.seats.length, lowest }
}
