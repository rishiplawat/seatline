import useSWR from 'swr'
import {
  API_BASE,
  getBooking,
  getEvent,
  getHold,
  getOrganiserSummary,
  getSeatMap,
  listBookings,
  listEvents,
  findBookingByHold,
} from './api'
import { syncClock } from './clock'
import type { DemoAccount, EventQuery } from './types'

export const useEvents = (query: EventQuery) =>
  useSWR([API_BASE, 'events', query], () => listEvents(query), {
    shouldRetryOnError: false,
  })
export const useEvent = (id?: string) =>
  useSWR(id ? [API_BASE, 'event', id] : null, () => getEvent(id!), {
    shouldRetryOnError: false,
  })
export const useSeatMap = (id?: string) =>
  useSWR(
    id ? [API_BASE, 'seats', id] : null,
    async () => {
      const map = await getSeatMap(id!)
      syncClock(map.asOf)
      return map
    },
    {
      shouldRetryOnError: false,
      revalidateOnFocus: true,
      refreshInterval: 15_000,
      refreshWhenHidden: false,
      refreshWhenOffline: false,
    },
  )
export const useHold = (account: DemoAccount | null, id?: string) =>
  useSWR(
    account && id ? [API_BASE, 'hold', account.id, id] : null,
    () => getHold(account!, id!),
    { shouldRetryOnError: false, revalidateOnFocus: true },
  )
export const useBooking = (account: DemoAccount | null, id?: string) =>
  useSWR(
    account && id ? [API_BASE, 'booking', account.id, id] : null,
    () => getBooking(account!, id!),
    { shouldRetryOnError: false },
  )
export const useBookings = (
  account: DemoAccount | null,
  page: number,
  size: number,
) =>
  useSWR(
    account ? [API_BASE, 'bookings', account.id, page, size] : null,
    () => listBookings(account!, { page, size }),
    { shouldRetryOnError: false },
  )
export const useOrganiserSummary = (account: DemoAccount | null) =>
  useSWR(
    account?.role === 'ORGANISER' ? [API_BASE, 'organiser', account.id] : null,
    () => getOrganiserSummary(account!),
    { shouldRetryOnError: false },
  )
export const useBookingByHold = (
  account: DemoAccount | null,
  holdId: string,
  enabled: boolean,
) =>
  useSWR(
    account && enabled
      ? [API_BASE, 'booking-by-hold', account.id, holdId]
      : null,
    () => findBookingByHold(account!, holdId),
    { shouldRetryOnError: false },
  )
