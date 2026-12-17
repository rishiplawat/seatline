import { test, expect, type Page } from '@playwright/test'

const ROOT = 'http://127.0.0.1:4173/seatline/'
const EVENT = '10000000-0000-0000-0000-000000000004'
const AURORA = '10000000-0000-0000-0000-000000000001'
const localDB = 'seatline-browser-demo-v1:/seatline/'
const issues = new WeakMap<Page, string[]>()

test.beforeEach(async ({ page }) => {
  const errors: string[] = []
  issues.set(page, errors)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  page.on('requestfailed', (r) => {
    // Navigating away legitimately cancels unfinished artwork requests. Broken
    // responses, decode failures and every unexpected API/origin still fail.
    const failure = r.failure()?.errorText ?? ''
    if (!/ERR_ABORTED|NS_BINDING_ABORTED|cancelled|canceled/i.test(failure))
      errors.push(`Failed: ${r.url()} ${failure}`)
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`)
  })
  await page.route('**/*', async (route) => {
    const url = route.request().url()
    if (!url.startsWith(ROOT) || /\/api\/v1\//.test(url)) {
      errors.push(`Unexpected external/backend request: ${url}`)
      return route.abort()
    }
    await route.continue()
  })
})
test.afterEach(async ({ page }) => expect(issues.get(page)).toEqual([]))

async function stored(page: Page) {
  return page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(name, 1)
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    const state = await new Promise<any>((resolve, reject) => {
      const r = db.transaction('state').objectStore('state').get('inventory')
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    db.close()
    return state
  }, localDB)
}
const seat = (page: Page, n = 1) =>
  page.getByRole('button', { name: new RegExp(`Studio, row A, seat ${n},`) })
async function reserve(page: Page, n = 1) {
  await page.goto(`${ROOT}#/events/${EVENT}/seats`)
  await page.getByLabel('Demo account', { exact: true }).selectOption('alice')
  await seat(page, n).click()
  await page
    .getByRole('button', { name: 'Reserve 1 seat', exact: true })
    .click()
  await expect(page).toHaveURL(/#\/holds\//)
  await expect(
    page.getByRole('heading', { name: 'Payment details', exact: true }),
  ).toBeVisible()
  return page.url()
}
async function pay(page: Page) {
  await page.getByRole('button', { name: 'Alice (demo)', exact: true }).click()
  await page.getByRole('button', { name: /^Pay £/ }).click()
  await expect(page).toHaveURL(/#\/bookings\//)
  await expect(page.getByTestId('booking-id')).toBeVisible()
  return (await page.getByTestId('booking-id').innerText()).trim()
}

test('production subpath navigation, refresh, history, keyboard, filters, artwork and mobile', async ({
  page,
  context,
}, info) => {
  await page.goto(ROOT)
  await expect(
    page.getByText(
      'Demo - fictional events and simulated payments. Bookings stay in this browser.',
      { exact: true },
    ),
  ).toHaveCount(1)
  const details = page.getByRole('link', { name: 'Event details', exact: true })
  await details.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(`${ROOT}#/events/${AURORA}`)
  await page.reload()
  await expect(
    page
      .locator('main')
      .getByRole('heading', { name: 'Aurora After Dark', exact: true }),
  ).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(ROOT)
  await page.goForward()
  await expect(page).toHaveURL(`${ROOT}#/events/${AURORA}`)
  await page.getByRole('link', { name: 'All events', exact: true }).click()
  const popupPromise = context.waitForEvent('page')
  await details.click({ modifiers: ['Control'] })
  const popup = await popupPromise
  await expect(popup).toHaveURL(`${ROOT}#/events/${AURORA}`)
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
    .getByRole('searchbox', { name: 'Search events' })
    .fill('not-an-event')
  await expect(
    page.getByRole('heading', { name: 'No events match those filters' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click()
  await expect(page.locator('#whats-on').getByRole('link')).toHaveCount(4)
  await page.evaluate(async () => {
    for (const image of document.images) image.loading = 'eager'
    await Promise.all([...document.images].map((image) => image.decode()))
    await document.fonts.ready
  })
  expect(
    await page
      .locator('img')
      .evaluateAll((images: HTMLImageElement[]) =>
        images.every(
          (i) => i.naturalWidth > 0 && i.src.includes('/seatline/artwork/'),
        ),
      ),
  ).toBe(true)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: info.outputPath('discovery-desktop.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: info.outputPath('discovery-mobile.png'),
    fullPage: true,
    animations: 'disabled',
  })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
  await page.goto(`${ROOT}#/events/${EVENT}/seats`)
  await seat(page).focus()
  await page.keyboard.press('ArrowRight')
  await expect(seat(page, 2)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(seat(page, 2)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('Demo account', { exact: true })).toHaveValue('')
  await page.screenshot({
    path: info.outputPath('seats-mobile.png'),
    fullPage: true,
  })
})

test('decline, successful retry, persisted history, refund dialog and safe seat release', async ({
  page,
}, info) => {
  const holdURL = await reserve(page)
  await page.getByRole('button', { name: 'Alice (demo)', exact: true }).click()
  await page
    .getByLabel('Card number', { exact: true })
    .fill('4242 4242 4242 4241')
  await page.getByRole('button', { name: /^Pay £/ }).click()
  await expect(
    page.getByText('Payment declined', { exact: true }),
  ).toBeVisible()
  await expect(page.getByText(/Request ID:/)).toBeVisible()
  expect((await stored(page)).bookings).toHaveLength(0)
  await page.screenshot({
    path: info.outputPath('decline.png'),
    fullPage: true,
  })
  await page.reload()
  await expect(page.getByLabel('Card number', { exact: true })).toHaveValue('')
  const id = await pay(page)
  const data = await stored(page)
  expect(data.bookings).toHaveLength(1)
  expect(data.holds[0].status).toBe('CONFIRMED')
  const persisted =
    JSON.stringify(data) +
    (await page.evaluate(() => JSON.stringify(localStorage)))
  expect(persisted).not.toMatch(/4242|Alice Morgan|cvv|cardNumber/)
  await page.reload()
  await expect(page.getByTestId('booking-id')).toHaveText(id)
  await page.goto(holdURL)
  await expect(page).toHaveURL(new RegExp(`#\/bookings\/${id}$`))
  await page.goto(`${ROOT}#/bookings`)
  await expect(page.getByText(`Reference ${id}`, { exact: true })).toBeVisible()
  await page.getByLabel('Demo account', { exact: true }).selectOption('bob')
  await expect(page.getByText('No bookings on this page yet.')).toBeVisible()
  await page.goto(`${ROOT}#/bookings/${id}`)
  await expect(
    page.getByRole('heading', {
      name: 'We couldn’t find that resource',
      exact: true,
    }),
  ).toBeVisible()
  await page
    .getByLabel('Demo account', { exact: true })
    .selectOption('organiser')
  await page.goto(`${ROOT}#/organiser`)
  await page
    .getByRole('button', { name: 'Remove reservation', exact: true })
    .click()
  const dialog = page.getByRole('dialog')
  await expect(
    dialog.getByRole('button', { name: 'Keep booking' }),
  ).toBeFocused()
  await page.screenshot({
    path: info.outputPath('refund-dialog.png'),
    fullPage: false,
  })
  await dialog.getByRole('button', { name: 'Confirm refund' }).click()
  await expect(dialog).not.toBeVisible()
  expect((await stored(page)).refunds).toHaveLength(1)
  await page.getByLabel('Demo account', { exact: true }).selectOption('alice')
  await page.goto(`${ROOT}#/bookings/${id}`)
  await expect(
    page.getByRole('heading', { name: 'Booking cancelled.', exact: true }),
  ).toBeVisible()
  await page.goto(`${ROOT}#/events/${EVENT}/seats`)
  await expect(seat(page)).toHaveAccessibleName(/available/)
  await reserve(page)
  expect((await stored(page)).holds).toHaveLength(2)
})

test('cancellation, deadline preserved on refresh and expiry using controlled browser time', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-17T12:00:00Z') })
  await reserve(page)
  await page
    .getByRole('button', { name: 'Cancel hold and release seats', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Your seats were released' }),
  ).toBeVisible()
  await reserve(page)
  const expires = (await stored(page)).holds[1].expiresAt
  await page.clock.fastForward(60_000)
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Payment details', exact: true }),
  ).toBeVisible()
  expect((await stored(page)).holds[1].expiresAt).toBe(expires)
  await page.clock.fastForward(241_000)
  await expect(
    page.getByRole('heading', { name: 'This hold has expired' }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Choose seats again' }).click()
  await expect(seat(page)).toHaveAccessibleName(/available/)
  expect((await stored(page)).bookings).toHaveLength(0)
})

test('local adapter: concurrent atomic acquisition, replay, role checks, refund retries and isolated visitors', async ({
  page,
  browser,
}) => {
  await page.goto(ROOT)
  await expect(
    page.getByRole('link', { name: 'Event details', exact: true }),
  ).toBeVisible()
  // Exercise the production transport module directly for contention and replay.
  const result = await page.evaluate(async (event) => {
    const moduleURL = performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .find((n) => /\/api-[^/]+\.js$/.test(n))!
    const { browserRequest } = await import(/* @vite-ignore */ moduleURL)
    const alice = { token: 'demo-alice-token' },
      bob = { token: 'demo-bob-token' },
      organiser = { token: 'demo-organiser-token' }
    const call = async (path: string, options: object = {}) => {
      const response = await browserRequest(path, {
        ...options,
        requestId: crypto.randomUUID(),
      })
      return {
        status: response.status,
        replayed: response.headers.get('Idempotency-Replayed'),
        data: await response.json(),
      }
    }
    const map = await call(`/events/${event}/seats`)
    const ids = map.data.seats.map((s: { id: string }) => s.id)
    const [a, b] = await Promise.all([
      call('/holds', {
        method: 'POST',
        account: alice,
        key: 'a',
        body: { eventId: event, seatIds: ids.slice(0, 2) },
      }),
      call('/holds', {
        method: 'POST',
        account: bob,
        key: 'b',
        body: { eventId: event, seatIds: ids.slice(1, 3) },
      }),
    ])
    const won = a.status === 201 ? a : b,
      who = a.status === 201 ? alice : bob
    const options = {
      method: 'POST',
      account: who,
      key: 'checkout-original',
      body: { outcome: 'SUCCESS' },
    }
    const url = `/holds/${won.data.id}/simulated-checkout`
    const [one, duplicate] = await Promise.all([
      call(url, options),
      call(url, options),
    ])
    const conflict = await call(url, {
      ...options,
      body: { outcome: 'DECLINE' },
    })
    const privateRead = await call(`/holds/${won.data.id}`, {
      account: a.status === 201 ? bob : alice,
    })
    const role = await call('/holds', {
      method: 'POST',
      account: organiser,
      key: 'org',
      body: { eventId: event, seatIds: [ids[5]] },
    })
    const refundURL = `/organiser/bookings/${one.data.id}/refund`
    const refund = await call(refundURL, { method: 'POST', account: organiser })
    const replacement = await call('/holds', {
      method: 'POST',
      account: alice,
      key: 'replacement',
      body: {
        eventId: event,
        seatIds: won.data.seats.map((s: { id: string }) => s.id),
      },
    })
    const repeat = await call(refundURL, { method: 'POST', account: organiser })
    const replay = await call(url, options)
    return {
      a,
      b,
      one,
      duplicate,
      conflict,
      privateRead,
      role,
      refund,
      repeat,
      replacement,
      replay,
      map: await call(`/events/${event}/seats`),
    }
  }, EVENT)
  expect([result.a.status, result.b.status].sort()).toEqual([201, 409])
  expect(result.one.data.id).toBe(result.duplicate.data.id)
  expect(result.duplicate.replayed).toBe('true')
  expect(result.conflict.status).toBe(409)
  expect(result.privateRead.status).toBe(404)
  expect(result.role.status).toBe(403)
  expect(result.refund.data.id).toBe(result.repeat.data.id)
  expect(result.replacement.status).toBe(201)
  expect(
    result.map.data.seats.filter(
      (s: { availability: string }) => s.availability === 'HELD',
    ),
  ).toHaveLength(2)
  expect(result.replay.data.status).toBe('CONFIRMED') // historical response, not live refunded state
  expect((await stored(page)).bookings).toHaveLength(1)
  const visitor = await browser.newContext()
  const independent = await visitor.newPage()
  await independent.goto(`${ROOT}#/events/${EVENT}/seats`)
  await expect(seat(independent, 2)).toHaveAccessibleName(/available/)
  await visitor.close()
})
