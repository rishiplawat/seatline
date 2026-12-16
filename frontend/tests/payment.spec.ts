import { test, expect } from '@playwright/test'
import {
  sampleCard,
  validateCard,
  matchesNetwork,
  formatCardNumber,
  EMPTY_CARD,
  paymentDeclineReason,
} from '../src/lib/seatline/payment'
const now = new Date('2026-12-16T12:00:00Z')
test('all four quick-fill profiles pass format, checksum, expiry and network checks even in later years', () => {
  for (const year of [2026, 2035, 2060])
    for (const profile of ['alice', 'bob', 'organiser', 'guest'] as const) {
      const date = new Date(`${year}-12-16T12:00:00Z`)
      const card = sampleCard(profile, date)
      expect(validateCard(card, date)).toEqual({})
      expect(matchesNetwork(card)).toBe(true)
    }
})
test('expiry accepts the current month and rejects expired or invalid months', () => {
  const card = sampleCard('alice', now)
  for (const expiry of ['12/26', '12/2026', '01/27'])
    expect(validateCard({ ...card, expiry }, now)).toEqual({})
  for (const expiry of ['11/26', '01/20', '00/30', '13/30', '1/30', ''])
    expect(validateCard({ ...card, expiry }, now).expiry).toBeTruthy()
})
test('format errors are separate from a network mismatch and codes have the appropriate length', () => {
  const card = sampleCard('alice', now)
  expect(validateCard(EMPTY_CARD, now)).toMatchObject({
    name: expect.any(String),
    number: expect.any(String),
    expiry: expect.any(String),
    cvv: expect.any(String),
  })
  const wrongDigits = { ...card, number: '4242 4242 4242 4241' }
  expect(validateCard(wrongDigits, now).number).toBeUndefined()
  expect(paymentDeclineReason(wrongDigits)).toBe('INVALID_CARD_NUMBER')
  for (const number of ['', '4242', '424242424242424'])
    expect(validateCard({ ...card, number }, now).number).toBeTruthy()
  expect(paymentDeclineReason(card)).toBeNull()
  expect(paymentDeclineReason({ ...card, network: 'MASTERCARD' })).toBe(
    'NETWORK_MISMATCH',
  )
  expect(validateCard({ ...card, cvv: '12' }, now).cvv).toBeTruthy()
  expect(validateCard({ ...card, cvv: '1234' }, now).cvv).toBeTruthy()
  expect(validateCard({ ...card, network: 'MASTERCARD' }, now)).toEqual({})
  expect(matchesNetwork({ ...card, network: 'MASTERCARD' })).toBe(false)
  expect(
    validateCard({ ...sampleCard('organiser', now), cvv: '123' }, now).cvv,
  ).toBeTruthy()
  expect(formatCardNumber('378282246310005')).toBe('3782 822463 10005')
})
test('Mastercard uses the supported 51-55 and 2221-2720 ranges', () => {
  const card = sampleCard('bob', now)
  for (const prefix of ['5100', '5500', '2221', '2720'])
    expect(matchesNetwork({ ...card, number: prefix + '000000000000' })).toBe(
      true,
    )
  for (const prefix of ['5000', '5600', '2220', '2721', '2900'])
    expect(matchesNetwork({ ...card, number: prefix + '000000000000' })).toBe(
      false,
    )
})
