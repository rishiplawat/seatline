import type {
  ApiBooking,
  ApiRefund,
  ApiErrorBody,
  ApiEvent,
  ApiHold,
  ApiOrganiserSummary,
  ApiPage,
  ApiResult,
  ApiSeatMap,
  CheckoutOutcome,
  DemoAccount,
  EventQuery,
} from './types'
import { BROWSER_DEMO } from './runtime'

export const API_BASE = BROWSER_DEMO
  ? `browser-local:v1:${location.origin}${import.meta.env.BASE_URL}`
  : (
      import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080/api/v1'
    ).replace(/\/$/, '')
const timeoutMs = 12_000

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly details: ApiErrorBody,
  ) {
    super(details.message)
  }
  get code() {
    return this.details.code
  }
  get requestId() {
    return this.details.requestId
  }
  get isUncertain() {
    return this.status === 0 || this.status >= 500
  }
}

async function request<T>(
  path: string,
  options: {
    method?: string
    account?: DemoAccount | null
    body?: unknown
    key?: string
    signal?: AbortSignal
  } = {},
): Promise<ApiResult<T>> {
  const requestId = crypto.randomUUID()
  const controller = new AbortController()
  const abort = () => controller.abort()
  options.signal?.addEventListener('abort', abort, { once: true })
  if (options.signal?.aborted) controller.abort()
  const timer = setTimeout(abort, timeoutMs)
  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Request-ID': requestId,
    }
    if (options.account)
      headers.Authorization = `Bearer ${options.account.token}`
    if (options.body !== undefined) headers['Content-Type'] = 'application/json'
    if (options.key) headers['Idempotency-Key'] = options.key
    // Keep this build-time expression here so Rollup removes the unused transport.
    const response =
      import.meta.env.MODE === 'browser-demo'
        ? await (
            await import('./browser-demo/api')
          ).browserRequest(path, {
            ...options,
            signal: controller.signal,
            requestId,
          })
        : await fetch(`${API_BASE}${path}`, {
            method: options.method || 'GET',
            headers,
            body:
              options.body === undefined
                ? undefined
                : JSON.stringify(options.body),
            signal: controller.signal,
            cache: 'no-store',
            credentials: 'omit',
          })
    const correlation = response.headers.get('X-Request-ID') || requestId
    let data: unknown
    try {
      data = await response.json()
    } catch {
      throw new ApiError(502, {
        code: 'INVALID_RESPONSE',
        message:
          'The server returned an unreadable response. The operation may still have completed.',
        requestId: correlation,
      })
    }
    if (!response.ok) {
      const error = data as Partial<ApiErrorBody> | null
      throw new ApiError(response.status, {
        code: error?.code || 'HTTP_ERROR',
        message:
          error?.message || `The backend returned HTTP ${response.status}.`,
        requestId: correlation,
      })
    }
    return {
      data: data as T,
      replayed: response.headers.get('Idempotency-Replayed') === 'true',
      requestId: correlation,
    }
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(0, {
      code: 'NETWORK_UNCERTAIN',
      message:
        'The backend could not be reached or the request timed out. A submitted operation may still have completed.',
      requestId,
    })
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', abort)
  }
}

const pathId = (id: string) => encodeURIComponent(id)
export const listEvents = async (query: EventQuery = {}) => {
  const params = new URLSearchParams()
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params.set(key, String(value))
  })
  return (await request<ApiPage<ApiEvent>>(`/events?${params}`)).data
}
export const getEvent = async (id: string) =>
  (await request<ApiEvent>(`/events/${pathId(id)}`)).data
export const getSeatMap = async (id: string) =>
  (await request<ApiSeatMap>(`/events/${pathId(id)}/seats`)).data
export const getHold = async (account: DemoAccount, id: string) =>
  (await request<ApiHold>(`/holds/${pathId(id)}`, { account })).data
export const cancelHold = async (account: DemoAccount, id: string) =>
  (
    await request<ApiHold>(`/holds/${pathId(id)}`, {
      account,
      method: 'DELETE',
    })
  ).data
export const getBooking = async (account: DemoAccount, id: string) =>
  (await request<ApiBooking>(`/bookings/${pathId(id)}`, { account })).data
export const listBookings = async (
  account: DemoAccount,
  { page = 0, size = 20 } = {},
) =>
  (
    await request<ApiPage<ApiBooking>>(`/bookings?page=${page}&size=${size}`, {
      account,
    })
  ).data
export const getOrganiserSummary = async (account: DemoAccount) =>
  (await request<ApiOrganiserSummary>('/organiser/summary', { account })).data
export const getIdentity = async (account: DemoAccount, signal: AbortSignal) =>
  (
    await request<{ id: string; role: string; mode: string }>('/me', {
      account,
      signal,
    })
  ).data

function validateWrite<T extends ApiHold | ApiBooking>(
  result: ApiResult<T>,
): ApiResult<T> {
  const d = result.data
  if (
    !d ||
    typeof d.id !== 'string' ||
    typeof d.eventId !== 'string' ||
    !Array.isArray(d.seats) ||
    !Number.isSafeInteger(d.totalMinor) ||
    typeof d.currency !== 'string' ||
    ('holdId' in d
      ? typeof d.holdId !== 'string' ||
        !Number.isFinite(Date.parse(d.confirmedAt))
      : !['ACTIVE', 'EXPIRED', 'CANCELLED', 'CONFIRMED', 'REFUNDED'].includes(
          d.status,
        ) || !Number.isFinite(Date.parse(d.expiresAt)))
  ) {
    throw new ApiError(502, {
      code: 'INVALID_RESPONSE',
      message:
        'The operation response was incomplete. Recover using the same request.',
      requestId: result.requestId,
    })
  }
  return result
}
export const createHold = async (
  account: DemoAccount,
  body: { eventId: string; seatIds: string[] },
  key: string,
) =>
  validateWrite(
    await request<ApiHold>('/holds', { method: 'POST', account, body, key }),
  )
export const simulatedCheckout = async (
  account: DemoAccount,
  holdId: string,
  outcome: CheckoutOutcome,
  key: string,
) =>
  validateWrite(
    await request<ApiBooking>(`/holds/${pathId(holdId)}/simulated-checkout`, {
      method: 'POST',
      account,
      body: { outcome },
      key,
    }),
  )

// The backend has no lookup-by-hold route: walk the customer's real paginated history.
export async function findBookingByHold(account: DemoAccount, holdId: string) {
  for (let page = 0; page <= 10000; page++) {
    const result = await listBookings(account, { page, size: 50 })
    const booking = result.items.find((b) => b.holdId === holdId)
    if (booking) return booking
    if ((page + 1) * result.size >= result.total) return null
  }
  return null
}

export const listOrganiserBookings = async (
  account: DemoAccount,
  page: number,
) =>
  (
    await request<ApiPage<ApiBooking>>(
      `/organiser/bookings?page=${page}&size=10`,
      { account },
    )
  ).data
export const refundBooking = async (account: DemoAccount, id: string) =>
  (
    await request<ApiRefund>(`/organiser/bookings/${pathId(id)}/refund`, {
      account,
      method: 'POST',
    })
  ).data
