import type { CategoryCode, DemoAccount } from './types'

// Presentation-layer data the backend does not supply. Keep it separate from
// API types: artwork is keyed by Event.artworkKey, labels by category code.

export type Artwork = {
  src: string
  alt: string
  credit: string
  /** CSS object-position for art-directed crops. */
  focus: string
}

const FALLBACK_ARTWORK: Artwork = {
  src: `${import.meta.env.BASE_URL}artwork/contention-lab.png`,
  alt: 'An empty studio stage under a single spotlight.',
  credit: 'Original image generated for Seatline (placeholder)',
  focus: '50% 50%',
}

export const ARTWORK: Record<string, Artwork> = {
  'aurora-after-dark': {
    src: `${import.meta.env.BASE_URL}artwork/aurora-after-dark.png`,
    alt: 'Musicians on a low stage inside a glasshouse, with green and teal light projected across the glass roof.',
    credit: 'Original image generated for Seatline',
    focus: '50% 40%',
  },
  'orbit-chamber': {
    src: `${import.meta.env.BASE_URL}artwork/orbit-chamber.png`,
    alt: 'A string quartet performing under warm spotlights in a timber-panelled concert hall.',
    credit: 'Original image generated for Seatline',
    focus: '50% 45%',
  },
  'last-lantern': {
    src: `${import.meta.env.BASE_URL}artwork/last-lantern.png`,
    alt: 'A lone performer holding a glowing paper lantern on a dark theatre stage.',
    credit: 'Original image generated for Seatline',
    focus: '50% 40%',
  },
  'contention-lab': FALLBACK_ARTWORK,
}

export function artworkFor(key: string): Artwork {
  return ARTWORK[key] ?? FALLBACK_ARTWORK
}

// Keep the catalogue's seed disclaimer out of editorial copy; the site banner covers it.
export const eventDescription = (description: string) =>
  description.replace(/\s*Fictional event\.\s*$/i, '').replace(/\u2014/g, '-')

export const CATEGORY_LABELS: Record<string, string> = {
  MUSIC: 'Music',
  CLASSICAL: 'Classical',
  THEATRE: 'Theatre',
  DEMO: 'Studio',
}

export function categoryLabel(code: CategoryCode) {
  return CATEGORY_LABELS[code] ?? code.charAt(0) + code.slice(1).toLowerCase()
}

/** Filter options; the API has no category or city list endpoint. */
export const CATEGORY_OPTIONS: CategoryCode[] = [
  'MUSIC',
  'CLASSICAL',
  'THEATRE',
  'DEMO',
]
export const CITY_OPTIONS = ['London', 'Bristol', 'Manchester']

export const FEATURED_EVENT_ID = '10000000-0000-0000-0000-000000000001'

/** Public demo-profile tokens from the handoff. Not real credentials. */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  { id: 'alice', name: 'Alice', role: 'CUSTOMER', token: 'demo-alice-token' },
  { id: 'bob', name: 'Bob', role: 'CUSTOMER', token: 'demo-bob-token' },
  {
    id: 'organiser',
    name: 'Organiser',
    role: 'ORGANISER',
    token: 'demo-organiser-token',
  },
]
