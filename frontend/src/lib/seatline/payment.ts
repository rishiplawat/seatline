// Local form validation only. Card fields never enter API bodies or browser storage.
export type CardNetwork = 'VISA' | 'MASTERCARD' | 'AMEX'
export type CardFields = {
  network: CardNetwork
  name: string
  number: string
  expiry: string
  cvv: string
}
export type CardErrors = Partial<Record<keyof CardFields, string>>
export type CardProfile = 'alice' | 'bob' | 'organiser' | 'guest'
export type PaymentDeclineReason = 'INVALID_CARD_NUMBER' | 'NETWORK_MISMATCH'
export const EMPTY_CARD: CardFields = {
  network: 'VISA',
  name: '',
  number: '',
  expiry: '',
  cvv: '',
}
export const NETWORK_NAMES = {
  VISA: 'Visa',
  MASTERCARD: 'Mastercard',
  AMEX: 'American Express',
}
export const digits = (value: string) => value.replace(/\D/g, '')
export function formatCardNumber(value: string) {
  const number = digits(value).slice(0, 19)
  return /^3[47]/.test(number)
    ? [number.slice(0, 4), number.slice(4, 10), number.slice(10)]
        .filter(Boolean)
        .join(' ')
    : (number.match(/.{1,4}/g)?.join(' ') ?? '')
}
export function validChecksum(number: string) {
  let sum = 0
  for (
    let i = number.length - 1, alternate = false;
    i >= 0;
    i--, alternate = !alternate
  ) {
    let n = Number(number[i])
    if (alternate) {
      n *= 2
      if (n > 9) n -= 9
    }
    sum += n
  }
  return sum % 10 === 0
}
export function matchesNetwork(card: CardFields) {
  const number = digits(card.number)
  if (card.network === 'VISA')
    return /^4/.test(number) && [13, 16, 19].includes(number.length)
  if (card.network === 'AMEX') return /^3[47]\d{13}$/.test(number)
  const prefix = Number(number.slice(0, 4))
  return (
    number.length === 16 &&
    (/^5[1-5]/.test(number) || (prefix >= 2221 && prefix <= 2720))
  )
}
export function validateCard(card: CardFields, now: Date): CardErrors {
  const errors: CardErrors = {},
    number = digits(card.number)
  if (!card.name.trim()) errors.name = 'Enter the name on the card.'
  if (
    !/^[\d\s-]+$/.test(card.number) ||
    !(
      card.network === 'VISA'
        ? [13, 16, 19]
        : card.network === 'AMEX'
          ? [15]
          : [16]
    ).includes(number.length)
  )
    errors.number = 'Enter a valid card number.'
  const date = card.expiry.match(/^(0[1-9]|1[0-2])\s*\/\s*(\d{2}|\d{4})$/)
  if (!date) errors.expiry = 'Use MM/YY, for example 12/30.'
  else {
    const year = date[2].length === 2 ? 2000 + Number(date[2]) : Number(date[2])
    if (
      year * 12 + Number(date[1]) <
      now.getUTCFullYear() * 12 + now.getUTCMonth() + 1
    )
      errors.expiry = 'This card has expired.'
  }
  const length = card.network === 'AMEX' ? 4 : 3
  if (!new RegExp(`^\\d{${length}}$`).test(card.cvv))
    errors.cvv = `Enter the ${length}-digit security code.`
  return errors
}
export function paymentDeclineReason(
  card: CardFields,
): PaymentDeclineReason | null {
  if (!validChecksum(digits(card.number))) return 'INVALID_CARD_NUMBER'
  if (!matchesNetwork(card)) return 'NETWORK_MISMATCH'
  return null
}
// Public test numbers from https://docs.stripe.com/testing#cards. No Stripe integration.
export function sampleCard(profile: CardProfile, now: Date): CardFields {
  const profiles = {
    alice: {
      network: 'VISA',
      name: 'Alice Morgan',
      number: '4242424242424242',
      cvv: '123',
    },
    bob: {
      network: 'MASTERCARD',
      name: 'Bob Reed',
      number: '5555555555554444',
      cvv: '456',
    },
    organiser: {
      network: 'AMEX',
      name: 'Casey Taylor',
      number: '378282246310005',
      cvv: '1234',
    },
    guest: {
      network: 'MASTERCARD',
      name: 'Alex Parker',
      number: '2223003122003222',
      cvv: '789',
    },
  } as const
  return {
    ...profiles[profile],
    number: formatCardNumber(profiles[profile].number),
    expiry: `12/${String(now.getUTCFullYear() + 3).slice(-2)}`,
  }
}
