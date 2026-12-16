import { useRef, useState } from 'react'
import { formatMoney } from '@/lib/seatline/format'
import { serverNow } from '@/lib/seatline/clock'
import {
  digits,
  formatCardNumber,
  matchesNetwork,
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
  onPay: (outcome: CheckoutOutcome) => void
  disabled: boolean
  declined: boolean
  totalMinor: number
  currency: string
}
export function PaymentForm({
  value,
  onChange,
  onPay,
  disabled,
  declined,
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
    declined && !matchesNetwork(value)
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
        onPay(matchesNetwork(value) ? 'SUCCESS' : 'DECLINE')
      }}
    >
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
      {declined && (
        <p role="alert" className="text-xs text-destructive">
          Payment declined. Check your details and try again. Your seats stay
          held until the timer ends.
        </p>
      )}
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
