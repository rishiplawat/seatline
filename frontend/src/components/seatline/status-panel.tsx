import { ApiError } from '@/lib/seatline/api'
import { buttonStyles } from './button-styles'
import { BROWSER_DEMO } from '@/lib/seatline/runtime'
export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 md:px-8" role="status">
      <p className="mb-6 text-muted-foreground">{label}…</p>
      <div className="h-60 animate-pulse rounded-2xl bg-muted" />
    </div>
  )
}
export function Problem({
  error,
  onRetry,
  title,
}: {
  error: unknown
  onRetry?: () => void
  title?: string
}) {
  const notFound = error instanceof ApiError && error.status === 404
  return (
    <section
      role="alert"
      className="mx-auto my-10 flex max-w-2xl flex-col items-start gap-4 rounded-2xl border bg-card p-6"
    >
      <h1 className="font-display text-3xl font-bold">
        {title ??
          (notFound
            ? 'We couldn’t find that resource'
            : BROWSER_DEMO
              ? 'Browser storage is unavailable'
              : 'We couldn’t reach the backend')}
      </h1>
      <p className="text-muted-foreground">
        {notFound
          ? 'It may be unavailable or belong to another demo account.'
          : error instanceof Error
            ? error.message
            : 'Please try again.'}
      </p>
      {error instanceof ApiError && (
        <p className="text-xs text-muted-foreground">
          Request ID: {error.requestId}
        </p>
      )}
      {onRetry && (
        <button className={buttonStyles({ variant: 'ink' })} onClick={onRetry}>
          Try again
        </button>
      )}
    </section>
  )
}
