import type { ApiEvent, ApiSeat } from '../types'

// API-shaped browser fixture, based on V2__fictional_catalogue.sql. It is shipped
// only in the explicitly selected browser-demo build, never loaded after an outage.
const definitions = [
  [
    'aurora-after-dark',
    'Aurora After Dark',
    'MUSIC',
    'An atmospheric evening of electronic soul, live strings and projected light.',
    'The Glasshouse',
    'London',
    '2027-06-12T19:30:00Z',
    'aurora-after-dark',
  ],
  [
    'orbit-chamber',
    'Orbit Chamber Ensemble',
    'CLASSICAL',
    'A contemporary chamber programme beneath a canopy of stars.',
    'Meridian Hall',
    'Bristol',
    '2027-07-03T18:00:00Z',
    'orbit-chamber',
  ],
  [
    'the-last-lantern',
    'The Last Lantern',
    'THEATRE',
    'An intimate theatrical journey through an imaginary coastal town.',
    'Lantern Theatre',
    'Manchester',
    '2027-08-21T18:30:00Z',
    'last-lantern',
  ],
  [
    'contention-lab',
    'Contention Lab',
    'DEMO',
    'Six seats for deterministic concurrency demonstrations.',
    'Seatline Studio',
    'London',
    '2027-09-01T12:00:00Z',
    'contention-lab',
  ],
]
export const events: ApiEvent[] = definitions.map((d, index) => ({
  id: `10000000-0000-0000-0000-${String(index + 1).padStart(12, '0')}`,
  slug: d[0],
  title: d[1],
  category: d[2],
  description: d[3],
  venue: d[4],
  city: d[5],
  startsAt: d[6],
  artworkKey: d[7],
  currency: 'GBP',
}))

export function eventSeats(event: ApiEvent): ApiSeat[] {
  const fixture = event.category === 'DEMO'
  const seats: ApiSeat[] = []
  const eventNumber = events.indexOf(event) + 1
  for (const section of fixture ? ['Studio'] : ['Stalls', 'Balcony']) {
    for (let r = 1; r <= (fixture ? 1 : 4); r++) {
      for (let n = 1; n <= (fixture ? 6 : 12); n++) {
        const index = seats.length + 1
        seats.push({
          id: fixture
            ? `20000000-0000-0000-0000-${String(n).padStart(12, '0')}`
            : `30000000-${String(eventNumber).padStart(4, '0')}-4000-8000-${String(index).padStart(12, '0')}`,
          section,
          row: String.fromCharCode(64 + r),
          label: String(n),
          x: n * 32,
          y: r * 36 + (section === 'Balcony' ? 200 : 0),
          priceMinor: fixture
            ? 2500
            : (section === 'Balcony' ? 3500 : 5500) +
              (event.category === 'THEATRE' ? 500 : 0),
          currency: event.currency,
          availability: 'AVAILABLE',
        })
      }
    }
  }
  return seats
}
