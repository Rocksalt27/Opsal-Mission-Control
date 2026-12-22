/** Trips & Experiences V1 contracts. */

export type TripStatus = 'booked' | 'in_works' | 'open' | 'suggested' | 'declined'
export type CalendarSyncStatus = 'not_started' | 'queued_for_calendar' | 'synced' | 'failed'
export type AmbitionKind = 'family_trip' | 'date_night' | 'bucket_list' | 'experience'

export function addMonths(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1 + months, day))
  return next.toISOString().slice(0, 10)
}

export function monthLabel(isoDate: string): string {
  const [year, month] = isoDate.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)))
}

export function isShiftDay(isoDate: string): boolean {
  const start = Date.UTC(2026, 0, 1)
  const [year, month, day] = isoDate.split('-').map(Number)
  const current = Date.UTC(year, month - 1, day)
  const diff = Math.round((current - start) / 86_400_000)
  return diff % 3 === 0
}

export function budgetMath(input: { annualBudgetUsd: number; committedUsd: number; spentUsd: number }) {
  const remainingUsd = input.annualBudgetUsd - input.committedUsd - input.spentUsd
  return {
    annualBudgetUsd: input.annualBudgetUsd,
    committedUsd: input.committedUsd,
    spentUsd: input.spentUsd,
    remainingUsd,
  }
}
