/** Imminent / Needs Attention spotlight contracts. */

export type SpotlightUrgency = 'overdue' | 'today' | 'soon'
export type SpotlightAction = 'done' | 'review'
export type SpotlightOwner = 'bruce' | 'summer' | 'shared'

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export function urgencyForDate(dueDate: string | null | undefined, today: string, windowDays = 7): SpotlightUrgency | null {
  if (!dueDate) return null
  if (dueDate < today) return 'overdue'
  if (dueDate === today) return 'today'
  if (dueDate <= addDays(today, windowDays)) return 'soon'
  return null
}

export function urgencyRank(urgency: SpotlightUrgency): number {
  return urgency === 'overdue' ? 0 : urgency === 'today' ? 1 : 2
}

export function urgencyLabel(urgency: SpotlightUrgency): string {
  return urgency === 'overdue' ? 'Overdue' : urgency === 'today' ? 'Today' : 'Soon'
}
