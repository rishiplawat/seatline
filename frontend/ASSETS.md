# Seatline asset sources

All assets are presentation data, separate from the API contract.

| Asset | Path | Source / licence |
|---|---|---|
| Aurora After Dark artwork | `public/artwork/aurora-after-dark.png` | Original image generated with v0 image generation for this project. No third-party photographer. |
| Orbit Chamber Ensemble artwork | `public/artwork/orbit-chamber.png` | Original image generated with v0 image generation. |
| The Last Lantern artwork | `public/artwork/last-lantern.png` | Original image generated with v0 image generation. |
| Contention Lab artwork (also fallback) | `public/artwork/contention-lab.png` | Original image generated with v0 image generation. |
| Seatline symbol and favicon | `src/components/seatline/logo.tsx`, `public/icon.svg` | Original SVG from the supplied v0 export. |
| Bricolage Grotesque (display) | `@fontsource-variable/bricolage-grotesque` 5.3.2 | Google Fonts family; SIL Open Font License 1.1. Self-hosted full variable font, width axis 85. |
| Geist (interface) | `@fontsource-variable/geist` 5.3.1 | Google Fonts family; SIL Open Font License 1.1. Self-hosted variable font. |
| Icons | `lucide-react` | ISC licence |

Artwork is mapped by `Event.artworkKey` in `src/lib/seatline/presentation.ts`, alongside
alt text, crop focus and credit. Unknown keys use the clearly described studio
placeholder. The API supplies asset keys, not image URLs. The four PNGs are copied
unchanged from `seatline-v0-export/public/artwork/`; original generation/source claims
above are the export's supplied records. No external event photography was added.
Original font/icon copyright and licence texts are copied from those packages into
[`public/THIRD_PARTY_NOTICES.txt`](public/THIRD_PARTY_NOTICES.txt), served at
`/THIRD_PARTY_NOTICES.txt` and included in Vite's build output.
Package versions/integrity are recorded in `package-lock.json`. Browsing does not
contact Google Fonts or an external image CDN.
