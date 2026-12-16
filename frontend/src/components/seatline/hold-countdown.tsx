'use client'

import { useEffect, useRef, useState } from 'react'
import { remainingMs } from '@/lib/seatline/clock'
import { cn } from '@/lib/utils'

export function useHoldRemaining(expiresAt?: string) {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((value) => value + 1), 250)
    return () => clearInterval(timer)
  }, [])
  // Calculate immediately when a hold arrives; a previous hold's value is never reused.
  return expiresAt ? remainingMs(expiresAt) : 0
}

export function formatRemaining(ms: number) {
  const totalSeconds = Math.ceil(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

/** Spoken only at a few thresholds so screen readers are not flooded every second. */
function announcement(ms: number) {
  if (ms <= 0) return 'Hold time is up. Checking current status.'
  if (ms <= 10_000) return 'Ten seconds left on your hold.'
  if (ms <= 30_000) return 'Thirty seconds left on your hold.'
  if (ms <= 60_000) return 'One minute left on your hold.'
  return ''
}

type HoldCountdownProps = {
  expiresAt: string
  createdAt: string
  /** Called once when the local countdown reaches zero, so the caller can reconcile with the server. */
  onExpired?: () => void
  className?: string
}

export function HoldCountdown({
  expiresAt,
  createdAt,
  onExpired,
  className,
}: HoldCountdownProps) {
  const ms = useHoldRemaining(expiresAt)
  const total = Math.max(1, Date.parse(expiresAt) - Date.parse(createdAt))
  const expired = ms <= 0
  const urgent = ms <= 30_000

  const notified = useRef(false)
  useEffect(() => {
    if (expired && !notified.current) {
      notified.current = true
      onExpired?.()
    }
    if (!expired) notified.current = false
  }, [expired, onExpired])

  return (
    <div className={className}>
      <div className="flex items-baseline gap-3">
        <span
          role="timer"
          aria-live="off"
          aria-label={
            expired ? 'Hold expired' : `${formatRemaining(ms)} remaining`
          }
          className={cn(
            'font-display text-5xl leading-none font-bold tabular-nums',
            urgent && !expired && 'text-destructive',
          )}
        >
          {formatRemaining(ms)}
        </span>
        <span className="text-sm text-muted-foreground">
          {expired
            ? 'Hold time is up'
            : urgent
              ? 'Hurry — almost out of time'
              : 'left to confirm'}
        </span>
      </div>
      <div
        className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted"
        aria-hidden="true"
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-300',
            urgent ? 'bg-destructive' : 'bg-foreground',
          )}
          style={{ width: `${Math.min(100, (ms / total) * 100)}%` }}
        />
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement(ms)}
      </p>
    </div>
  )
}
