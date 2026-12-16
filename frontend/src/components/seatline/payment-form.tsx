import { useRef, useState } from 'react'
import { formatMoney } from '@/lib/seatline/format'
import { serverNow } from '@/lib/seatline/clock'
import {
  digits,
  formatCardNumber,
  matchesNetwork,
  paymentDeclineReason,
  type PaymentDeclineReason,
  NETWORK_NAMES,
  sampleCard,
  validateCard,
  type CardErrors,
  type CardFields,
  type CardNetwork,
  type CardProfile,
} from '@/lib/seatline/payment'
import type { CheckoutOutcome } from '@/lib/seatline/types'
import { buttonStyles } from './button-styles'
import { useDemoAccount } from './demo-account-provider'

type Props = {
  value: CardFields
  onChange: (value: CardFields) => void
  onPay: (outcome: CheckoutOutcome, reason?: PaymentDeclineReason) => void
  disabled: boolean
  declined: boolean
  declineReason: PaymentDeclineReason | null
  requestId?: string
  totalMinor: number
  currency: string
}
export function PaymentForm({
  value,
  onChange,
  onPay,
  disabled,
  declined,
  declineReason,
  requestId,
  totalMinor,
  currency,
}: Props) {
  const [errors, setErrors] = useState<CardErrors>({})
  const { account } = useDemoAccount()
  const profiles: CardProfile[] = account ? [account.id, 'guest'] : ['guest']
  const form = useRef<HTMLFormElement>(null)
  function update(field: keyof CardFields, text: string) {
    onChange({ ...value, [field]: text })
    setErrors((e) => ({
      ...e,
      [field]: undefined,
      ...(field === 'network' ? { cvv: undefined } : {}),
    }))
  }
  const networkError =
    declined &&
    declineReason === 'NETWORK_MISMATCH' &&
    digits(value.number).length > 0 &&
    !matchesNetwork(value)
      ? `This card doesn’t match ${NETWORK_NAMES[value.network]}. Choose the correct network or another card.`
      : undefined
  function field(
    key: 'name' | 'number' | 'expiry' | 'cvv',
    label: string,
    placeholder: string,
    maxLength: number,
  ) {
    const error = errors[key] ?? (key === 'number' ? networkError : undefined)
    return (
      <div className="flex min-w-0 flex-col gap-2">
        <label htmlFor={`card-${key}`} className="text-sm font-medium">
          {label}
        </label>
        <input
          id={`card-${key}`}
          name={key}
          type={key === 'cvv' ? 'password' : 'text'}
          inputMode={key === 'name' ? 'text' : 'numeric'}
          autoComplete="off"
          spellCheck={false}
          value={value[key]}
          placeholder={placeholder}
          maxLength={maxLength}
          disabled={disabled}
          aria-invalid={!!error}
          aria-describedby={error ? `card-${key}-error` : undefined}
          onChange={(e) =>
            update(
              key,
              key === 'number'
                ? formatCardNumber(e.target.value)
                : key === 'cvv'
                  ? digits(e.target.value).slice(0, 4)
                  : key === 'expiry'
                    ? e.target.value
                        .replace(/[^\d/ ]/g, '')
                        .replace(/^(\d{2})(\d)/, '$1/$2')
                    : e.target.value,
            )
          }
          onBlur={() =>
            setErrors((e) => ({
              ...e,
              [key]: validateCard(value, new Date(serverNow()))[key],
            }))
          }
          className="h-12 min-w-0 rounded-xl border bg-background px-3 text-base outline-offset-2 placeholder:text-muted-foreground focus:placeholder:text-transparent aria-invalid:border-destructive disabled:opacity-50"
        />
        {error && (
          <p
            id={`card-${key}-error`}
            role="alert"
            className="text-xs text-destructive"
          >
            {error}
          </p>
        )}
      </div>
    )
  }
  return (
    <form
      ref={form}
      className="flex w-full flex-col gap-5"
      noValidate
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        if (disabled) return
        const next = validateCard(value, new Date(serverNow()))
        setErrors(next)
        if (Object.keys(next).length) {
          requestAnimationFrame(() =>
            form.current
              ?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
              ?.focus(),
          )
          return
        }
        const reason = paymentDeclineReason(value)
        onPay(reason ? 'DECLINE' : 'SUCCESS', reason ?? undefined)
      }}
    >
      {declined && (
        <section
          role="alert"
          className="rounded-xl border border-destructive/50 p-4"
        >
          <h3 className="font-display text-2xl font-bold">Payment declined</h3>
          <p className="mt-2 text-sm text-destructive">
            {declineReason === 'INVALID_CARD_NUMBER'
              ? 'The card number’s digits are incorrect (checksum failed). Check the number and try again.'
              : declineReason === 'NETWORK_MISMATCH'
                ? 'The card number does not match the selected payment network.'
                : 'The payment was declined. Check your details and try again.'}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Your seats stay held until the timer ends. Correct the details and
            retry.
          </p>
          {requestId && (
            <p className="mt-2 break-all text-xs text-muted-foreground">
              Request ID: {requestId}
            </p>
          )}
        </section>
      )}
      <div className="flex flex-col gap-2">
        <label htmlFor="card-network" className="text-sm font-medium">
          Payment network
        </label>
        <select
          id="card-network"
          value={value.network}
          disabled={disabled}
          onChange={(e) => update('network', e.target.value as CardNetwork)}
          className="h-12 rounded-xl border bg-background px-3"
        >
          {Object.entries(NETWORK_NAMES).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Quick-fill cards"
      >
        <span className="w-full text-xs text-muted-foreground">Quick fill</span>
        {profiles.map((profile) => (
          <button
            key={profile}
            type="button"
            disabled={disabled}
            className={buttonStyles({ variant: 'outline', size: 'sm' })}
            onClick={() => {
              onChange(sampleCard(profile, new Date(serverNow())))
              setErrors({})
            }}
          >
            {profile.charAt(0).toUpperCase() + profile.slice(1)} (demo)
          </button>
        ))}
      </div>
      {field('name', 'Name on card', 'Name as it appears on card', 80)}
      {field('number', 'Card number', '1234 5678 9012 3456', 23)}
      <div className="grid grid-cols-2 gap-4">
        {field('expiry', 'Expiry date', 'MM/YY', 7)}
        {field(
          'cvv',
          'Security code (CVV)',
          value.network === 'AMEX' ? '1234' : '123',
          4,
        )}
      </div>
      <button
        type="submit"
        disabled={disabled}
        className={buttonStyles({ variant: 'lime', size: 'lg' })}
      >
        Pay {formatMoney(totalMinor, currency)}
      </button>
    </form>
  )
}
