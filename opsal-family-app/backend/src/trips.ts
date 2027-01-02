import type { IncomingMessage, ServerResponse } from 'node:http'
import { addMonths, budgetMath, isShiftDay, monthLabel, type AmbitionKind, type CalendarSyncStatus, type TripStatus } from '../../shared/trips.ts'
import { writeAudit, personActor } from './audit.ts'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { readFinance } from './finance.ts'
import { ingestEvent } from './hub.ts'
import { actorLabel, authorizeModuleActor, parseJsonBody, readModuleBody, type ModuleActor } from './module-auth.ts'
import { nowIso, todayInPt, uuid } from './util.ts'

export type TripAmbition = {
  id: string
  title: string
  kind: AmbitionKind
  notes: string
  targetCostUsd: number | null
}

export type TripItem = {
  id: string
  title: string
  status: TripStatus
  startDate: string | null
  endDate: string | null
  costUsd: number
  ambitionId: string | null
  calendarSyncStatus: CalendarSyncStatus
  notes: string
  createdAt: string
  updatedAt: string
}

export type TripSuggestion = {
  id: string
  title: string
  estimatedCostUsd: number
  startDate: string
  endDate: string
  windowLabel: string
  ambitionId: string | null
  ambitionTitle: string | null
  availability: 'open' | 'tight' | 'conflict'
  status: 'queued' | 'approved' | 'declined'
  notes: string
}

export type TimelineMonth = {
  month: string
  label: string
  items: TripItem[]
  openWindows: Array<{ startDate: string; endDate: string; label: string; shiftAware: boolean }>
}

export type TripsState = {
  today: string
  horizonEnd: string
  horizonStatus: 'booked' | 'in_works' | 'open'
  timeline: TimelineMonth[]
  ambitions: TripAmbition[]
  ambitionsYear: number
  budget: {
    annualBudgetUsd: number
    committedUsd: number
    spentUsd: number
    remainingUsd: number
    financeTravelPlanUsd: number
    financeTravelSpentUsd: number
    financeTravelRemainingUsd: number
    financeMonth: string
  }
  booked: TripItem[]
  suggestions: TripSuggestion[]
}

const BOT_WRITERS = new Set(['vacation-planner', 'chief-bot', 'summer-boss-bot', 'cal'])

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function money(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return null
}

function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

function weekday(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

function ambitionFromRow(row: Record<string, unknown>): TripAmbition {
  return {
    id: String(row.id),
    title: String(row.title),
    kind: String(row.kind) as AmbitionKind,
    notes: String(row.notes ?? ''),
    targetCostUsd: row.target_cost_usd == null ? null : Number(row.target_cost_usd),
  }
}

function itemFromRow(row: Record<string, unknown>): TripItem {
  return {
    id: String(row.id),
    title: String(row.title),
    status: String(row.status) as TripStatus,
    startDate: row.start_date == null ? null : String(row.start_date),
    endDate: row.end_date == null ? null : String(row.end_date),
    costUsd: Number(row.cost_usd ?? 0),
    ambitionId: row.ambition_id == null ? null : String(row.ambition_id),
    calendarSyncStatus: String(row.calendar_sync_status ?? 'not_started') as CalendarSyncStatus,
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function suggestionFromRow(row: Record<string, unknown>, ambitions: TripAmbition[]): TripSuggestion {
  const ambitionId = row.ambition_id == null ? null : String(row.ambition_id)
  return {
    id: String(row.id),
    title: String(row.title),
    estimatedCostUsd: Number(row.estimated_cost_usd ?? 0),
    startDate: String(row.start_date),
    endDate: String(row.end_date),
    windowLabel: String(row.window_label ?? ''),
    ambitionId,
    ambitionTitle: ambitions.find((item) => item.id === ambitionId)?.title ?? null,
    availability: String(row.availability ?? 'open') as TripSuggestion['availability'],
    status: String(row.status ?? 'queued') as TripSuggestion['status'],
    notes: String(row.notes ?? ''),
  }
}

async function audit(db: Db, actor: ModuleActor, action: 'create' | 'update' | 'complete' | 'approve' | 'configure', entityType: string, entityId: string, summary: string, after?: unknown) {
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: 'vacation',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    after,
    summary,
  })
}

function overlaps(start: string, end: string, otherStart: string | null, otherEnd: string | null): boolean {
  if (!otherStart || !otherEnd) return false
  return start <= otherEnd && end >= otherStart
}

export function openWindows(today: string, horizonEnd: string, booked: TripItem[]): TimelineMonth['openWindows'] {
  const windows: TimelineMonth['openWindows'] = []
  for (let cursor = today; cursor <= horizonEnd; cursor = addDays(cursor, 1)) {
    if (weekday(cursor) !== 6) continue
    const end = addDays(cursor, 1)
    if (end > horizonEnd) continue
    const conflict = booked.some((item) => (item.status === 'booked' || item.status === 'in_works') && overlaps(cursor, end, item.startDate, item.endDate))
    if (conflict) continue
    const shiftAware = !isShiftDay(cursor) && !isShiftDay(end)
    if (!shiftAware) continue
    windows.push({
      startDate: cursor,
      endDate: end,
      label: `${cursor} to ${end} · open weekend`,
      shiftAware: true,
    })
  }
  return windows
}

async function financeTravel(db: Db) {
  const snapshot = await readFinance(db)
  const travel = snapshot.groups.flatMap((group) => group.categories).find((category) => category.name === 'Travel & Vacation')
  return {
    financeTravelPlanUsd: travel?.plan ?? 0,
    financeTravelSpentUsd: travel?.actual ?? 0,
    financeTravelRemainingUsd: travel?.remaining ?? 0,
    financeMonth: snapshot.month,
  }
}

export async function ensureTrips(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS trip_settings (
      id TEXT PRIMARY KEY,
      ambitions_year INTEGER NOT NULL,
      annual_budget_usd REAL NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS trip_ambitions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      kind TEXT NOT NULL,
      notes TEXT,
      target_cost_usd REAL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trip_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      cost_usd REAL NOT NULL,
      ambition_id TEXT,
      calendar_sync_status TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trip_suggestions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      estimated_cost_usd REAL NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      window_label TEXT,
      ambition_id TEXT,
      availability TEXT NOT NULL,
      status TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `)
  const settings = await db.queryOne('SELECT id FROM trip_settings WHERE id = ?', ['current'])
  const at = nowIso()
  if (!settings) {
    await db.run('INSERT INTO trip_settings (id, ambitions_year, annual_budget_usd, updated_at, updated_by) VALUES (?, ?, ?, ?, ?)', [
      'current',
      2026,
      8640,
      at,
      'system',
    ])
  }
  const ambitionCount = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM trip_ambitions')
  if (!ambitionCount || Number(ambitionCount.n) === 0) {
    const ambitions = [
      { title: 'Spring family trip', kind: 'family_trip', notes: 'A few days away together.', cost: 1800 },
      { title: 'Monthly date night', kind: 'date_night', notes: 'Keep one easy night on the calendar.', cost: 120 },
      { title: 'Bucket-list day trip', kind: 'bucket_list', notes: 'One bigger experience this year.', cost: 400 },
    ]
    for (const ambition of ambitions) {
      await db.run('INSERT INTO trip_ambitions (id, title, kind, notes, target_cost_usd, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
        uuid(),
        ambition.title,
        ambition.kind,
        ambition.notes,
        ambition.cost,
        at,
        at,
      ])
    }
  }
  const itemCount = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM trip_items')
  if (!itemCount || Number(itemCount.n) === 0) {
    const today = todayInPt()
    await db.run(
      `INSERT INTO trip_items (id, title, status, start_date, end_date, cost_usd, ambition_id, calendar_sync_status, notes, created_at, updated_at)
       VALUES (?, ?, 'booked', ?, ?, ?, NULL, 'synced', ?, ?, ?)`,
      [uuid(), 'Neighborhood lights walk', addDays(today, 4), addDays(today, 4), 0, 'Already on the family calendar.', at, at],
    )
    await db.run(
      `INSERT INTO trip_items (id, title, status, start_date, end_date, cost_usd, ambition_id, calendar_sync_status, notes, created_at, updated_at)
       VALUES (?, ?, 'in_works', ?, ?, ?, NULL, 'queued_for_calendar', ?, ?, ?)`,
      [uuid(), 'January date night', '2027-01-16', '2027-01-16', 90, 'Holding the evening while Bruce is off shift.', at, at],
    )
  }
  const suggestionCount = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM trip_suggestions')
  if (!suggestionCount || Number(suggestionCount.n) === 0) {
    const ambitions = (await db.query('SELECT * FROM trip_ambitions')).map(ambitionFromRow)
    const family = ambitions.find((item) => item.kind === 'family_trip')
    const dateNight = ambitions.find((item) => item.kind === 'date_night')
    await db.run(
      `INSERT INTO trip_suggestions (id, title, estimated_cost_usd, start_date, end_date, window_label, ambition_id, availability, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', 'queued', ?, ?, ?)`,
      [uuid(), 'Coast weekend', 640, '2027-03-13', '2027-03-14', 'Open March weekend', family?.id ?? null, 'Fits the spring family trip ambition and remaining budget.', at, at],
    )
    await db.run(
      `INSERT INTO trip_suggestions (id, title, estimated_cost_usd, start_date, end_date, window_label, ambition_id, availability, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', 'queued', ?, ?, ?)`,
      [uuid(), 'Sunday brunch date', 80, '2027-02-07', '2027-02-07', 'Open Sunday after shift recovery', dateNight?.id ?? null, 'Low-cost date night that stays inside the travel budget.', at, at],
    )
  }
}

export async function readTrips(db: Db): Promise<TripsState> {
  await ensureTrips(db)
  const today = todayInPt()
  const horizonEnd = addMonths(today, 6)
  const settings = await db.queryOne('SELECT * FROM trip_settings WHERE id = ?', ['current'])
  const ambitions = (await db.query('SELECT * FROM trip_ambitions ORDER BY title ASC')).map(ambitionFromRow)
  const items = (await db.query('SELECT * FROM trip_items ORDER BY start_date ASC')).map(itemFromRow)
  const suggestions = (await db.query("SELECT * FROM trip_suggestions WHERE status = 'queued' ORDER BY start_date ASC")).map((row) => suggestionFromRow(row, ambitions))
  const active = items.filter((item) => item.status === 'booked' || item.status === 'in_works')
  const windows = openWindows(today, horizonEnd, items)
  const timeline: TimelineMonth[] = []
  for (let i = 0; i < 6; i += 1) {
    const monthDate = addMonths(`${today.slice(0, 7)}-01`, i)
    const month = monthDate.slice(0, 7)
    timeline.push({
      month,
      label: monthLabel(monthDate),
      items: active.filter((item) => (item.startDate ?? '').startsWith(month)),
      openWindows: windows.filter((window) => window.startDate.startsWith(month)).slice(0, 3),
    })
  }
  const finance = await financeTravel(db)
  const committedUsd = active.reduce((sum, item) => sum + item.costUsd, 0)
  const budget = {
    ...budgetMath({
      annualBudgetUsd: Number(settings?.annual_budget_usd ?? 8640),
      committedUsd,
      spentUsd: finance.financeTravelSpentUsd,
    }),
    ...finance,
  }
  const horizonStatus = items.some((item) => item.status === 'booked') ? 'booked' : items.some((item) => item.status === 'in_works') ? 'in_works' : 'open'
  return {
    today,
    horizonEnd,
    horizonStatus,
    timeline,
    ambitions,
    ambitionsYear: Number(settings?.ambitions_year ?? 2026),
    budget,
    booked: active,
    suggestions,
  }
}

export async function saveAmbitions(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<TripsState> {
  await ensureTrips(db)
  if (typeof input.annualBudgetUsd === 'number' || typeof input.ambitionsYear === 'number') {
    const current = await db.queryOne('SELECT * FROM trip_settings WHERE id = ?', ['current'])
    await db.run('UPDATE trip_settings SET ambitions_year = ?, annual_budget_usd = ?, updated_at = ?, updated_by = ? WHERE id = ?', [
      typeof input.ambitionsYear === 'number' ? input.ambitionsYear : Number(current?.ambitions_year ?? 2026),
      typeof input.annualBudgetUsd === 'number' ? input.annualBudgetUsd : Number(current?.annual_budget_usd ?? 8640),
      nowIso(),
      actorLabel(actor),
      'current',
    ])
  }
  if (Array.isArray(input.ambitions)) {
    await db.run('DELETE FROM trip_ambitions')
    const at = nowIso()
    for (const raw of input.ambitions) {
      if (!raw || typeof raw !== 'object') continue
      const row = raw as Record<string, unknown>
      const title = cleanText(row.title, 80)
      if (!title) continue
      await db.run('INSERT INTO trip_ambitions (id, title, kind, notes, target_cost_usd, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
        cleanText(row.id, 40) || uuid(),
        title,
        cleanText(row.kind, 40) || 'experience',
        cleanText(row.notes, 240),
        money(row.targetCostUsd),
        at,
        at,
      ])
    }
  }
  await audit(db, actor, 'configure', 'trip_settings', 'current', `${actorLabel(actor)} updated yearly trip ambitions and budget`)
  return readTrips(db)
}

export async function createSuggestion(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<TripSuggestion | { error: string }> {
  await ensureTrips(db)
  const title = cleanText(input.title, 80)
  const startDate = cleanText(input.startDate, 10)
  const endDate = cleanText(input.endDate, 10) || startDate
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return { error: 'title_and_date_required' }
  const id = uuid()
  const at = nowIso()
  await db.run(
    `INSERT INTO trip_suggestions (id, title, estimated_cost_usd, start_date, end_date, window_label, ambition_id, availability, status, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?)`,
    [
      id,
      title,
      money(input.estimatedCostUsd ?? input.costUsd) ?? 0,
      startDate,
      endDate,
      cleanText(input.windowLabel, 80) || `${startDate} window`,
      cleanText(input.ambitionId, 40) || null,
      cleanText(input.availability, 20) || 'open',
      cleanText(input.notes, 240),
      at,
      at,
    ],
  )
  const state = await readTrips(db)
  const suggestion = state.suggestions.find((item) => item.id === id) ?? suggestionFromRow((await db.queryOne('SELECT * FROM trip_suggestions WHERE id = ?', [id]))!, state.ambitions)
  await audit(db, actor, 'create', 'trip_suggestion', id, `${actorLabel(actor)} queued trip suggestion ${title}`, suggestion)
  return suggestion
}

export async function bookSuggestion(db: Db, actor: ModuleActor, id: string): Promise<TripItem | { error: string; status: number }> {
  await ensureTrips(db)
  const row = await db.queryOne('SELECT * FROM trip_suggestions WHERE id = ?', [id])
  if (!row) return { error: 'not_found', status: 404 }
  if (String(row.status) !== 'queued') return { error: 'not_queued', status: 409 }
  const itemId = uuid()
  const at = nowIso()
  await db.run(
    `INSERT INTO trip_items (id, title, status, start_date, end_date, cost_usd, ambition_id, calendar_sync_status, notes, created_at, updated_at)
     VALUES (?, ?, 'booked', ?, ?, ?, ?, 'queued_for_calendar', ?, ?, ?)`,
    [itemId, String(row.title), String(row.start_date), String(row.end_date), Number(row.estimated_cost_usd ?? 0), row.ambition_id == null ? null : String(row.ambition_id), String(row.notes ?? ''), at, at],
  )
  await db.run("UPDATE trip_suggestions SET status = 'approved', updated_at = ? WHERE id = ?", [at, id])
  await ingestEvent(db, {
    type: 'trip.booked',
    payload: {
      tripId: itemId,
      title: String(row.title),
      startDate: String(row.start_date),
      endDate: String(row.end_date),
      costUsd: Number(row.estimated_cost_usd ?? 0),
      calendar: 'shared_family',
    },
    moduleSlot: 'vacation',
    tags: ['trip'],
    source: actor.kind === 'person' ? { kind: 'app', personId: actor.personId, surface: 'web' } : { kind: 'bot', botId: actor.botId },
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
  })
  const item = itemFromRow((await db.queryOne('SELECT * FROM trip_items WHERE id = ?', [itemId]))!)
  await audit(db, actor, 'approve', 'trip_item', itemId, `${actorLabel(actor)} approved and booked ${item.title}`, item)
  return item
}

export async function confirmCalendar(db: Db, actor: ModuleActor, id: string, status: CalendarSyncStatus): Promise<TripItem | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM trip_items WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  await db.run('UPDATE trip_items SET calendar_sync_status = ?, updated_at = ? WHERE id = ?', [status, nowIso(), id])
  const item = itemFromRow((await db.queryOne('SELECT * FROM trip_items WHERE id = ?', [id]))!)
  await audit(db, actor, 'update', 'trip_item', id, `${actorLabel(actor)} updated calendar sync for ${item.title}`, item)
  return item
}

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

export async function handleTrips(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  await ensureTrips(db)
  const url = pathOf(req).replace(/^\/api\/v1/, '/api')
  const method = req.method || 'GET'
  const raw = method === 'GET' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS)
  if (!actor) return

  if ((url === '/api/trips' || url === '/api/vacation') && method === 'GET') {
    json(res, 200, await readTrips(db))
    return
  }
  if ((url === '/api/trips/ambitions' || url === '/api/trips/budget') && method === 'GET') {
    const state = await readTrips(db)
    json(res, 200, { ambitionsYear: state.ambitionsYear, ambitions: state.ambitions, budget: state.budget })
    return
  }
  if ((url === '/api/trips/ambitions' || url === '/api/trips/budget') && (method === 'PUT' || method === 'PATCH' || method === 'POST')) {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    json(res, 200, await saveAmbitions(db, actor, body))
    return
  }
  if (url === '/api/trips/availability' && method === 'GET') {
    const state = await readTrips(db)
    json(res, 200, { today: state.today, horizonEnd: state.horizonEnd, timeline: state.timeline, horizonStatus: state.horizonStatus })
    return
  }
  if (url === '/api/trips/suggestions' && method === 'GET') {
    json(res, 200, (await readTrips(db)).suggestions)
    return
  }
  if (url === '/api/trips/suggestions' && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const created = await createSuggestion(db, actor, body)
    if ('error' in created) return json(res, 400, created)
    json(res, 201, created)
    return
  }
  const bookMatch = url.match(/^\/api\/trips\/suggestions\/([^/]+)\/book$/)
  if (bookMatch && method === 'POST') {
    const booked = await bookSuggestion(db, actor, bookMatch[1])
    if ('error' in booked) return json(res, booked.status, { error: booked.error })
    json(res, 200, booked)
    return
  }
  const calendarMatch = url.match(/^\/api\/trips\/items\/([^/]+)\/calendar$/)
  if (calendarMatch && method === 'POST') {
    const body = parseJsonBody(raw) ?? {}
    const status = body.status === 'synced' || body.status === 'failed' || body.status === 'queued_for_calendar' ? body.status : 'synced'
    const updated = await confirmCalendar(db, actor, calendarMatch[1], status)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }

  json(res, 404, { error: 'not_found' })
}
