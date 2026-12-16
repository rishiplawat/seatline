import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { API_BASE, getIdentity } from '@/lib/seatline/api'
import { DEMO_ACCOUNTS } from '@/lib/seatline/presentation'
import type { DemoAccount, DemoAccountId } from '@/lib/seatline/types'
const key = `seatline.account.v1:${encodeURIComponent(API_BASE)}`
type Session = {
  id: DemoAccountId | null
  account: DemoAccount | null
  ready: boolean
  error: string | null
}
type Value = Session & {
  scope: string
  selectAccount: (id: DemoAccountId | null) => void
  retry: () => void
}
const Context = createContext<Value | null>(null)
export function DemoAccountProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [session, setSession] = useState<Session>(() => {
    let stored: string | null = null
    try {
      stored = localStorage.getItem(key)
    } catch {}
    const id = DEMO_ACCOUNTS.find((a) => a.id === stored)?.id ?? null
    return { id, account: null, ready: !id, error: null }
  })
  const [revision, setRevision] = useState(0)
  const epoch = useRef(0)
  const selectAccount = useCallback((id: DemoAccountId | null) => {
    epoch.current++
    try {
      if (id) localStorage.setItem(key, id)
      else localStorage.removeItem(key)
    } catch {}
    setSession({ id, account: null, ready: !id, error: null })
    setRevision((r) => r + 1)
  }, [])
  useEffect(() => {
    const id = session.id
    if (!id) return
    const expected = ++epoch.current,
      controller = new AbortController(),
      account = DEMO_ACCOUNTS.find((a) => a.id === id)!
    getIdentity(account, controller.signal)
      .then((identity) => {
        if (expected !== epoch.current) return
        if (
          identity.id !== id ||
          identity.role !== account.role ||
          identity.mode !== 'demo'
        )
          throw new Error('The backend did not verify this demo identity.')
        setSession({ id, account, ready: true, error: null })
      })
      .catch((error) => {
        if (!controller.signal.aborted && expected === epoch.current)
          setSession({
            id,
            account: null,
            ready: true,
            error:
              error instanceof Error
                ? error.message
                : 'Could not verify demo account.',
          })
      })
    return () => controller.abort()
  }, [session.id, revision])
  useEffect(() => {
    const listener = (e: StorageEvent) => {
      if (e.key === key)
        selectAccount(
          DEMO_ACCOUNTS.find((a) => a.id === e.newValue)?.id ?? null,
        )
    }
    window.addEventListener('storage', listener)
    return () => window.removeEventListener('storage', listener)
  }, [selectAccount])
  const value = useMemo(
    () => ({
      ...session,
      scope: `${API_BASE}:${session.id ?? 'guest'}:${revision}`,
      selectAccount,
      retry: () => {
        setSession((s) => ({ ...s, ready: false, error: null }))
        setRevision((r) => r + 1)
      },
    }),
    [session, revision, selectAccount],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export function useDemoAccount() {
  const value = useContext(Context)
  if (!value) throw new Error('DemoAccountProvider missing')
  return value
}
