/** Family To-Do List + Home & Asset Maintenance V1 contracts. */

export type TodoOwner = 'bruce' | 'summer' | 'shared'
export type TodoPriority = 'high' | 'normal' | 'low'
export type MaintenanceCategory = 'vehicles' | 'appliances' | 'home_hvac' | 'custom'
export type MaintenanceStatus = 'template' | 'active' | 'paused'
export type CalendarSyncStatus = 'not_started' | 'queued_for_calendar' | 'synced' | 'failed'

export const MAINTENANCE_CATEGORIES: Array<{ id: MaintenanceCategory; label: string }> = [
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'appliances', label: 'Appliances' },
  { id: 'home_hvac', label: 'Home & HVAC' },
  { id: 'custom', label: 'Custom Assets' },
]

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export function nextDueDate(lastCompletedDate: string | null, intervalDays: number, today: string): string {
  if (!lastCompletedDate) return today
  return addDays(lastCompletedDate, Math.max(1, intervalDays))
}

export function leadStartDate(nextDue: string, leadWindowDays: number): string {
  return addDays(nextDue, -Math.max(0, leadWindowDays))
}

export function shouldSurfaceMaintenance(input: {
  status: MaintenanceStatus
  nextDueDate: string
  leadWindowDays: number
  snoozedUntil: string | null
  today: string
}): boolean {
  if (input.status !== 'active') return false
  if (input.snoozedUntil && input.snoozedUntil > input.today) return false
  return input.today >= leadStartDate(input.nextDueDate, input.leadWindowDays)
}

export function priorityRank(priority: TodoPriority): number {
  return priority === 'high' ? 0 : priority === 'low' ? 2 : 1
}

export function buildMaintenanceIcs(
  items: Array<{ id: string; assetName: string; task: string; nextDueDate: string; notes: string; assignedTo: string }>,
): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const events = items
    .map((item) => {
      const day = item.nextDueDate.replace(/-/g, '')
      const summary = `${item.assetName}: ${item.task}`.replace(/\n/g, ' ')
      const description = `${item.notes || 'Family maintenance'} · assigned ${item.assignedTo}`.replace(/\n/g, ' ')
      return [
        'BEGIN:VEVENT',
        `UID:${item.id}@opsal-family`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${day}`,
        `SUMMARY:${summary}`,
        `DESCRIPTION:${description}`,
        'END:VEVENT',
      ].join('\r\n')
    })
    .join('\r\n')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Opsal Family//Maintenance//EN', 'CALSCALE:GREGORIAN', events, 'END:VCALENDAR', ''].join('\r\n')
}
