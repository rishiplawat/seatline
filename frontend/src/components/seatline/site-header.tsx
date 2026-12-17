import { AccountSwitcher } from './account-switcher'
import { AppLink } from './app-link'
import { SeatlineLogo } from './logo'
import { BROWSER_DEMO } from '@/lib/seatline/runtime'

export function SiteHeader() {
  return (
    <header className="on-ink sticky top-0 z-40 bg-ink/95 text-ink-foreground backdrop-blur supports-[backdrop-filter]:bg-ink/85">
      <p className="border-b border-ink-border/70 px-4 py-1.5 text-center text-xs text-ink-muted">
        <span
          className="mr-2 inline-block size-1.5 translate-y-[-1px] rounded-full bg-lime"
          aria-hidden="true"
        />
        {BROWSER_DEMO
          ? 'Demo - fictional events and simulated payments. Bookings stay in this browser.'
          : 'Demo - fictional events and simulated payments'}
      </p>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 md:px-8">
        <AppLink href="/" className="rounded-md" aria-label="Seatline home">
          <SeatlineLogo />
        </AppLink>
        <nav aria-label="Primary" className="flex items-center gap-2 md:gap-6">
          <AppLink
            href="/#whats-on"
            className="hidden rounded-md text-sm text-ink-muted transition-colors hover:text-ink-foreground sm:inline"
          >
            {"What's on"}
          </AppLink>
          <AccountSwitcher />
        </nav>
      </div>
      <nav
        aria-label="Your account"
        className="mx-auto flex max-w-7xl justify-end gap-5 px-4 pb-3 text-xs text-ink-muted md:px-8"
      >
        <AppLink href="/bookings" className="rounded hover:text-ink-foreground">
          My bookings
        </AppLink>
        <AppLink
          href="/organiser"
          className="rounded hover:text-ink-foreground"
        >
          Organiser
        </AppLink>
      </nav>
    </header>
  )
}
