'use client'

import { Search, SlidersHorizontal, X } from 'lucide-react'
import { useId, useRef } from 'react'
import {
  CATEGORY_OPTIONS,
  CITY_OPTIONS,
  categoryLabel,
} from '@/lib/seatline/presentation'
import { cn } from '@/lib/utils'
import { buttonStyles } from './button-styles'

export type FilterState = { q: string; category: string; city: string }

type EventFiltersProps = {
  value: FilterState
  onChange: (next: FilterState) => void
  onReset: () => void
}

export function EventFilters({ value, onChange, onReset }: EventFiltersProps) {
  const searchId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const activeCount = (value.category ? 1 : 0) + (value.city ? 1 : 0)
  const hasAny = activeCount > 0 || value.q.trim() !== ''

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <div className="relative flex-1 md:max-w-sm">
          <label htmlFor={searchId} className="sr-only">
            Search events
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            id={searchId}
            type="search"
            maxLength={100}
            value={value.q}
            onChange={(e) => onChange({ ...value, q: e.target.value })}
            placeholder="Search events"
            className="h-12 w-full rounded-full border border-input bg-card pr-4 pl-11 text-base placeholder:text-muted-foreground md:text-sm"
          />
        </div>

        <button
          type="button"
          onClick={() => dialogRef.current?.showModal()}
          className={cn(
            buttonStyles({ variant: 'outline', size: 'md' }),
            'h-12 md:hidden',
          )}
        >
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          Filters
          {activeCount > 0 && (
            <span className="flex size-5 items-center justify-center rounded-full bg-ink text-xs text-ink-foreground">
              {activeCount}
              <span className="sr-only"> active</span>
            </span>
          )}
        </button>

        <div className="hidden flex-1 items-center gap-6 md:flex">
          <CategoryChips
            value={value.category}
            onSelect={(category) => onChange({ ...value, category })}
          />
          <CitySelect
            value={value.city}
            onSelect={(city) => onChange({ ...value, city })}
          />
          {hasAny && (
            <button
              type="button"
              onClick={onReset}
              className={cn(
                buttonStyles({ variant: 'ghost', size: 'sm' }),
                'ml-auto',
              )}
            >
              <X aria-hidden="true" className="size-4" />
              Reset
            </button>
          )}
        </div>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby="filters-title"
        onClick={(e) =>
          e.target === dialogRef.current && dialogRef.current?.close()
        }
        className="m-0 mt-auto w-full max-w-none rounded-t-3xl bg-background p-0 text-foreground backdrop:bg-ink/60 open:animate-in open:slide-in-from-bottom md:hidden"
      >
        <div className="flex flex-col gap-6 p-6 pb-8">
          <div className="flex items-center justify-between">
            <h2
              id="filters-title"
              className="font-display text-2xl font-semibold"
            >
              Filters
            </h2>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="flex size-10 items-center justify-center rounded-full hover:bg-muted"
            >
              <X aria-hidden="true" className="size-5" />
              <span className="sr-only">Close filters</span>
            </button>
          </div>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-3 text-sm font-medium">Category</legend>
            <CategoryChips
              value={value.category}
              onSelect={(category) => onChange({ ...value, category })}
            />
          </fieldset>
          <CitySelect
            value={value.city}
            onSelect={(city) => onChange({ ...value, city })}
            showLabel
          />
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onReset}
              className={cn(
                buttonStyles({ variant: 'outline', size: 'lg' }),
                'flex-1',
              )}
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className={cn(
                buttonStyles({ variant: 'ink', size: 'lg' }),
                'flex-1',
              )}
            >
              Show results
            </button>
          </div>
        </div>
      </dialog>
    </div>
  )
}

function CategoryChips({
  value,
  onSelect,
}: {
  value: string
  onSelect: (category: string) => void
}) {
  const options = [
    { code: '', label: 'All' },
    ...CATEGORY_OPTIONS.map((code) => ({ code, label: categoryLabel(code) })),
  ]
  return (
    <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = value === option.code
        return (
          <button
            key={option.code || 'all'}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(option.code)}
            className={cn(
              'h-10 rounded-full border px-4 text-sm transition-colors',
              active
                ? 'border-ink bg-ink text-ink-foreground'
                : 'border-input bg-card hover:border-foreground/40',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

function CitySelect({
  value,
  onSelect,
  showLabel = false,
}: {
  value: string
  onSelect: (city: string) => void
  showLabel?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-3">
      <label
        htmlFor={id}
        className={showLabel ? 'text-sm font-medium' : 'sr-only'}
      >
        City
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onSelect(e.target.value)}
        className="h-10 cursor-pointer rounded-full border border-input bg-card px-4 text-sm"
      >
        <option value="">Any city</option>
        {CITY_OPTIONS.map((city) => (
          <option key={city} value={city}>
            {city}
          </option>
        ))}
      </select>
    </div>
  )
}
