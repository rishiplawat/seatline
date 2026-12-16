'use client'

import { ChevronDown, UserRound } from 'lucide-react'
import { useId } from 'react'
import { DEMO_ACCOUNTS } from '@/lib/seatline/presentation'
import type { DemoAccountId } from '@/lib/seatline/types'
import { useDemoAccount } from './demo-account-provider'

export function AccountSwitcher() {
  const { id: selectedId, selectAccount } = useDemoAccount()
  const id = useId()

  return (
    <div className="relative flex items-center">
      <label htmlFor={id} className="sr-only">
        Demo account
      </label>
      <UserRound
        aria-hidden="true"
        className="pointer-events-none absolute left-3 size-4 text-ink-muted"
      />
      <select
        id={id}
        value={selectedId ?? ''}
        onChange={(e) =>
          selectAccount((e.target.value || null) as DemoAccountId | null)
        }
        className="h-10 w-36 cursor-pointer appearance-none truncate sm:w-auto rounded-full border border-ink-border bg-ink pr-9 pl-9 text-sm text-ink-foreground transition-colors hover:border-ink-muted"
      >
        <option value="">Guest</option>
        {DEMO_ACCOUNTS.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name} · {a.role === 'ORGANISER' ? 'Organiser' : 'Customer'}{' '}
            (demo)
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 size-4 text-ink-muted"
      />
    </div>
  )
}
