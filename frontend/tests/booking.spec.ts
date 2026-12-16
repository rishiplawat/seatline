import {
  test,
  expect,
  type Page,
  type Browser,
  type Route,
  firefox,
  webkit,
} from '@playwright/test'
import pg from 'pg'

const EVENT = '10000000-0000-0000-0000-000000000004'
const AURORA = '10000000-0000-0000-0000-000000000001'
const API = process.env.E2E_API_URL
const DB = process.env.E2E_DATABASE_URL
if (!API || !DB)
  throw new Error(
    'E2E requires explicitly isolated E2E_API_URL and E2E_DATABASE_URL. Use compose.e2e.yaml.',
  )
const token = (id: string) => `demo-${id}-token`
const errors = new WeakMap<Page, string[]>()
const networkNotes = new WeakMap<Page, string[]>()
const unexpected = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const sql = new pg.Client({ connectionString: DB })
  await sql.connect()
  try {
    const result = await sql.query('select current_database() name')
    if (result.rows[0].name !== 'seatline_e2e')
      throw new Error('Refusing to reset a non-E2E database')
    await sql.query(
      'truncate booking_refund,booking,allocation,hold_seat,seat_hold,idempotency',
    )
  } finally {
    await sql.end()
  }
  const issues: string[] = []
  errors.set(page, issues)
  page.on('pageerror', (e) => issues.push(e.message))
  const notes: string[] = [],
    failures: string[] = []
  networkNotes.set(page, notes)
  unexpected.set(page, failures)
  page.on('response', (response) => {
    if (response.status() >= 400) {
      const path = new URL(response.url()).pathname
      notes.push(`${response.status()} ${path}`)
      if (response.status() >= 500)
        failures.push(`${response.status()} ${path}`)
    }
  })
  page.on('requestfailed', (request) => {
    const message = request.failure()?.errorText ?? ''
    notes.push(`${message} ${new URL(request.url()).pathname}`)
    if (!/ABORTED|abort|cancel/i.test(message))
      failures.push(`${message} ${new URL(request.url()).pathname}`)
  })
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      !/Failed to load resource/.test(message.text())
    )
      issues.push(message.text())
  })
})
test.afterEach(async ({ page }, info) => {
  expect(errors.get(page) ?? []).toEqual([])
  await info.attach('network-observations', {
    body: JSON.stringify(networkNotes.get(page) ?? [], null, 2),
    contentType: 'application/json',
  })
  if (!info.title.includes('[transport]'))
    expect(unexpected.get(page) ?? []).toEqual([])
})
async function count(
  table: 'booking' | 'seat_hold' | 'allocation' | 'idempotency',
) {
  const sql = new pg.Client({ connectionString: DB })
  await sql.connect()
  try {
    return Number(
      (await sql.query(`select count(*) n from ${table}`)).rows[0].n,
    )
  } finally {
    await sql.end()
  }
}
async function artworkReady(page: Page) {
  await page.evaluate(async () => {
    for (const image of document.images) image.loading = 'eager'
    await document.fonts.ready
    await Promise.all(
      Array.from(document.images, (image) =>
        image.decode().catch(() => undefined),
      ),
    )
    await Promise.all(
      document
        .getAnimations()
        .filter(
          (animation) => animation.effect?.getTiming().iterations !== Infinity,
        )
        .map((animation) => animation.finished.catch(() => undefined)),
    )
  })
}
async function seats(page: Page, id = 'alice', event = EVENT) {
  await page.goto(`/events/${event}/seats`)
  await page.getByLabel('Demo account', { exact: true }).selectOption(id)
  await expect(
    page.getByRole('heading', { name: 'Choose your seats', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText('Reserving holds your seats briefly', { exact: false }),
  ).toBeVisible()
}
const seat = (page: Page, n = 1) =>
  page.getByRole('button', { name: new RegExp(`Studio, row A, seat ${n},`) })
async function reserve(page: Page, n = 1) {
  await seats(page)
  await seat(page, n).click()
  await page
    .getByRole('button', { name: 'Reserve 1 seat', exact: true })
    .click()
  await expect(page).toHaveURL(/\/holds\//)
  await expect(
    page.getByRole('button', {
      name: /^Pay £/,
      exact: true,
    }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Alice (demo)', exact: true }).click()
  return page.url().split('/').at(-1)!
}
async function bookingId(page: Page) {
  await expect(
    page.getByRole('heading', { name: 'You’re booked.', exact: true }),
  ).toBeVisible()
  return (await page.getByTestId('booking-id').textContent())!
}
async function contextPage(browser: Browser) {
  const context = await browser.newContext({ baseURL: 'http://localhost:5173' })
  return { context, page: await context.newPage() }
}

test('fresh-load links, direct URLs, refresh, keyboard, new tab, Back/Forward and filters', async ({
  page,
  context,
}) => {
  await page.goto('/')
  const detail = page.getByRole('link', { name: 'Event details', exact: true })
  await detail.click()
  await expect(page).toHaveURL(`/events/${AURORA}`)
  await expect(
    page
      .locator('main article')
      .getByRole('heading', { name: 'Aurora After Dark', exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(
    page
      .locator('main article')
      .getByRole('heading', { name: 'Aurora After Dark', exact: true }),
  ).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL('/')
  await page.goForward()
  await expect(page).toHaveURL(`/events/${AURORA}`)
  await page.getByRole('link', { name: 'All events', exact: true }).click()
  await detail.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(`/events/${AURORA}`)
  await page.goto('/')
  const popupPromise = context.waitForEvent('page')
  await detail.click({ modifiers: ['Control'] })
  const popup = await popupPromise
  await expect(popup).toHaveURL(`/events/${AURORA}`)
  await popup.close()
  await page.getByRole('button', { name: 'Classical', exact: true }).click()
  await expect(
    page
      .locator('#whats-on')
      .getByRole('link', { name: /Orbit Chamber Ensemble/ }),
  ).toBeVisible()
  await expect(
    page.locator('#whats-on').getByRole('link', { name: /Aurora After Dark/ }),
  ).toHaveCount(0)
  await page
    .getByLabel('City', { exact: true })
    .filter({ visible: true })
    .selectOption('Bristol')
  await page
    .getByRole('searchbox', { name: 'Search events' })
    .fill('no-such-event')
  await expect(
    page.getByRole('heading', { name: 'No events match those filters' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click()
  await expect(
    page.locator('#whats-on').getByRole('link', { name: /The Last Lantern/ }),
  ).toBeVisible()
})

test('keyboard selection is accessible, capped at eight, and never reserves by itself', async ({
  page,
}) => {
  await seats(page, 'alice', AURORA)
  const first = page.getByRole('button', { name: /Stalls, row A, seat 1,/ })
  await first.focus()
  await page.keyboard.press('ArrowRight')
  await expect(
    page.getByRole('button', { name: /Stalls, row A, seat 2,/ }),
  ).toBeFocused()
  await page.keyboard.press('Space')
  await expect(
    page.getByRole('button', { name: /Stalls, row A, seat 2,/ }),
  ).toHaveAttribute('aria-pressed', 'true')
  for (const n of [1, 3, 4, 5, 6, 7, 8])
    await page
      .getByRole('button', { name: new RegExp(`Stalls, row A, seat ${n},`) })
      .click()
  await page.getByRole('button', { name: /Stalls, row A, seat 9,/ }).click()
  await expect(
    page.getByText('You can select up to 8 seats per reservation.', {
      exact: true,
    }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Reserve 8 seats', exact: true }),
  ).toBeVisible()
  expect(await count('seat_hold')).toBe(0)
})

test('successful reservation, duplicate submission, checkout, confirmation and history use real API', async ({
  page,
  request,
}) => {
  await seats(page)
  await seat(page).click()
  await page
    .getByRole('button', { name: 'Reserve 1 seat', exact: true })
    .dblclick()
  await expect(page).toHaveURL(/\/holds\//)
  await expect(
    page.getByRole('button', {
      name: /^Pay £/,
      exact: true,
    }),
  ).toBeVisible()
  await artworkReady(page)
  await page.screenshot({ path: 'test-results/checkout.png', fullPage: true })
  await page.getByRole('button', { name: 'Alice (demo)', exact: true }).click()
  await page.getByRole('button', { name: /^Pay £/, exact: true }).dblclick()
  const id = await bookingId(page)
  await artworkReady(page)
  await page.screenshot({
    path: 'test-results/confirmation.png',
    fullPage: true,
  })
  const result = await request.get(`${API}/bookings/${id}`, {
    headers: { Authorization: `Bearer ${token('alice')}` },
  })
  expect(result.status()).toBe(200)
  expect((await result.json()).totalMinor).toBe(2500)
  expect(await count('booking')).toBe(1)
  expect(await count('seat_hold')).toBe(1)
  await page
    .locator('main')
    .getByRole('link', { name: 'My bookings', exact: true })
    .click()
  await expect(page.getByText(`Reference ${id}`, { exact: true })).toBeVisible()
})

test('independent Alice/Bob contexts overlap on the same seat with exactly one owner', async ({
  browser,
}) => {
  const a = await contextPage(browser),
    b = await contextPage(browser)
  try {
    await Promise.all([seats(a.page, 'alice'), seats(b.page, 'bob')])
    await Promise.all([seat(a.page).click(), seat(b.page).click()])
    let arrived = 0
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const barrier = async (route: Route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      arrived++
      if (arrived === 2) release()
      await gate
      await route.continue()
    }
    await a.page.route('**/api/v1/holds', barrier)
    await b.page.route('**/api/v1/holds', barrier)
    const responses = Promise.all([
      a.page.waitForResponse(
        (r) => r.url().endsWith('/holds') && r.request().method() === 'POST',
      ),
      b.page.waitForResponse(
        (r) => r.url().endsWith('/holds') && r.request().method() === 'POST',
      ),
    ])
    await Promise.all([
      a.page
        .getByRole('button', { name: 'Reserve 1 seat', exact: true })
        .click(),
      b.page
        .getByRole('button', { name: 'Reserve 1 seat', exact: true })
        .click(),
    ])
    const result = await responses
    expect(result.map((r) => r.status()).sort()).toEqual([201, 409])
    expect(arrived).toBe(2)
    expect(await count('seat_hold')).toBe(1)
    expect(await count('allocation')).toBe(1)
    const loser = result[0].status() === 409 ? a.page : b.page
    await expect(
      loser.getByRole('alert').filter({
        hasText: /couldn't reserve|couldn’t reserve|no seats|taken/i,
      }),
    ).toBeVisible()
  } finally {
    await a.context.close()
    await b.context.close()
  }
})

test('decline retains the hold; a deliberate success uses a new key and one booking', async ({
  page,
  request,
}) => {
  const hold = await reserve(page)
  const keys: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/simulated-checkout'))
      keys.push(r.headers()['idempotency-key'])
  })
  await page
    .getByLabel('Payment network', { exact: true })
    .selectOption('MASTERCARD')
  await page.getByRole('button', { name: /^Pay £/ }).click()
  await expect(
    page.getByRole('alert').filter({ hasText: /Payment declined/ }),
  ).toBeVisible()
  await expect(
    page.getByRole('alert').filter({ hasText: /doesn’t match Mastercard/ }),
  ).toBeVisible()
  const response = await request.get(`${API}/holds/${hold}`, {
    headers: { Authorization: `Bearer ${token('alice')}` },
  })
  expect((await response.json()).status).toBe('ACTIVE')
  expect(await count('booking')).toBe(0)
  await page.getByLabel('Payment network', { exact: true }).selectOption('VISA')
  await page.getByRole('button', { name: /^Pay £/, exact: true }).click()
  await bookingId(page)
  expect(keys).toHaveLength(2)
  expect(keys[0]).not.toBe(keys[1])
  expect(await count('booking')).toBe(1)
})

test('cancellation releases the owned seat and cannot turn into a booking', async ({
  page,
  request,
}) => {
  const hold = await reserve(page)
  await page
    .getByRole('button', { name: 'Cancel hold and release seats', exact: true })
    .click()
  await expect(
    page.getByRole('heading', {
      name: 'Your seats were released',
      exact: true,
    }),
  ).toBeVisible()
  expect(await count('allocation')).toBe(0)
  expect(await count('booking')).toBe(0)
  const result = await request.post(`${API}/holds/${hold}/simulated-checkout`, {
    headers: {
      Authorization: `Bearer ${token('alice')}`,
      'Idempotency-Key': crypto.randomUUID(),
    },
    data: { outcome: 'SUCCESS' },
  })
  expect(result.status()).toBe(409)
  await page.getByRole('link', { name: 'Choose seats again' }).click()
  await expect(seat(page)).toHaveAttribute('aria-label', /available/)
})

test('server-authoritative expiry is real elapsed time, including after reload', async ({
  page,
  request,
}) => {
  const id = await reserve(page)
  const headers = { Authorization: `Bearer ${token('alice')}` }
  const original = await (
    await request.get(`${API}/holds/${id}`, { headers })
  ).json()
  await page.reload()
  await expect(
    page.getByRole('button', {
      name: /^Pay £/,
      exact: true,
    }),
  ).toBeVisible()
  expect(
    (await (await request.get(`${API}/holds/${id}`, { headers })).json())
      .expiresAt,
  ).toBe(original.expiresAt)
  await expect(
    page.getByRole('heading', { name: 'This hold has expired', exact: true }),
  ).toBeVisible({ timeout: 37_000 })
  const result = await request.post(`${API}/holds/${id}/simulated-checkout`, {
    headers: { ...headers, 'Idempotency-Key': crypto.randomUUID() },
    data: { outcome: 'SUCCESS' },
  })
  expect(result.status()).toBe(410)
  expect(await count('booking')).toBe(0)
})

test('refresh and resume retain the same hold without another reservation', async ({
  page,
  request,
}) => {
  const id = await reserve(page)
  await page.reload()
  await expect(
    page.getByRole('button', {
      name: /^Pay £/,
      exact: true,
    }),
  ).toBeVisible()
  await page
    .getByRole('link', { name: 'Back to seat map', exact: true })
    .click()
  await page.getByRole('link', { name: 'Resume checkout', exact: true }).click()
  await expect(page).toHaveURL(`/holds/${id}`)
  expect(await count('seat_hold')).toBe(1)
})

test('[transport] lost reservation response recovers the persisted original intent after reload', async ({
  page,
}) => {
  await seats(page)
  await seat(page).click()
  let committed!: () => void
  const serverCommitted = new Promise<void>((r) => {
    committed = r
  })
  let holdId = ''
  let originalKey = ''
  await page.route('**/api/v1/holds', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    originalKey = route.request().headers()['idempotency-key']
    const saved = await page.evaluate(
      () =>
        Object.entries(localStorage).find(([k]) =>
          k.includes(':alice:reserve:'),
        )?.[1],
    )
    expect(JSON.parse(saved!).key).toBe(originalKey)
    const response = await route.fetch()
    holdId = (await response.json()).id
    committed()
    await route.abort('failed')
  })
  await page
    .getByRole('button', { name: 'Reserve 1 seat', exact: true })
    .click()
  await serverCommitted
  await page.unroute('**/api/v1/holds')
  const recoveredKeys: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/holds'))
      recoveredKeys.push(r.headers()['idempotency-key'])
  })
  await page.reload()
  await expect(page).toHaveURL(`/holds/${holdId}`)
  expect(recoveredKeys.length).toBeGreaterThan(0)
  expect(new Set(recoveredKeys)).toEqual(new Set([originalKey]))
  expect(await count('seat_hold')).toBe(1)
})

test('[transport] lost checkout responses recover one committed booking with the same key/outcome', async ({
  page,
}) => {
  await reserve(page)
  const keys: string[] = [],
    outcomes: string[] = []
  let committedId = ''
  await page.route('**/simulated-checkout', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    keys.push(route.request().headers()['idempotency-key'])
    outcomes.push(route.request().postDataJSON().outcome)
    const saved = await page.evaluate(
      () =>
        Object.entries(localStorage).find(([k]) =>
          k.includes(':alice:checkout:'),
        )?.[1],
    )
    expect(JSON.parse(saved!).key).toBe(keys[0])
    const response = await route.fetch()
    expect(response.status()).toBe(200)
    committedId = (await response.json()).id
    await route.abort('failed')
  })
  await page.getByRole('button', { name: /^Pay £/, exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Checking your booking', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Check original checkout', exact: true }),
  ).toBeEnabled({ timeout: 15_000 })
  expect(await count('booking')).toBe(1)
  await page.unroute('**/simulated-checkout')
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/simulated-checkout')) {
      keys.push(r.headers()['idempotency-key'])
      outcomes.push(r.postDataJSON().outcome)
    }
  })
  await page.reload()
  expect(await bookingId(page)).toBe(committedId)
  expect(new Set(keys).size).toBe(1)
  expect(new Set(outcomes)).toEqual(new Set(['SUCCESS']))
  expect(await count('booking')).toBe(1)
})

test('identity isolation drops delayed Alice history and enforces backend ownership and organiser roles', async ({
  page,
  request,
}) => {
  const hold = await reserve(page)
  await page.getByRole('button', { name: /^Pay £/, exact: true }).click()
  const id = await bookingId(page)
  let release!: () => void, arrived!: () => void
  const waiting = new Promise<void>((r) => {
      arrived = r
    }),
    gate = new Promise<void>((r) => {
      release = r
    })
  await page.route('**/bookings?page=*', async (route) => {
    if (
      route.request().headers().authorization !== `Bearer ${token('alice')}`
    ) {
      await route.continue()
      return
    }
    const response = await route.fetch()
    arrived()
    await gate
    await route.fulfill({ response })
  })
  await page
    .locator('main')
    .getByRole('link', { name: 'My bookings', exact: true })
    .click()
  await waiting
  await page.getByLabel('Demo account', { exact: true }).selectOption('bob')
  release()
  await expect(
    page.getByText('No bookings on this page yet.', { exact: true }),
  ).toBeVisible()
  await expect(page.getByText(`Reference ${id}`, { exact: true })).toHaveCount(
    0,
  )
  expect(
    (
      await request.get(`${API}/bookings/${id}`, {
        headers: { Authorization: `Bearer ${token('bob')}` },
      })
    ).status(),
  ).toBe(404)
  expect(
    (
      await request.get(`${API}/holds/${hold}`, {
        headers: { Authorization: `Bearer ${token('bob')}` },
      })
    ).status(),
  ).toBe(404)
  await page.goto('/organiser')
  await expect(
    page.getByRole('heading', { name: 'Organiser view only', exact: true }),
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Switch to Organiser', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'A view from backstage.', exact: true }),
  ).toBeVisible()
  expect(
    (
      await request.get(`${API}/organiser/summary`, {
        headers: { Authorization: `Bearer ${token('alice')}` },
      })
    ).status(),
  ).toBe(403)
  expect(
    (
      await request.post(`${API}/holds`, {
        headers: {
          Authorization: `Bearer ${token('organiser')}`,
          'Idempotency-Key': 'organiser-denied',
        },
        data: {
          eventId: EVENT,
          seatIds: ['20000000-0000-0000-0000-000000000002'],
        },
      })
    ).status(),
  ).toBe(403)
  await page.goto(`/holds/${hold}`)
  await expect(
    page.getByRole('heading', { name: 'Customer accounts only', exact: true }),
  ).toBeVisible()
})

test('mobile discovery, direct detail refresh, filter sheet and touch seat controls', async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: 'http://localhost:5173',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  try {
    await page.goto('/')
    await expect(
      page.getByRole('link', { name: 'Event details', exact: true }),
    ).toBeVisible()
    await expect(
      page.locator('#whats-on').getByRole('link', { name: /Contention Lab/ }),
    ).toBeVisible()
    await artworkReady(page)
    await page.screenshot({
      path: 'test-results/mobile-home.png',
      fullPage: true,
    })
    await page.getByRole('button', { name: 'Filters', exact: true }).click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Classical', exact: true })
      .click()
    await page
      .getByRole('dialog')
      .getByLabel('City', { exact: true })
      .selectOption('Bristol')
    await page
      .getByRole('button', { name: 'Show results', exact: true })
      .click()
    await page
      .locator('#whats-on')
      .getByRole('link', { name: /Orbit Chamber Ensemble/ })
      .click()
    await page.reload()
    await expect(
      page.getByRole('heading', {
        name: 'Orbit Chamber Ensemble',
        exact: true,
      }),
    ).toBeVisible()
    await page
      .getByRole('link', { name: 'Choose seats', exact: true })
      .filter({ visible: true })
      .first()
      .click()
    const target = page.getByRole('button', { name: /Stalls, row A, seat 1,/ })
    await target.click()
    await page.getByRole('button', { name: /1 seat selected/ }).click()
    await page
      .getByRole('button', { name: 'Continue as Alice', exact: true })
      .filter({ visible: true })
      .click()
    await expect(
      page.getByRole('button', { name: 'Reserve 1 seat', exact: true }),
    ).toBeEnabled()
    const bounds = await target.boundingBox()
    expect(bounds!.width).toBeGreaterThanOrEqual(24)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true)
    await page.screenshot({
      path: 'test-results/mobile-seats.png',
      fullPage: true,
    })
  } finally {
    await context.close()
  }
})

test('[transport] backend-unavailable state never invents catalogue or booking success', async ({
  page,
}) => {
  await page.route('**/api/v1/**', (route) => route.abort('failed'))
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'We couldn’t load events', exact: true }),
  ).toBeVisible()
  await expect(
    page.locator('#whats-on').getByRole('link', { name: /Aurora After Dark/ }),
  ).toHaveCount(0)
  expect(await count('booking')).toBe(0)
})

test('storage failure blocks submission before any reservation POST', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith('seatline.client.'))
        throw new DOMException('Storage disabled', 'QuotaExceededError')
      set.call(this, k, v)
    }
  })
  let writes = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/holds') && r.method() === 'POST') writes++
  })
  await seats(page)
  await seat(page).click()
  await page
    .getByRole('button', { name: 'Reserve 1 seat', exact: true })
    .click()
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: /Safe booking needs intact browser storage/ })
      .filter({ visible: true }),
  ).toBeVisible()
  expect(writes).toBe(0)
  expect(await count('seat_hold')).toBe(0)
})

test('two tabs of one identity coalesce checkout through the same durable receipt', async ({
  page,
  context,
}) => {
  const hold = await reserve(page)
  const other = await context.newPage()
  await other.goto(`/holds/${hold}`)
  await expect(
    other.getByRole('button', {
      name: /^Pay £/,
      exact: true,
    }),
  ).toBeVisible()
  let release!: () => void, arrived!: () => void
  const waiting = new Promise<void>((r) => {
      arrived = r
    }),
    gate = new Promise<void>((r) => {
      release = r
    })
  const keys: string[] = []
  for (const tab of [page, other])
    tab.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/simulated-checkout'))
        keys.push(r.headers()['idempotency-key'])
    })
  await page.route('**/simulated-checkout', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    arrived()
    await gate
    await route.continue()
  })
  await page.getByRole('button', { name: /^Pay £/, exact: true }).click()
  await waiting
  // The other tab observes the persisted intent and offers recovery, not another payment.
  await other
    .getByRole('button', { name: 'Check original checkout', exact: true })
    .click()
  release()
  const ids = await Promise.all([bookingId(page), bookingId(other)])
  expect(ids[0]).toBe(ids[1])
  expect(keys).toHaveLength(1)
  expect(await count('booking')).toBe(1)
  await other.close()
})

test('a delayed /me response cannot replace the newly selected identity', async ({
  page,
  request,
}) => {
  await page.goto(`/events/${EVENT}/seats`)
  let release!: () => void, arrived!: () => void
  const waiting = new Promise<void>((r) => {
      arrived = r
    }),
    gate = new Promise<void>((r) => {
      release = r
    })
  await page.route('**/api/v1/me', async (route) => {
    if (
      route.request().headers().authorization !== `Bearer ${token('alice')}`
    ) {
      await route.continue()
      return
    }
    const response = await route.fetch()
    arrived()
    await gate
    await route.fulfill({ response }).catch(() => undefined) // Alice's fetch is deliberately aborted on switch.
  })
  await page.getByLabel('Demo account', { exact: true }).selectOption('alice')
  await waiting
  await page.getByLabel('Demo account', { exact: true }).selectOption('bob')
  release()
  await expect(
    page.getByText('Reserving holds your seats briefly', { exact: false }),
  ).toBeVisible()
  await seat(page).click()
  await page
    .getByRole('button', { name: 'Reserve 1 seat', exact: true })
    .click()
  await expect(page).toHaveURL(/\/holds\//)
  const hold = page.url().split('/').at(-1)!
  expect(
    (
      await request.get(`${API}/holds/${hold}`, {
        headers: { Authorization: `Bearer ${token('bob')}` },
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await request.get(`${API}/holds/${hold}`, {
        headers: { Authorization: `Bearer ${token('alice')}` },
      })
    ).status(),
  ).toBe(404)
})

test('pending actions and demo identity from a different API base are ignored', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const otherBase = encodeURIComponent(
      'https://other-seatline.example/api/v1',
    )
    localStorage.setItem(`seatline.account.v1:${otherBase}`, 'organiser')
    localStorage.setItem(
      `seatline.client.v2:${otherBase}:alice:reserve:`,
      JSON.stringify({
        key: 'foreign-reservation-key',
        eventId: 'not-this-environment',
        seatIds: ['foreign-seat'],
      }),
    )
    localStorage.setItem(
      `seatline.client.v2:${otherBase}:alice:checkout:foreign-hold`,
      JSON.stringify({
        key: 'foreign-checkout-key',
        holdId: 'foreign-hold',
        outcome: 'SUCCESS',
      }),
    )
  })
  const keys: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/holds'))
      keys.push(r.headers()['idempotency-key'])
  })
  await reserve(page)
  expect(keys).toHaveLength(1)
  expect(keys[0]).not.toBe('foreign-reservation-key')
  expect(await count('seat_hold')).toBe(1)
})

test('[transport] stalled reservation offers explicit original-key recovery without selected seats', async ({
  page,
}) => {
  await seats(page)
  await seat(page).click()
  let original = ''
  let attempts = 0
  const keys: string[] = []
  await page.route('**/api/v1/holds', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    keys.push(route.request().headers()['idempotency-key'])
    attempts++
    const response = await route.fetch()
    original = (await response.json()).id
    await route.abort('failed')
  })
  await page
    .getByRole('button', { name: 'Reserve 1 seat', exact: true })
    .click()
  await expect(
    page.getByRole('button', {
      name: 'Check original reservation',
      exact: true,
    }),
  ).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole('button', {
      name: 'Check original reservation',
      exact: true,
    }),
  ).toBeVisible({ timeout: 10_000 })
  await expect
    .poll(() => attempts, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(6)
  expect(attempts).toBeGreaterThanOrEqual(6)
  await page.unroute('**/api/v1/holds')
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/holds'))
      keys.push(r.headers()['idempotency-key'])
  })
  await page
    .getByRole('button', { name: 'Check original reservation', exact: true })
    .click()
  await expect(page).toHaveURL(`/holds/${original}`)
  expect(new Set(keys).size).toBe(1)
  expect(await count('seat_hold')).toBe(1)
})

test('desktop approved visual composition renders with real event artwork and no overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await expect(
    page.getByText('Demo - fictional events and simulated payments', {
      exact: true,
    }),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Event details', exact: true }),
  ).toBeVisible()
  await expect(
    page.locator('#whats-on').getByRole('link', { name: /Contention Lab/ }),
  ).toBeVisible()
  await artworkReady(page)
  await expect(page.locator('main')).not.toContainText(
    /fictional|simulat|\u2014/i,
  )
  await expect(
    page.getByAltText(/Musicians on a low stage/).first(),
  ).toBeVisible()
  await page.screenshot({
    path: 'test-results/desktop-home.png',
    fullPage: true,
  })
  await page.getByRole('link', { name: 'Event details', exact: true }).click()
  await expect(page).toHaveURL(`/events/${AURORA}`)
  await expect(
    page
      .locator('main article')
      .getByRole('heading', { name: 'Aurora After Dark', exact: true }),
  ).toBeVisible()
  await artworkReady(page)
  await page.screenshot({
    path: 'test-results/desktop-detail.png',
    fullPage: true,
  })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true)
})

test('card form validates inline, quick-fills every profile, and sends no card fields to the server or storage', async ({
  page,
}) => {
  await reserve(page)
  const posts: unknown[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/simulated-checkout'))
      posts.push(r.postDataJSON())
  })
  for (const label of [
    'Name on card',
    'Card number',
    'Expiry date',
    'Security code (CVV)',
  ])
    await page.getByLabel(label, { exact: true }).fill('')
  await page.getByRole('button', { name: /^Pay £/ }).click()
  await expect(
    page.getByText('Enter the name on the card.', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText('Enter a valid card number.', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText('Use MM/YY, for example 12/30.', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText('Enter the 3-digit security code.', { exact: true }),
  ).toBeVisible()
  expect(posts).toEqual([])
  await page.getByRole('button', { name: 'Alice (demo)', exact: true }).click()
  await page.getByLabel('Card number', { exact: true }).fill('42424242')
  await page.getByLabel('Expiry date', { exact: true }).fill('12/20')
  await page.getByLabel('Security code (CVV)', { exact: true }).fill('12')
  await page.getByRole('button', { name: /^Pay £/ }).click()
  await expect(
    page.getByText('This card has expired.', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText('Enter a valid card number.', { exact: true }),
  ).toBeVisible()
  expect(posts).toEqual([])
  await expect(
    page.getByRole('button', { name: 'Bob (demo)', exact: true }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Organiser (demo)', exact: true }),
  ).toHaveCount(0)
  for (const [profile, network, number] of [
    ['Alice', 'VISA', '4242 4242 4242 4242'],
    ['Guest', 'MASTERCARD', '2223 0031 2200 3222'],
  ]) {
    await page
      .getByRole('button', { name: `${profile} (demo)`, exact: true })
      .click()
    await expect(page.getByLabel('Card number', { exact: true })).toHaveValue(
      number,
    )
    await expect(
      page.getByLabel('Payment network', { exact: true }),
    ).toHaveValue(network)
  }
  await expect(page.getByLabel('Demo account', { exact: true })).toHaveValue(
    'alice',
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Alice (demo)', exact: true }).click()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true)
  await page.screenshot({
    path: 'test-results/payment-form-mobile.png',
    fullPage: true,
  })
  await page.getByRole('button', { name: /^Pay £/ }).click()
  await bookingId(page)
  expect(posts).toEqual([{ outcome: 'SUCCESS' }])
  const saved = await page.evaluate(() =>
    JSON.stringify(Object.entries(localStorage)),
  )
  for (const pan of [
    '4242424242424242',
    '4242 4242 4242 4242',
    '5555555555554444',
    '378282246310005',
  ])
    expect(saved).not.toContain(pan)
  expect(await count('booking')).toBe(1)
})

test('autofill follows the selected identity, and organiser refund confirmation releases seats with durable history', async ({
  page,
  request,
}) => {
  await reserve(page)
  await page.getByRole('button', { name: /^Pay £/ }).click()
  const id = await bookingId(page)
  const alice = { Authorization: `Bearer ${token('alice')}` },
    org = { Authorization: `Bearer ${token('organiser')}` }
  expect(
    (
      await request.post(`${API}/organiser/bookings/${id}/refund`, {
        headers: alice,
      })
    ).status(),
  ).toBe(403)
  expect(
    (await request.post(`${API}/organiser/bookings/${id}/refund`)).status(),
  ).toBe(401)
  expect(
    (
      await request.get(`${API}/organiser/bookings?page=0&size=51`, {
        headers: org,
      })
    ).status(),
  ).toBe(400)
  await page
    .getByLabel('Demo account', { exact: true })
    .selectOption('organiser')
  await page.goto('/organiser')
  await page
    .getByRole('button', { name: 'Remove reservation', exact: true })
    .click()
  const dialog = page.getByRole('dialog', {
    name: 'Cancel and refund booking?',
  })
  await expect(dialog).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Keep booking', exact: true }),
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Remove reservation', exact: true }),
  ).toBeFocused()
  expect(
    (
      await (
        await request.get(`${API}/bookings/${id}`, { headers: alice })
      ).json()
    ).status,
  ).toBe('CONFIRMED')
  await page.setViewportSize({ width: 390, height: 844 })
  await page
    .getByRole('button', { name: 'Remove reservation', exact: true })
    .click()
  await page.screenshot({
    path: 'test-results/refund-dialog-mobile.png',
    fullPage: true,
  })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true)
  await dialog
    .getByRole('button', { name: 'Confirm refund', exact: true })
    .dblclick()
  await expect(
    page.getByRole('status').filter({ hasText: /Refund complete/ }),
  ).toBeVisible()
  const first = await (
    await request.post(`${API}/organiser/bookings/${id}/refund`, {
      headers: org,
    })
  ).json()
  const second = await (
    await request.post(`${API}/organiser/bookings/${id}/refund`, {
      headers: org,
    })
  ).json()
  expect(second).toEqual(first)
  expect(first.amountMinor).toBe(2500)
  const map = await (await request.get(`${API}/events/${EVENT}/seats`)).json()
  expect(
    map.seats.find((s: { label: string }) => s.label === '1').availability,
  ).toBe('AVAILABLE')
  await page.getByLabel('Demo account', { exact: true }).selectOption('alice')
  await page.goto(`/bookings/${id}`)
  await expect(
    page.getByRole('heading', { name: 'Booking cancelled.', exact: true }),
  ).toBeVisible()
  await page.goto('/bookings')
  await expect(
    page.getByText('Cancelled - refunded', { exact: true }),
  ).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await seats(page, 'bob')
  await seat(page).click()
  await page
    .getByRole('button', { name: 'Reserve 1 seat', exact: true })
    .click()
  await expect(
    page.getByRole('button', { name: 'Bob (demo)', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Guest (demo)', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Alice (demo)', exact: true }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Bob (demo)', exact: true }).click()
  await page.getByRole('button', { name: /^Pay £/ }).click()
  await bookingId(page)
  // An old refund retry must not release Bob's new allocation.
  await request.post(`${API}/organiser/bookings/${id}/refund`, { headers: org })
  const current = await (
    await request.get(`${API}/events/${EVENT}/seats`)
  ).json()
  expect(
    current.seats.find((s: { label: string }) => s.label === '1').availability,
  ).toBe('BOOKED')
})

for (const [name, engine] of [
  ['Firefox', firefox],
  ['WebKit', webkit],
] as const) {
  test(`${name} representative discovery, direct refresh, keyboard selection and booking`, async () => {
    const browser = await engine.launch()
    const context = await browser.newContext({
      baseURL: 'http://localhost:5173',
    })
    const page = await context.newPage(),
      issues: string[] = []
    page.on('pageerror', (e) => issues.push(e.message))
    try {
      await page.goto('/')
      await page
        .getByRole('link', { name: 'Event details', exact: true })
        .click()
      await expect(page).toHaveURL(`/events/${AURORA}`)
      await page.reload()
      await expect(
        page
          .locator('main article')
          .getByRole('heading', { name: 'Aurora After Dark', exact: true }),
      ).toBeVisible()
      await seats(page)
      await seat(page).focus()
      await page.keyboard.press('Enter')
      await page
        .getByRole('button', { name: 'Reserve 1 seat', exact: true })
        .click()
      await page
        .getByRole('button', { name: 'Alice (demo)', exact: true })
        .click()
      await page.getByRole('button', { name: /^Pay £/ }).click()
      await bookingId(page)
      await page.screenshot({
        path: `test-results/${name.toLowerCase()}-confirmation.png`,
        fullPage: true,
      })
      expect(issues).toEqual([])
    } finally {
      await context.close()
      await browser.close()
    }
  })
}

test('[transport] lost refund response can be checked again without another refund', async ({
  page,
  request,
}) => {
  await reserve(page)
  await page.getByRole('button', { name: /^Pay £/ }).click()
  const id = await bookingId(page)
  await page
    .getByLabel('Demo account', { exact: true })
    .selectOption('organiser')
  await page.goto('/organiser')
  await page
    .getByRole('button', { name: 'Remove reservation', exact: true })
    .click()
  let receipt = ''
  await page.route(`**/organiser/bookings/${id}/refund`, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    const response = await route.fetch()
    receipt = (await response.json()).id
    await route.abort('failed')
  })
  const dialog = page.getByRole('dialog', {
    name: 'Cancel and refund booking?',
  })
  await dialog
    .getByRole('button', { name: 'Confirm refund', exact: true })
    .click()
  await expect(dialog.getByRole('alert')).toContainText('result is uncertain')
  await page.unroute(`**/organiser/bookings/${id}/refund`)
  await dialog
    .getByRole('button', { name: 'Check refund', exact: true })
    .click()
  await expect(
    page.getByRole('status').filter({ hasText: /Refund complete/ }),
  ).toBeVisible()
  const replay = await (
    await request.post(`${API}/organiser/bookings/${id}/refund`, {
      headers: { Authorization: `Bearer ${token('organiser')}` },
    })
  ).json()
  expect(replay.id).toBe(receipt)
  const status = await (
    await request.get(`${API}/bookings/${id}`, {
      headers: { Authorization: `Bearer ${token('alice')}` },
    })
  ).json()
  expect(status.status).toBe('REFUNDED')
})

test('[transport] complete wrong card digits decline through the backend and recover the original reason after reload', async ({
  page,
  request,
}) => {
  const hold = await reserve(page)
  await page.getByLabel('Card number', { exact: true }).fill('4242424242424241')
  await page.getByLabel('Card number', { exact: true }).blur()
  await expect(
    page.getByText('Enter a valid card number.', { exact: true }),
  ).toHaveCount(0)
  const keys: string[] = []
  await page.route('**/simulated-checkout', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    keys.push(route.request().headers()['idempotency-key'])
    expect(route.request().postDataJSON()).toEqual({ outcome: 'DECLINE' })
    const response = await route.fetch()
    expect(response.status()).toBe(402)
    await route.abort('failed')
  })
  await page.getByRole('button', { name: /^Pay £/ }).click()
  await expect(
    page.getByRole('button', { name: 'Check original checkout', exact: true }),
  ).toBeEnabled({ timeout: 15_000 })
  await page.unroute('**/simulated-checkout')
  const result = page.waitForResponse(
    (r) =>
      r.url().includes('/simulated-checkout') &&
      r.request().method() === 'POST',
  )
  await page.reload()
  const replay = await result
  expect(replay.status()).toBe(402)
  expect(replay.request().headers()['idempotency-key']).toBe(keys[0])
  expect(replay.headers()['idempotency-replayed']).toBe('true')
  await expect(
    page.getByRole('heading', { name: 'Payment declined', exact: true }),
  ).toBeVisible()
  await expect(page.getByText(/digits are incorrect/)).toBeVisible()
  await expect(
    page.getByText(`Request ID: ${replay.headers()['x-request-id']}`, {
      exact: true,
    }),
  ).toBeVisible()
  expect(
    (
      await (
        await request.get(`${API}/holds/${hold}`, {
          headers: { Authorization: `Bearer ${token('alice')}` },
        })
      ).json()
    ).status,
  ).toBe('ACTIVE')
  expect(await count('booking')).toBe(0)
  await page.getByRole('button', { name: 'Alice (demo)', exact: true }).click()
  const success = page.waitForResponse(
    (r) =>
      r.url().includes('/simulated-checkout') &&
      r.request().method() === 'POST',
  )
  await page.getByRole('button', { name: /^Pay £/ }).click()
  const confirmed = await success
  expect(confirmed.request().headers()['idempotency-key']).not.toBe(keys[0])
  await bookingId(page)
  expect(await count('booking')).toBe(1)
})

test('availability refreshes from the server while the seat map stays open', async ({
  page,
}) => {
  await page.clock.install()
  await seats(page)
  const response = page.waitForResponse(
    (r) =>
      r.request().method() === 'GET' &&
      r.url().endsWith(`/events/${EVENT}/seats`),
  )
  await page.clock.fastForward(16_000)
  const map = await (await response).json()
  expect(map.eventId).toBe(EVENT)
  expect(Number.isFinite(Date.parse(map.asOf))).toBe(true)
  await expect(page.getByText(/Availability updated/)).toBeVisible()
  expect(await count('seat_hold')).toBe(0)
})
