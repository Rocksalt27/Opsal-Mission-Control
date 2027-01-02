import type { IncomingMessage, ServerResponse } from 'node:http'
import { googleCalendarDayUrl, googleCalendarWeekUrl, overlapsRange, rangeDates, type CalendarCategory, type CalendarRange } from '../../shared/family-calendar.ts'
import { isShiftDay } from '../../shared/trips.ts'
import { writeAudit, personActor } from './audit.ts'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { readHealthcare } from './healthcare.ts'
import { readTodosMaintenance } from './maintenance.ts'
import { readMealPlan } from './meals.ts'
import { actorLabel, authorizeModuleActor, parseJsonBody, readModuleBody, type ModuleActor } from './module-auth.ts'
import { readTrips } from './trips.ts'
import { nowIso, todayInPt, uuid } from './util.ts'

export type CalendarItem = {
  id: string
  date: string
  endDate: string | null
  timeLabel: string | null
  title: string
  category: CalendarCategory
  detail: string
}

export type FamilyCalendarState = {
  today: string
  range: CalendarRange
  dates: string[]
  googleUrl: string
  syncLabel: string | null
  items: CalendarItem[]
}

const BOT_WRITERS = new Set(['chief-bot', 'summer-boss-bot', 'cal'])

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function dateOf(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}

function rangeOf(value: string | null): CalendarRange {
  return value === 'tomorrow' || value === 'next3' || value === 'week' || value === 'horizon' ? value : 'today'
}

export async function ensureFamilyCalendar(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT,
      start_time TEXT,
      end_time TEXT,
      notes TEXT,
      source TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS calendar_shifts (
      id TEXT PRIMARY KEY,
      shift_date TEXT NOT NULL,
      label TEXT NOT NULL,
      start_time TEXT,
      end_time TEXT,
      updated_at TEXT NOT NULL
    );
  `)
}

function timeLabel(start: string | null, end: string | null): string | null {
  if (!start && !end) return null
  if (start && end) return `${start}–${end}`
  return start || end
}

export async function readFamilyCalendar(db: Db, range: CalendarRange = 'today'): Promise<FamilyCalendarState> {
  await ensureFamilyCalendar(db)
  const today = todayInPt()
  const dates = rangeDates(today, range)
  const items: CalendarItem[] = []

  const events = await db.query('SELECT * FROM calendar_events ORDER BY start_date ASC, start_time ASC')
  for (const row of events) {
    const start = String(row.start_date)
    const end = row.end_date == null ? start : String(row.end_date)
    if (!overlapsRange(start, end, dates)) continue
    items.push({
      id: `event:${row.id}`,
      date: dates.find((date) => date >= start && date <= end) ?? start,
      endDate: end,
      timeLabel: timeLabel(row.start_time == null ? null : String(row.start_time), row.end_time == null ? null : String(row.end_time)),
      title: String(row.title),
      category: 'calendar',
      detail: String(row.notes ?? 'Google Calendar'),
    })
  }

  const syncedShifts = await db.query('SELECT * FROM calendar_shifts ORDER BY shift_date ASC')
  const shiftDates = new Set(syncedShifts.map((row) => String(row.shift_date)))
  for (const row of syncedShifts) {
    const date = String(row.shift_date)
    if (!dates.includes(date)) continue
    items.push({
      id: `shift:${row.id}`,
      date,
      endDate: date,
      timeLabel: timeLabel(row.start_time == null ? null : String(row.start_time), row.end_time == null ? null : String(row.end_time)),
      title: String(row.label),
      category: 'shift',
      detail: 'Bruce shift',
    })
  }
  if (syncedShifts.length === 0) {
    for (const date of dates) {
      if (!isShiftDay(date)) continue
      items.push({
        id: `shift-pattern:${date}`,
        date,
        endDate: date,
        timeLabel: '24-hour shift',
        title: 'Bruce 24-hour shift',
        category: 'shift',
        detail: 'Shift pattern until bots sync live blocks',
      })
    }
  } else {
    void shiftDates
  }

  const meals = await readMealPlan(db, today, 6)
  for (const day of meals.days) {
    if (!dates.includes(day.date)) continue
    for (const meal of day.meals) {
      items.push({
        id: `meal:${meal.id}`,
        date: day.date,
        endDate: day.date,
        timeLabel: meal.slot,
        title: meal.title,
        category: 'meal',
        detail: 'Meal plan',
      })
    }
  }

  const maintenance = await readTodosMaintenance(db)
  for (const todo of maintenance.todos) {
    if (todo.status === 'done' || todo.maintenanceBadge || !todo.dueDate) continue
    if (todo.snoozedUntil && todo.snoozedUntil > today) continue
    const overdue = todo.dueDate < today
    if (!dates.includes(todo.dueDate) && !(dates.includes(today) && overdue)) continue
    items.push({
      id: `todo:${todo.id}`,
      date: overdue ? today : todo.dueDate,
      endDate: overdue ? today : todo.dueDate,
      timeLabel: null,
      title: todo.title,
      category: 'todo',
      detail: overdue ? `Overdue to-do · was due ${todo.dueDate}` : `To-do · ${todo.ownerId}`,
    })
  }
  for (const item of maintenance.maintenance) {
    if (item.status !== 'active' || !dates.includes(item.nextDueDate)) continue
    items.push({
      id: `maintenance:${item.id}`,
      date: item.nextDueDate,
      endDate: item.nextDueDate,
      timeLabel: null,
      title: `${item.assetName}: ${item.task}`,
      category: 'maintenance',
      detail: `Due maintenance · ${item.assignedTo}`,
    })
  }

  const health = await readHealthcare(db)
  const showOverdue = dates.includes(today)
  for (const visit of health.visits) {
    if (!visit.nextDueDate) continue
    const overdue = visit.nextDueDate < today
    if (!dates.includes(visit.nextDueDate) && !(showOverdue && overdue)) continue
    items.push({
      id: `healthcare:${visit.id}`,
      date: overdue ? today : visit.nextDueDate,
      endDate: overdue ? today : visit.nextDueDate,
      timeLabel: null,
      title: `${visit.personName}: ${visit.title}`,
      category: 'healthcare',
      detail: overdue ? `Overdue healthcare · was due ${visit.nextDueDate}` : 'Healthcare appointment',
    })
  }
  for (const vaccine of health.vaccines) {
    if (vaccine.status === 'completed' || !vaccine.plannedTargetDate) continue
    const overdue = vaccine.plannedTargetDate < today
    if (!dates.includes(vaccine.plannedTargetDate) && !(showOverdue && overdue)) continue
    items.push({
      id: `vaccine:${vaccine.id}`,
      date: overdue ? today : vaccine.plannedTargetDate,
      endDate: overdue ? today : vaccine.plannedTargetDate,
      timeLabel: null,
      title: `${vaccine.personName}: ${vaccine.vaccine}`,
      category: 'healthcare',
      detail: overdue ? `Overdue vaccine · was due ${vaccine.plannedTargetDate}` : 'Planned vaccine dose',
    })
  }

  const trips = await readTrips(db)
  for (const trip of trips.booked) {
    if (!overlapsRange(trip.startDate, trip.endDate, dates)) continue
    items.push({
      id: `trip:${trip.id}`,
      date: dates.find((date) => trip.startDate && trip.endDate && date >= trip.startDate && date <= trip.endDate) ?? trip.startDate ?? dates[0],
      endDate: trip.endDate,
      timeLabel: null,
      title: trip.title,
      category: 'trip',
      detail: trip.status === 'booked' ? 'Booked trip' : 'Trip in the works',
    })
  }

  const rank: Record<CalendarCategory, number> = { shift: 0, calendar: 1, meal: 2, todo: 3, maintenance: 4, trip: 5, healthcare: 6 }
  const seen = new Set<string>()
  const unique = items.filter((item) => {
    const key = `${item.date}|${item.timeLabel ?? ''}|${item.title}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  unique.sort((a, b) => a.date.localeCompare(b.date) || rank[a.category] - rank[b.category] || (a.timeLabel ?? '').localeCompare(b.timeLabel ?? '') || a.title.localeCompare(b.title))
  const focusDate = dates[0] ?? today
  return {
    today,
    range,
    dates,
    googleUrl: range === 'week' ? googleCalendarWeekUrl(focusDate) : googleCalendarDayUrl(focusDate),
    syncLabel: events.length === 0 ? 'Google Calendar cache awaiting Boss Bot or Chief Bot sync' : null,
    items: unique,
  }
}

export async function syncCalendarEvents(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<FamilyCalendarState> {
  await ensureFamilyCalendar(db)
  const events = Array.isArray(input.events) ? input.events : []
  if (input.replace === true) await db.run('DELETE FROM calendar_events')
  const at = nowIso()
  for (const raw of events) {
    if (!raw || typeof raw !== 'object') continue
    const row = raw as Record<string, unknown>
    const title = cleanText(row.title, 120)
    const startDate = dateOf(row.startDate ?? row.date)
    if (!title || !startDate) continue
    const id = cleanText(row.id, 80) || uuid()
    const existing = await db.queryOne('SELECT id FROM calendar_events WHERE id = ?', [id])
    const values = [
      title,
      startDate,
      dateOf(row.endDate) ?? startDate,
      cleanText(row.startTime, 16) || null,
      cleanText(row.endTime, 16) || null,
      cleanText(row.notes, 240),
      'google',
      at,
      id,
    ]
    if (existing) {
      await db.run(
        'UPDATE calendar_events SET title = ?, start_date = ?, end_date = ?, start_time = ?, end_time = ?, notes = ?, source = ?, updated_at = ? WHERE id = ?',
        values,
      )
    } else {
      await db.run(
        'INSERT INTO calendar_events (title, start_date, end_date, start_time, end_time, notes, source, updated_at, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        values,
      )
    }
  }
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action: 'update',
    entityType: 'calendar_cache',
    entityId: 'events',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    summary: `${actorLabel(actor)} synced Google Calendar events`,
  })
  return readFamilyCalendar(db, rangeOf(typeof input.range === 'string' ? input.range : null))
}

export async function syncCalendarShifts(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<FamilyCalendarState> {
  await ensureFamilyCalendar(db)
  const shifts = Array.isArray(input.shifts) ? input.shifts : []
  if (input.replace === true) await db.run('DELETE FROM calendar_shifts')
  const at = nowIso()
  for (const raw of shifts) {
    if (!raw || typeof raw !== 'object') continue
    const row = raw as Record<string, unknown>
    const date = dateOf(row.date ?? row.shiftDate)
    if (!date) continue
    const id = cleanText(row.id, 80) || `shift-${date}`
    const existing = await db.queryOne('SELECT id FROM calendar_shifts WHERE id = ?', [id])
    const values = [date, cleanText(row.label, 80) || 'Bruce 24-hour shift', cleanText(row.startTime, 16) || null, cleanText(row.endTime, 16) || null, at, id]
    if (existing) {
      await db.run('UPDATE calendar_shifts SET shift_date = ?, label = ?, start_time = ?, end_time = ?, updated_at = ? WHERE id = ?', values)
    } else {
      await db.run('INSERT INTO calendar_shifts (shift_date, label, start_time, end_time, updated_at, id) VALUES (?, ?, ?, ?, ?, ?)', values)
    }
  }
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action: 'update',
    entityType: 'calendar_cache',
    entityId: 'shifts',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    summary: `${actorLabel(actor)} synced Bruce shift blocks`,
  })
  return readFamilyCalendar(db, rangeOf(typeof input.range === 'string' ? input.range : null))
}

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

export async function handleFamilyCalendar(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  await ensureFamilyCalendar(db)
  const url = pathOf(req).replace(/^\/api\/v1/, '/api')
  const method = req.method || 'GET'
  const raw = method === 'GET' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS)
  if (!actor) return
  const query = new URL(req.url || '/', 'http://local').searchParams

  if (url === '/api/calendar' && method === 'GET') {
    json(res, 200, await readFamilyCalendar(db, rangeOf(query.get('range'))))
    return
  }
  if ((url === '/api/calendar/events' || url === '/api/calendar/sync' || url === '/api/sync/calendar') && (method === 'PUT' || method === 'POST')) {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const synced = await syncCalendarEvents(db, actor, body)
    const { bumpLiveUpdated } = await import('./live-snapshot.ts')
    await bumpLiveUpdated(db)
    json(res, 200, synced)
    return
  }
  if (url === '/api/calendar/shifts' && (method === 'PUT' || method === 'POST')) {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const synced = await syncCalendarShifts(db, actor, body)
    const { bumpLiveUpdated } = await import('./live-snapshot.ts')
    await bumpLiveUpdated(db)
    json(res, 200, synced)
    return
  }

  json(res, 404, { error: 'not_found' })
}
