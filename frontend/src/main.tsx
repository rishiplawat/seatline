import React, { Component, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  HashRouter,
  Routes,
  Route,
  useLocation,
  useParams,
} from 'react-router-dom'
import { SWRConfig } from 'swr'
import { DemoAccountProvider } from './components/seatline/demo-account-provider'
import { SiteHeader } from './components/seatline/site-header'
import { SiteFooter } from './components/seatline/site-footer'
import { FeaturedEvent } from './components/seatline/featured-event'
import { EventListing } from './components/seatline/event-listing'
import { EventDetail } from './components/seatline/event-detail'
import { SeatSelection } from './components/seatline/seat-selection'
import { AccountGate } from './components/seatline/account-gate'
import { Checkout } from './components/seatline/checkout'
import { Confirmation, MyBookings } from './components/seatline/bookings'
import { Organiser } from './components/seatline/organiser'
import { Problem } from './components/seatline/status-panel'
import { AppLink } from './components/seatline/app-link'
import './styles.css'
import { BROWSER_DEMO } from './lib/seatline/runtime'

const Router = BROWSER_DEMO ? HashRouter : BrowserRouter

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    return this.state.error ? (
      <Problem
        error={this.state.error}
        title="This page needs your attention"
        onRetry={() => window.location.reload()}
      />
    ) : (
      this.props.children
    )
  }
}
function Scroll() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) {
      const timer = setTimeout(
        () => document.getElementById(hash.slice(1))?.scrollIntoView(),
        80,
      )
      return () => clearTimeout(timer)
    }
    window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}
function EventRoute({ seats = false }: { seats?: boolean }) {
  const { id } = useParams()
  return seats ? (
    <SeatSelection key={id} id={id!} />
  ) : (
    <EventDetail key={id} id={id!} />
  )
}
function CheckoutRoute() {
  const { id } = useParams()
  return (
    <AccountGate role="CUSTOMER">
      {(account) => <Checkout account={account} id={id!} />}
    </AccountGate>
  )
}
function BookingRoute() {
  const { id } = useParams()
  return (
    <AccountGate role="CUSTOMER">
      {(account) => <Confirmation account={account} id={id!} />}
    </AccountGate>
  )
}
function SkipLink() {
  const { pathname, search } = useLocation()
  return (
    <AppLink
      href={`${pathname}${search}#main`}
      onClick={() =>
        requestAnimationFrame(() => document.getElementById('main')?.focus())
      }
      className="sr-only focus:not-sr-only focus:fixed focus:top-0 focus:z-50 focus:bg-lime focus:p-3"
    >
      Skip to content
    </AppLink>
  )
}
function App() {
  return (
    <Router>
      <SWRConfig value={{ shouldRetryOnError: false, dedupingInterval: 500 }}>
        <DemoAccountProvider>
          <div className="flex min-h-dvh flex-col">
            <SkipLink />
            <SiteHeader />
            <main id="main" tabIndex={-1} className="flex-1">
              <ErrorBoundary>
                <Scroll />
                <Routes>
                  <Route
                    path="/"
                    element={
                      <>
                        <FeaturedEvent />
                        <EventListing />
                      </>
                    }
                  />
                  <Route path="/events/:id" element={<EventRoute />} />
                  <Route
                    path="/events/:id/seats"
                    element={<EventRoute seats />}
                  />
                  <Route path="/holds/:id" element={<CheckoutRoute />} />
                  <Route path="/bookings/:id" element={<BookingRoute />} />
                  <Route
                    path="/bookings"
                    element={
                      <AccountGate role="CUSTOMER">
                        {(account) => <MyBookings account={account} />}
                      </AccountGate>
                    }
                  />
                  <Route
                    path="/organiser"
                    element={
                      <AccountGate role="ORGANISER">
                        {(account) => <Organiser account={account} />}
                      </AccountGate>
                    }
                  />
                  <Route
                    path="*"
                    element={
                      <div className="mx-auto max-w-3xl px-4 py-20">
                        <h1 className="font-display text-5xl font-bold">
                          Page not found
                        </h1>
                        <AppLink
                          href="/"
                          className="mt-6 inline-block underline"
                        >
                          Browse events
                        </AppLink>
                      </div>
                    }
                  />
                </Routes>
              </ErrorBoundary>
            </main>
            <SiteFooter />
          </div>
        </DemoAccountProvider>
      </SWRConfig>
    </Router>
  )
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
