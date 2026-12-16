import { AppLink } from './app-link'
import { SeatlineLogo } from './logo'

export function SiteFooter() {
  return (
    <footer className="on-ink bg-ink text-ink-foreground">
      <div className="mx-auto flex max-w-7xl flex-col gap-12 px-4 py-16 md:px-8">
        <div className="flex flex-col gap-10 md:flex-row md:items-start md:justify-between">
          <div className="flex max-w-sm flex-col gap-4">
            <SeatlineLogo />
            <p className="text-sm leading-relaxed text-ink-muted text-pretty">
              Pick the exact seat you want, hold it while you decide, and check
              out in seconds.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-10 text-sm sm:gap-16">
            <div className="flex flex-col gap-3">
              <h2 className="font-display text-base font-semibold">Explore</h2>
              <AppLink
                href="/#whats-on"
                className="text-ink-muted transition-colors hover:text-ink-foreground"
              >
                {"What's on"}
              </AppLink>
              <AppLink
                href="/?city=London#whats-on"
                className="text-ink-muted transition-colors hover:text-ink-foreground"
              >
                London
              </AppLink>
              <AppLink
                href="/?city=Bristol#whats-on"
                className="text-ink-muted transition-colors hover:text-ink-foreground"
              >
                Bristol
              </AppLink>
              <AppLink
                href="/?city=Manchester#whats-on"
                className="text-ink-muted transition-colors hover:text-ink-foreground"
              >
                Manchester
              </AppLink>
            </div>
            <div className="flex flex-col gap-3">
              <h2 className="font-display text-base font-semibold">
                This demo
              </h2>
              <p className="max-w-52 leading-relaxed text-ink-muted">
                Events are fictional. Payments are simulated — no card details
                are collected and no tickets are issued.
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-ink-border pt-6 text-xs text-ink-muted md:flex-row md:justify-between">
          <p>Seatline is a portfolio project.</p>
          <p>
            Photography: original images generated for Seatline. Type: Bricolage
            Grotesque and Geist (SIL OFL).
          </p>
        </div>
      </div>
    </footer>
  )
}
