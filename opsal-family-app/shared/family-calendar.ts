/** Embedded family calendar contracts. */

export type CalendarRange = 'today' | 'tomorrow' | 'next3' | 'week' | 'horizon'
export type CalendarCategory = 'calendar' | 'shift' | 'meal' | 'todo' | 'maintenance' | 'healthcare' | 'trip'

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export function rangeDates(today: string, range: CalendarRange): string[] {
  if (range === 'today') return [today]
  if (range === 'tomorrow') return [addDays(today, 1)]
  if (range === 'next3') return [addDays(today, 1), addDays(today, 2), addDays(today, 3)]
  if (range === 'horizon') return Array.from({ length: 56 }, (_, index) => addDays(today, index + 7))
  return Array.from({ length: 7 }, (_, index) => addDays(today, index))
}

export function googleCalendarDayUrl(isoDate: string): string {
  const [year, month, day] = isoDate.split('-')
  return `https://calendar.google.com/calendar/r/day/${year}/${month}/${day}`
}

export function googleCalendarWeekUrl(isoDate: string): string {
  const [year, month, day] = isoDate.split('-')
  return `https://calendar.google.com/calendar/r/week/${year}/${month}/${day}`
}

export function overlapsRange(start: string | null, end: string | null, dates: string[]): boolean {
  if (!start) return false
  const last = end && end >= start ? end : start
  return dates.some((date) => date >= start && date <= last)
}
