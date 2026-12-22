import type { IncomingMessage, ServerResponse } from 'node:http'
import { addDays, urgencyForDate, urgencyRank, type SpotlightAction, type SpotlightOwner, type SpotlightUrgency } from '../../shared/spotlight.ts'
import { shouldSurfaceMaintenance } from '../../shared/maintenance.ts'
import { writeAudit, personActor } from './audit.ts'
import { json } from './auth.ts'
import { readBuySell } from './buysell.ts'
import type { Db } from './db.ts'
import { logVisit, patchVaccine, readHealthcare } from './healthcare.ts'
import { completeMaintenance, patchTodo, readTodosMaintenance } from './maintenance.ts'
import { actorLabel, authorizeModuleActor, parseJsonBody, readModuleBody, type ModuleActor } from './module-auth.ts'
import { readTrips } from './trips.ts'
import { nowIso, todayInPt } from './util.ts'

export type SpotlightItem = {
  id: string
  title: string
  urgency: SpotlightUrgency
  dueDate: string | null
  moduleId: string
  moduleLabel: string
  owner: SpotlightOwner
  action: SpotlightAction
  sourceKind: 'todo' | 'maintenance' | 'buysell' | 'healthcare_visit' | 'healthcare_vaccine' | 'trip' | 'trip_suggestion'
  sourceId: string
}

export type SpotlightState = {
  today: string
  items: SpotlightItem[]
  previewCount: number
}

const BOT_WRITERS = new Set(['chief-bot', 'summer-boss-bot', 'cal', 'mark', 'maintenance', 'healthcare', 'vacation-planner'])
const PREVIEW_COUNT = 6

function ownerOf(value: string | null | undefined): SpotlightOwner {
  return value === 'bruce' || value === 'summer' ? value : 'shared'
}

async function ensureSpotlight(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS spotlight_dismissals (
      id TEXT PRIMARY KEY,
      dismissed_at TEXT NOT NULL,
      dismissed_by TEXT
    );
  `)
}

function sortItems(items: SpotlightItem[]): SpotlightItem[] {
  return [...items].sort((a, b) => {
    const urgency = urgencyRank(a.urgency) - urgencyRank(b.urgency)
    if (urgency !== 0) return urgency
    return (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31')
  })
}

export async function readSpotlight(db: Db): Promise<SpotlightState> {
  await ensureSpotlight(db)
  const today = todayInPt()
  const dismissed = new Set((await db.query('SELECT id FROM spotlight_dismissals')).map((row) => String(row.id)))
  const items: SpotlightItem[] = []

  const todos = await readTodosMaintenance(db)
  const linkedMaintenance = new Set(todos.maintenance.filter((item) => item.todoId).map((item) => item.todoId))
  for (const todo of todos.todos) {
    if (todo.status === 'done') continue
    if (todo.snoozedUntil && todo.snoozedUntil > today) continue
    if (todo.maintenanceId && linkedMaintenance.has(todo.id)) continue
    const urgency = urgencyForDate(todo.dueDate, today)
    if (!urgency) continue
    items.push({
      id: `todo:${todo.id}`,
      title: todo.title,
      urgency,
      dueDate: todo.dueDate,
      moduleId: 'todos',
      moduleLabel: 'To-Dos',
      owner: ownerOf(todo.ownerId),
      action: 'done',
      sourceKind: 'todo',
      sourceId: todo.id,
    })
  }

  for (const item of todos.maintenance) {
    const inWindow = shouldSurfaceMaintenance({
      status: item.status,
      nextDueDate: item.nextDueDate,
      leadWindowDays: item.leadWindowDays,
      snoozedUntil: item.snoozedUntil,
      today,
    })
    if (!inWindow) continue
    const urgency = urgencyForDate(item.nextDueDate, today) ?? (item.nextDueDate < today ? 'overdue' : 'soon')
    items.push({
      id: `maintenance:${item.id}`,
      title: `${item.assetName}: ${item.task}`,
      urgency: item.nextDueDate < today ? 'overdue' : item.nextDueDate === today ? 'today' : urgency,
      dueDate: item.nextDueDate,
      moduleId: 'todos',
      moduleLabel: 'Maintenance',
      owner: ownerOf(item.assignedTo),
      action: 'done',
      sourceKind: 'maintenance',
      sourceId: item.id,
    })
  }

  const buysell = await readBuySell(db)
  for (const approval of buysell.pendingApprovals) {
    items.push({
      id: `buysell:${approval.dispatchId}`,
      title: approval.title,
      urgency: 'today',
      dueDate: today,
      moduleId: 'purchases',
      moduleLabel: 'Buy & Sell',
      owner: 'shared',
      action: 'review',
      sourceKind: 'buysell',
      sourceId: approval.dispatchId,
    })
  }

  const health = await readHealthcare(db)
  for (const visit of health.visits) {
    const urgency = urgencyForDate(visit.nextDueDate, today)
    if (!urgency) continue
    items.push({
      id: `healthcare_visit:${visit.id}`,
      title: `${visit.personName}: ${visit.title}`,
      urgency,
      dueDate: visit.nextDueDate,
      moduleId: 'healthcare',
      moduleLabel: 'Healthcare',
      owner: visit.personId === 'bruce' || visit.personId === 'summer' ? visit.personId : 'shared',
      action: 'done',
      sourceKind: 'healthcare_visit',
      sourceId: visit.id,
    })
  }
  for (const vaccine of health.vaccines) {
    if (vaccine.status === 'completed') continue
    const urgency = urgencyForDate(vaccine.plannedTargetDate, today)
    if (!urgency) continue
    items.push({
      id: `healthcare_vaccine:${vaccine.id}`,
      title: `${vaccine.personName}: ${vaccine.vaccine}`,
      urgency,
      dueDate: vaccine.plannedTargetDate,
      moduleId: 'healthcare',
      moduleLabel: 'Healthcare',
      owner: 'shared',
      action: 'done',
      sourceKind: 'healthcare_vaccine',
      sourceId: vaccine.id,
    })
  }

  const trips = await readTrips(db)
  for (const trip of trips.booked) {
    const urgency = urgencyForDate(trip.startDate, today)
    if (!urgency) continue
    items.push({
      id: `trip:${trip.id}`,
      title: trip.title,
      urgency,
      dueDate: trip.startDate,
      moduleId: 'vacation',
      moduleLabel: 'Trips',
      owner: 'shared',
      action: 'review',
      sourceKind: 'trip',
      sourceId: trip.id,
    })
  }
  for (const suggestion of trips.suggestions) {
    items.push({
      id: `trip_suggestion:${suggestion.id}`,
      title: suggestion.title,
      urgency: 'soon',
      dueDate: suggestion.startDate,
      moduleId: 'vacation',
      moduleLabel: 'Trips',
      owner: 'shared',
      action: 'review',
      sourceKind: 'trip_suggestion',
      sourceId: suggestion.id,
    })
  }

  return {
    today,
    items: sortItems(items.filter((item) => !dismissed.has(item.id))),
    previewCount: PREVIEW_COUNT,
  }
}

export async function dismissSpotlight(db: Db, actor: ModuleActor, id: string): Promise<SpotlightState> {
  await ensureSpotlight(db)
  const existing = await db.queryOne('SELECT id FROM spotlight_dismissals WHERE id = ?', [id])
  if (!existing) {
    await db.run('INSERT INTO spotlight_dismissals (id, dismissed_at, dismissed_by) VALUES (?, ?, ?)', [id, nowIso(), actorLabel(actor)])
  }
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action: 'update',
    entityType: 'spotlight_item',
    entityId: id,
    via: actor.kind === 'bot' ? 'bot' : 'web',
    summary: `${actorLabel(actor)} dismissed a Needs Attention item`,
  })
  return readSpotlight(db)
}

export async function completeSpotlight(db: Db, actor: ModuleActor, id: string): Promise<SpotlightState | { error: string; status: number }> {
  const [kind, sourceId] = id.split(':')
  if (!kind || !sourceId) return { error: 'invalid_id', status: 400 }
  if (kind === 'todo') {
    const updated = await patchTodo(db, actor, sourceId, { status: 'done' })
    if ('error' in updated) return updated
  } else if (kind === 'maintenance') {
    const updated = await completeMaintenance(db, actor, sourceId)
    if ('error' in updated) return updated
  } else if (kind === 'healthcare_visit') {
    const updated = await logVisit(db, actor, sourceId, { lastVisit: todayInPt(), nextDueDate: addDays(todayInPt(), 365) })
    if ('error' in updated) return updated
  } else if (kind === 'healthcare_vaccine') {
    const updated = await patchVaccine(db, actor, sourceId, { status: 'completed', completedDate: todayInPt() })
    if ('error' in updated) return updated
  } else {
    return { error: 'review_required', status: 409 }
  }
  return readSpotlight(db)
}

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

export async function handleSpotlight(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  const url = pathOf(req).replace(/^\/api\/v1/, '/api')
  const method = req.method || 'GET'
  const raw = method === 'GET' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS)
  if (!actor) return

  if (url === '/api/spotlight' && method === 'GET') {
    json(res, 200, await readSpotlight(db))
    return
  }
  const dismissMatch = url.match(/^\/api\/spotlight\/([^/]+)\/dismiss$/)
  if (dismissMatch && method === 'POST') {
    json(res, 200, await dismissSpotlight(db, actor, decodeURIComponent(dismissMatch[1])))
    return
  }
  const doneMatch = url.match(/^\/api\/spotlight\/([^/]+)\/done$/)
  if (doneMatch && method === 'POST') {
    const updated = await completeSpotlight(db, actor, decodeURIComponent(doneMatch[1]))
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  if (method !== 'GET' && method !== 'POST') {
    json(res, 405, { error: 'method_not_allowed' })
    return
  }
  parseJsonBody(raw)
  json(res, 404, { error: 'not_found' })
}
