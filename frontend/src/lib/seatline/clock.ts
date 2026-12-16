// Advisory database-time sample; validity always comes from the server.
let serverAtSync = Date.now()
let perfAtSync = performance.now()
export function syncClock(asOf: string) {
  const value = Date.parse(asOf)
  if (!Number.isFinite(value)) return
  serverAtSync = value
  perfAtSync = performance.now()
}
export const serverNow = () => serverAtSync + performance.now() - perfAtSync
export const remainingMs = (expiresAt: string) =>
  Math.max(0, Date.parse(expiresAt) - serverNow())
