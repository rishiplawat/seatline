'use client'

import { Lock } from 'lucide-react'
import type { ReactNode } from 'react'
import type { DemoAccount } from '@/lib/seatline/types'
import { AppLink } from './app-link'
import { buttonStyles } from './button-styles'
import { useDemoAccount } from './demo-account-provider'

type AccountGateProps = {
  role: 'CUSTOMER' | 'ORGANISER'
  children: (account: DemoAccount) => ReactNode
}

function GateShell({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="mx-auto flex min-h-[55vh] max-w-2xl flex-col items-start justify-center gap-5 px-4 py-16 md:px-8">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted">
        <Lock aria-hidden="true" className="size-5" />
      </span>
      <h1 className="font-display text-4xl leading-tight font-bold tracking-tight text-balance md:text-5xl">
        {title}
      </h1>
      {children}
    </section>
  )
}

/**
 * Renders private screens only for a matching demo account. The subtree is
 * keyed by account so no state or cached view survives an account switch.
 */
export function AccountGate({ role, children }: AccountGateProps) {
  const { account, ready, selectAccount, error, retry, scope } =
    useDemoAccount()

  if (error)
    return (
      <GateShell title="We couldn’t verify your demo account">
        <p role="alert">{error}</p>
        <button className={buttonStyles({ variant: 'ink' })} onClick={retry}>
          Retry account verification
        </button>
      </GateShell>
    )

  if (!ready) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 md:px-8" aria-busy="true">
        <div className="h-10 w-2/3 animate-pulse rounded-lg bg-muted" />
        <div className="mt-6 h-64 animate-pulse rounded-2xl bg-muted" />
      </div>
    )
  }

  if (!account) {
    return role === 'CUSTOMER' ? (
      <GateShell title="Choose a demo account to continue">
        <p className="max-w-lg leading-relaxed text-muted-foreground">
          Holds and bookings belong to a customer. Pick Alice or Bob to
          continue. This is a demo profile, not a real sign-in. The server
          verifies the selected identity before private requests are sent.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={buttonStyles({ variant: 'ink' })}
            onClick={() => selectAccount('alice')}
          >
            Continue as Alice
          </button>
          <button
            type="button"
            className={buttonStyles({ variant: 'outline' })}
            onClick={() => selectAccount('bob')}
          >
            Continue as Bob
          </button>
        </div>
      </GateShell>
    ) : (
      <GateShell title="Choose the Organiser demo account">
        <p className="max-w-lg leading-relaxed text-muted-foreground">
          The organiser summary is a read-only view for the Organiser demo
          profile.
        </p>
        <button
          type="button"
          className={buttonStyles({ variant: 'ink' })}
          onClick={() => selectAccount('organiser')}
        >
          Continue as Organiser
        </button>
      </GateShell>
    )
  }

  if (account.role !== role) {
    return role === 'CUSTOMER' ? (
      <GateShell title="Customer accounts only">
        <p className="max-w-lg leading-relaxed text-muted-foreground">
          The Organiser account can&apos;t hold or book seats. Switch to a
          customer to continue, or view the organiser summary.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={buttonStyles({ variant: 'ink' })}
            onClick={() => selectAccount('alice')}
          >
            Switch to Alice
          </button>
          <button
            type="button"
            className={buttonStyles({ variant: 'outline' })}
            onClick={() => selectAccount('bob')}
          >
            Switch to Bob
          </button>
          <AppLink
            href="/organiser"
            className={buttonStyles({ variant: 'ghost' })}
          >
            Organiser summary
          </AppLink>
        </div>
      </GateShell>
    ) : (
      <GateShell title="Organiser view only">
        <p className="max-w-lg leading-relaxed text-muted-foreground">
          Customer accounts can&apos;t see organiser figures. Switch to the
          Organiser demo account to view them.
        </p>
        <button
          type="button"
          className={buttonStyles({ variant: 'ink' })}
          onClick={() => selectAccount('organiser')}
        >
          Switch to Organiser
        </button>
      </GateShell>
    )
  }

  return <div key={scope}>{children(account)}</div>
}
