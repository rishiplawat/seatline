import { API_BASE } from './api'
import type { ApiBooking, ApiHold, CheckoutOutcome } from './types'
import type { PaymentDeclineReason } from './payment'
// Separate atomic records prevent one tab's operation from overwriting another operation.
export const STORAGE_KEY = `seatline.client.v2:${encodeURIComponent(API_BASE)}`
export type ReserveIntent = { key: string; eventId: string; seatIds: string[] }
export type CheckoutIntent = {
  key: string
  holdId: string
  outcome: CheckoutOutcome
  declineReason?: PaymentDeclineReason
}
export class StorageProblem extends Error {
  constructor() {
    super(
      'Safe booking needs intact browser storage. Enable storage for this site before starting or recovering an operation.',
    )
  }
}
const recordKey = (kind: string, caller: string, id = '') =>
  `${STORAGE_KEY}:${caller}:${kind}:${id}`
function read<T>(key: string, valid: (v: unknown) => boolean): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return null
    const value: unknown = JSON.parse(raw)
    if (!valid(value)) throw new StorageProblem()
    return value as T
  } catch {
    throw new StorageProblem()
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    throw new StorageProblem()
  }
}
function remove(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    throw new StorageProblem()
  }
}
const validString = (v: unknown) => typeof v === 'string' && v.length > 0
function isReserve(v: unknown) {
  const r = v as Partial<ReserveIntent> | null
  return (
    !!r &&
    validString(r.key) &&
    validString(r.eventId) &&
    Array.isArray(r.seatIds) &&
    r.seatIds.length > 0 &&
    r.seatIds.length <= 8 &&
    r.seatIds.every(validString)
  )
}
function isCheckout(v: unknown) {
  const r = v as Partial<CheckoutIntent> | null
  return (
    !!r &&
    validString(r.key) &&
    validString(r.holdId) &&
    ['SUCCESS', 'DECLINE'].includes(r.outcome ?? '') &&
    (r.declineReason === undefined ||
      ['INVALID_CARD_NUMBER', 'NETWORK_MISMATCH'].includes(r.declineReason))
  )
}
export const newKey = () => crypto.randomUUID()
export const getReserveIntent = (caller: string) =>
  read<ReserveIntent>(recordKey('reserve', caller), isReserve)
export function setReserveIntent(caller: string, intent: ReserveIntent) {
  if (getReserveIntent(caller))
    throw new Error('Recover the existing reservation first.')
  write(recordKey('reserve', caller), intent)
}
export function clearReserveIntent(caller: string, key: string) {
  if (getReserveIntent(caller)?.key === key)
    remove(recordKey('reserve', caller))
}
export function completeReserve(caller: string, key: string, hold: ApiHold) {
  // Persist the result before removing its recovery key. Interruption leaves a safe replay.
  write(recordKey('hold', caller, hold.eventId), hold.id)
  clearReserveIntent(caller, key)
}
export const getCheckoutIntent = (caller: string, hold: string) =>
  read<CheckoutIntent>(recordKey('checkout', caller, hold), isCheckout)
export function getPendingCheckout(caller: string): CheckoutIntent | null {
  const prefix = recordKey('checkout', caller)
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)
      if (key?.startsWith(prefix)) return read<CheckoutIntent>(key, isCheckout)
    }
    return null
  } catch {
    throw new StorageProblem()
  }
}
export function setCheckoutIntent(caller: string, intent: CheckoutIntent) {
  if (getCheckoutIntent(caller, intent.holdId))
    throw new Error('Recover the existing checkout first.')
  write(recordKey('checkout', caller, intent.holdId), intent)
}
export function clearCheckoutIntent(caller: string, intent: CheckoutIntent) {
  if (getCheckoutIntent(caller, intent.holdId)?.key === intent.key)
    remove(recordKey('checkout', caller, intent.holdId))
}
export function completeCheckout(
  caller: string,
  intent: CheckoutIntent,
  b: ApiBooking,
) {
  write(recordKey('booking', caller, intent.holdId), b.id)
  clearCheckoutIntent(caller, intent)
}
export const getKnownHold = (caller: string, event: string) =>
  read<string>(recordKey('hold', caller, event), validString)
export const getKnownBooking = (caller: string, hold: string) =>
  read<string>(recordKey('booking', caller, hold), validString)
export function clearKnownHold(caller: string, event: string, hold: string) {
  if (getKnownHold(caller, event) === hold)
    remove(recordKey('hold', caller, event))
}
