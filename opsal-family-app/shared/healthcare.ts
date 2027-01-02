/** Family Healthcare Hub V1 contracts. */

export type HealthRole = 'parent' | 'child'
export type VisitKind = 'well_child' | 'physical' | 'dental' | 'vision' | 'follow_up'
export type CareStatus = 'up_to_date' | 'due_soon' | 'overdue'
export type VaccineStatus = 'planned' | 'completed' | 'deferred'

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export function careStatus(nextDueDate: string | null, today: string, leadDays = 30): CareStatus {
  if (!nextDueDate) return 'due_soon'
  if (nextDueDate < today) return 'overdue'
  if (nextDueDate <= addDays(today, leadDays)) return 'due_soon'
  return 'up_to_date'
}

export function careStatusLabel(status: CareStatus): string {
  return status === 'up_to_date' ? 'Up to Date' : status === 'due_soon' ? 'Due Soon' : 'Overdue'
}
