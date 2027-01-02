import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  addDays,
  buildMaintenanceIcs,
  nextDueDate,
  priorityRank,
  shouldSurfaceMaintenance,
  type CalendarSyncStatus,
  type MaintenanceCategory,
  type MaintenanceStatus,
  type TodoOwner,
  type TodoPriority,
} from '../../shared/maintenance.ts'
import { writeAudit, personActor } from './audit.ts'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { ingestEvent } from './hub.ts'
import {
  durationOf,
  helperBotOf,
  httpUrlOf,
  kidOf,
  scopeOf,
  type HelperBotId,
  type KidId,
  type TodoDuration,
  type TodoScope,
} from '../../shared/todo-triage.ts'
import { actorLabel, authorizeModuleActor, parseJsonBody, readModuleBody, type ModuleActor } from './module-auth.ts'
import { asArray, nowIso, parseJson, todayInPt, uuid } from './util.ts'

export type FamilyTodo = {
  id: string
  title: string
  status: string
  tags: string[]
  ownerId: TodoOwner
  assignee: TodoOwner | 'bot' | KidId
  scope: TodoScope
  botLane: 'none' | 'pending' | 'approved'
  priority: TodoPriority
  dueDate: string | null
  snoozedUntil: string | null
  maintenanceId: string | null
  maintenanceBadge: boolean
  notes: string
  timeframe: string
  module: string | null
  moduleId: string | null
  durationMinutes: TodoDuration
  helperBot: HelperBotId | null
  dailyTop: boolean
  link: string | null
  imageUrl: string | null
  sortOrder: number
  scheduledDate: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export type MaintenanceItem = {
  id: string
  assetName: string
  task: string
  category: MaintenanceCategory
  intervalDays: number
  lastCompletedDate: string | null
  nextDueDate: string
  leadWindowDays: number
  assignedTo: TodoOwner
  notes: string
  status: MaintenanceStatus
  template: boolean
  calendarSyncStatus: CalendarSyncStatus
  snoozedUntil: string | null
  todoId: string | null
  createdAt: string
  updatedAt: string
}

export type MaintenanceHistory = {
  id: string
  maintenanceId: string
  completedOn: string
  completedBy: string
  notes: string
}

export type TodosMaintenanceState = {
  today: string
  todos: FamilyTodo[]
  maintenance: MaintenanceItem[]
  templates: MaintenanceItem[]
  history: MaintenanceHistory[]
  calendar: Array<{ id: string; title: string; date: string; calendarSyncStatus: CalendarSyncStatus }>
}

const BOT_WRITERS = new Set(['chief-bot', 'summer-boss-bot', 'cal', 'mark', 'maintenance'])

const STARTER_TEMPLATES: Array<{
  assetName: string
  task: string
  category: MaintenanceCategory
  intervalDays: number
  leadWindowDays: number
  assignedTo: TodoOwner
  notes: string
  activate?: boolean
  lastCompletedOffset?: number
}> = [
  { assetName: 'Family car', task: 'Tire rotation', category: 'vehicles', intervalDays: 180, leadWindowDays: 14, assignedTo: 'bruce', notes: 'Starter template. Confirm tire size before booking.' },
  { assetName: 'Family car', task: 'Oil change / car servicing', category: 'vehicles', intervalDays: 180, leadWindowDays: 14, assignedTo: 'bruce', notes: 'Starter template. Add the exact oil spec when you activate it.' },
  { assetName: 'Family car', task: 'Wiper blades', category: 'vehicles', intervalDays: 365, leadWindowDays: 21, assignedTo: 'shared', notes: 'Starter template.' },
  { assetName: 'Washer', task: 'Washer tub clean', category: 'appliances', intervalDays: 30, leadWindowDays: 7, assignedTo: 'summer', notes: 'Starter template.', activate: true, lastCompletedOffset: -28 },
  { assetName: 'Dryer', task: 'Dryer vent cleanout', category: 'appliances', intervalDays: 180, leadWindowDays: 14, assignedTo: 'bruce', notes: 'Starter template.' },
  { assetName: 'Dishwasher', task: 'Dishwasher filter / descale', category: 'appliances', intervalDays: 90, leadWindowDays: 10, assignedTo: 'summer', notes: 'Starter template.' },
  { assetName: 'Fridge', task: 'Fridge coil / water filter', category: 'appliances', intervalDays: 180, leadWindowDays: 14, assignedTo: 'shared', notes: 'Starter template. Add the filter part number when you activate it.' },
  { assetName: 'HVAC', task: 'HVAC filter change', category: 'home_hvac', intervalDays: 90, leadWindowDays: 14, assignedTo: 'bruce', notes: 'Starter template. Add the exact filter size when you activate it.', activate: true, lastCompletedOffset: -80 },
  { assetName: 'Home', task: 'Gutters', category: 'home_hvac', intervalDays: 180, leadWindowDays: 21, assignedTo: 'bruce', notes: 'Starter template.' },
  { assetName: 'Home', task: 'Smoke / CO detector batteries', category: 'home_hvac', intervalDays: 365, leadWindowDays: 21, assignedTo: 'shared', notes: 'Starter template.' },
  { assetName: 'Home', task: 'Water heater flush', category: 'home_hvac', intervalDays: 365, leadWindowDays: 21, assignedTo: 'bruce', notes: 'Starter template.' },
  { assetName: 'Yard', task: 'Yard / seasonal', category: 'home_hvac', intervalDays: 90, leadWindowDays: 14, assignedTo: 'shared', notes: 'Starter template.' },
]

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function ownerOf(value: unknown, fallback: TodoOwner = 'shared'): TodoOwner {
  return value === 'bruce' || value === 'summer' || value === 'shared' ? value : fallback
}

function ownerDb(owner: TodoOwner): string | null {
  return owner === 'shared' ? null : owner
}

function priorityOf(value: unknown): TodoPriority {
  if (value === 'medium') return 'normal'
  return value === 'high' || value === 'low' || value === 'normal' ? value : 'normal'
}

function categoryOf(value: unknown): MaintenanceCategory {
  return value === 'vehicles' || value === 'appliances' || value === 'home_hvac' || value === 'custom' ? value : 'custom'
}

function daysOf(value: unknown, fallback: number): number {
  const next = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(next) && next > 0 ? Math.round(next) : fallback
}

function dateOf(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}

function tagsParam(db: Db, tags: string[]) {
  return db.dialect === 'sqlite' ? jsonParam(db, tags) : `{${tags.join(',')}}`
}

function todoFromRow(row: Record<string, unknown>): FamilyTodo {
  const data = parseJson<Record<string, unknown>>(row.data, {})
  const tags = asArray(row.tags)
  return {
    id: String(row.id),
    title: String(row.title),
    status: String(row.status),
    tags,
    ownerId: ownerOf(row.owner_id, 'shared'),
    assignee: data.assignee === 'bot' ? 'bot' : kidOf(data.assignee) ?? ownerOf(row.owner_id, 'shared'),
    scope: scopeOf(data.scope),
    botLane: data.botLane === 'approved' ? 'approved' : data.assignee === 'bot' ? 'pending' : 'none',
    priority: priorityOf(data.priority),
    dueDate: dateOf(data.dueDate),
    snoozedUntil: dateOf(data.snoozedUntil),
    maintenanceId: typeof data.maintenanceId === 'string' ? data.maintenanceId : null,
    maintenanceBadge: tags.includes('maintenance') || typeof data.maintenanceId === 'string',
    notes: typeof data.notes === 'string' ? data.notes : '',
    timeframe: typeof data.timeframe === 'string' ? data.timeframe : 'other',
    module: typeof data.module === 'string' ? data.module : null,
    moduleId: typeof data.moduleId === 'string' ? data.moduleId : null,
    durationMinutes: durationOf(data.durationMinutes),
    helperBot: helperBotOf(data.helperBot),
    dailyTop: data.dailyTop === true,
    link: httpUrlOf(data.link),
    imageUrl: httpUrlOf(data.imageUrl),
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 100000,
    scheduledDate: dateOf(data.scheduledDate),
    completedAt: typeof data.completedAt === 'string' ? data.completedAt : String(row.status) === 'done' ? String(row.updated_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function maintenanceFromRow(row: Record<string, unknown>): MaintenanceItem {
  return {
    id: String(row.id),
    assetName: String(row.asset_name),
    task: String(row.task),
    category: categoryOf(row.category),
    intervalDays: Number(row.interval_days),
    lastCompletedDate: row.last_completed_date == null ? null : String(row.last_completed_date),
    nextDueDate: String(row.next_due_date),
    leadWindowDays: Number(row.lead_window_days),
    assignedTo: ownerOf(row.assigned_to),
    notes: String(row.notes ?? ''),
    status: String(row.status) as MaintenanceStatus,
    template: String(row.status) === 'template',
    calendarSyncStatus: String(row.calendar_sync_status ?? 'not_started') as CalendarSyncStatus,
    snoozedUntil: row.snoozed_until == null ? null : String(row.snoozed_until),
    todoId: row.todo_id == null ? null : String(row.todo_id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

async function audit(db: Db, actor: ModuleActor, action: 'create' | 'update' | 'complete' | 'configure', entityType: string, entityId: string, summary: string, after?: unknown) {
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: 'todos',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    after,
    summary,
  })
}

export async function ensureMaintenance(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS maintenance_items (
      id TEXT PRIMARY KEY,
      asset_name TEXT NOT NULL,
      task TEXT NOT NULL,
      category TEXT NOT NULL,
      interval_days INTEGER NOT NULL,
      last_completed_date TEXT,
      next_due_date TEXT NOT NULL,
      lead_window_days INTEGER NOT NULL,
      assigned_to TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL,
      calendar_sync_status TEXT NOT NULL,
      snoozed_until TEXT,
      todo_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS maintenance_history (
      id TEXT PRIMARY KEY,
      maintenance_id TEXT NOT NULL,
      completed_on TEXT NOT NULL,
      completed_by TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL
    );
  `)
  const count = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM maintenance_items')
  if (!count || Number(count.n) === 0) {
    const today = todayInPt()
    const at = nowIso()
    for (const template of STARTER_TEMPLATES) {
      const lastCompleted = template.activate ? addDays(today, template.lastCompletedOffset ?? -template.intervalDays) : null
      const status: MaintenanceStatus = template.activate ? 'active' : 'template'
      await db.run(
        `INSERT INTO maintenance_items (id, asset_name, task, category, interval_days, last_completed_date, next_due_date, lead_window_days, assigned_to, notes, status, calendar_sync_status, snoozed_until, todo_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_started', NULL, NULL, ?, ?)`,
        [
          uuid(),
          template.assetName,
          template.task,
          template.category,
          template.intervalDays,
          lastCompleted,
          nextDueDate(lastCompleted, template.intervalDays, today),
          template.leadWindowDays,
          template.assignedTo,
          template.notes,
          status,
          at,
          at,
        ],
      )
    }
  }
  await surfaceDueMaintenance(db)
}

async function upsertSurfacedTodo(db: Db, item: MaintenanceItem, today: string): Promise<string> {
  const title = `${item.assetName}: ${item.task}`
  const data = {
    priority: item.nextDueDate <= today ? 'high' : 'normal',
    dueDate: item.nextDueDate,
    maintenanceId: item.id,
    notes: item.notes,
    source: 'maintenance',
  }
  if (item.todoId) {
    const existing = await db.queryOne('SELECT * FROM module_items WHERE id = ? AND deleted_at IS NULL', [item.todoId])
    if (existing) {
      const previous = parseJson<Record<string, unknown>>(existing.data, {})
      await db.run(
        'UPDATE module_items SET title = ?, status = ?, tags = ?, data = ?, owner_id = ?, updated_at = ? WHERE id = ?',
        [
          String(existing.title || title),
          'open',
          tagsParam(db, Array.from(new Set([...asArray(existing.tags), 'maintenance', 'home']))),
          jsonParam(db, { ...previous, ...data, notes: previous.notes || data.notes }),
          existing.owner_id == null ? ownerDb(item.assignedTo) : String(existing.owner_id),
          nowIso(),
          item.todoId,
        ],
      )
      return item.todoId
    }
  }
  const id = uuid()
  const at = nowIso()
  await db.run(
    `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, updated_by_kind, updated_by_person, created_at, updated_at)
     VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, ?, 1, 'system', NULL, 'system', NULL, ?, ?)`,
    [id, title, tagsParam(db, ['maintenance', 'home']), jsonParam(db, data), ownerDb(item.assignedTo), at, at],
  )
  await db.run('UPDATE maintenance_items SET todo_id = ?, updated_at = ? WHERE id = ?', [id, at, item.id])
  return id
}

export async function surfaceDueMaintenance(db: Db): Promise<void> {
  const today = todayInPt()
  const rows = (await db.query('SELECT * FROM maintenance_items')).map(maintenanceFromRow)
  for (const item of rows) {
    const due = shouldSurfaceMaintenance({
      status: item.status,
      nextDueDate: item.nextDueDate,
      leadWindowDays: item.leadWindowDays,
      snoozedUntil: item.snoozedUntil,
      today,
    })
    if (due) {
      await upsertSurfacedTodo(db, item, today)
    } else if (item.todoId) {
      const linked = await db.queryOne('SELECT data FROM module_items WHERE id = ?', [item.todoId])
      const data = parseJson<Record<string, unknown>>(linked?.data, {})
      if (data.seed) continue
      const doneAt = nowIso()
      await db.run("UPDATE module_items SET status = 'done', data = ?, updated_at = ? WHERE id = ? AND status != 'done'", [
        jsonParam(db, { ...data, completedAt: typeof data.completedAt === 'string' ? data.completedAt : doneAt }),
        doneAt,
        item.todoId,
      ])
    }
  }
}

export async function readTodosMaintenance(db: Db): Promise<TodosMaintenanceState> {
  await ensureMaintenance(db)
  const today = todayInPt()
  const todos = (await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL")).map(todoFromRow)
  const visible = todos
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'done' ? 1 : -1
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder
      return a.createdAt.localeCompare(b.createdAt)
    })
  const maintenance = (await db.query("SELECT * FROM maintenance_items WHERE status != 'template' ORDER BY next_due_date ASC")).map(maintenanceFromRow)
  const templates = (await db.query("SELECT * FROM maintenance_items WHERE status = 'template' ORDER BY category ASC, task ASC")).map(maintenanceFromRow)
  const history = (await db.query('SELECT * FROM maintenance_history ORDER BY completed_on DESC, created_at DESC')).map((row) => ({
    id: String(row.id),
    maintenanceId: String(row.maintenance_id),
    completedOn: String(row.completed_on),
    completedBy: String(row.completed_by),
    notes: String(row.notes ?? ''),
  }))
  return {
    today,
    todos: visible,
    maintenance,
    templates,
    history,
    calendar: maintenance
      .filter((item) => item.status === 'active')
      .map((item) => ({
        id: item.id,
        title: `${item.assetName}: ${item.task}`,
        date: item.nextDueDate,
        calendarSyncStatus: item.calendarSyncStatus,
      })),
  }
}

export async function createTodo(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<FamilyTodo | { error: string }> {
  const title = cleanText(input.title, 120)
  if (!title) return { error: 'title_required' }
  const id = uuid()
  const at = nowIso()
  const tags = Array.isArray(input.tags) ? input.tags.map(String) : []
  const dueDate = dateOf(input.dueDate)
  const kid = kidOf(input.assignee)
  const assigneeBot = input.assignee === 'bot' || input.ownerId === 'bot'
  const data = {
    priority: input.priority != null ? priorityOf(input.priority) : 'normal',
    dueDate,
    notes: cleanText(input.notes, 500),
    assignee: assigneeBot ? 'bot' : kid ?? undefined,
    botLane: assigneeBot ? 'pending' : undefined,
    durationMinutes: input.durationMinutes != null ? durationOf(input.durationMinutes) : 15,
    helperBot: helperBotOf(input.helperBot),
    scope: scopeOf(input.scope),
    dailyTop: false,
    link: httpUrlOf(input.link),
    imageUrl: httpUrlOf(input.imageUrl),
    timeframe: typeof input.timeframe === 'string' ? input.timeframe : 'soon',
    module: typeof input.module === 'string' ? input.module : null,
    sortOrder: typeof input.sortOrder === 'number' ? input.sortOrder : 0,
    scheduledDate: dateOf(input.scheduledDate),
    completedAt: null,
  }
  await db.run(
    `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
     VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      title,
      tagsParam(db, tags),
      jsonParam(db, data),
      ownerDb(
        assigneeBot || kid
          ? 'shared'
          : ownerOf(input.ownerId ?? (input.assignee === 'bruce' || input.assignee === 'summer' || input.assignee === 'shared' ? input.assignee : 'shared'), 'shared'),
      ),
      actor.kind === 'bot' ? 'bot' : 'person',
      actor.kind === 'person' ? actor.personId : null,
      actor.kind === 'bot' ? actor.botId : null,
      actor.kind === 'bot' ? 'bot' : 'person',
      actor.kind === 'person' ? actor.personId : null,
      actor.kind === 'bot' ? actor.botId : null,
      at,
      at,
    ],
  )
  const todo = todoFromRow((await db.queryOne('SELECT * FROM module_items WHERE id = ?', [id]))!)
  await ingestEvent(db, {
    type: tags.length ? 'todo.tagged' : 'todo.created',
    payload: { todoId: id, title, itemName: title },
    moduleSlot: 'todos',
    tags,
    source: actor.kind === 'person' ? { kind: 'app', personId: actor.personId, surface: 'web' } : { kind: 'bot', botId: actor.botId },
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
  })
  await audit(db, actor, 'create', 'family_todo', id, `${actorLabel(actor)} added ${title}`, todo)
  return todo
}

export async function patchTodo(db: Db, actor: ModuleActor, id: string, input: Record<string, unknown>): Promise<FamilyTodo | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM module_items WHERE id = ? AND deleted_at IS NULL', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const todo = todoFromRow(current)
  const data = parseJson<Record<string, unknown>>(current.data, {})
  if (input.dailyTop === true && !todo.dailyTop) {
    const pinned = (await db.query("SELECT data FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL AND status != 'done'")).filter((row) => parseJson<Record<string, unknown>>(row.data, {}).dailyTop === true)
    if (pinned.length >= 3) return { error: 'daily_top_full', status: 409 }
  }
  const next = {
    ...data,
    priority: input.priority != null ? priorityOf(input.priority) : todo.priority,
    dueDate: input.dueDate !== undefined ? dateOf(input.dueDate) : todo.dueDate,
    notes: input.notes != null ? cleanText(input.notes, 500) : todo.notes,
    durationMinutes: input.durationMinutes != null ? durationOf(input.durationMinutes) : todo.durationMinutes,
    helperBot: input.helperBot !== undefined ? helperBotOf(input.helperBot) : todo.helperBot,
    dailyTop: input.dailyTop === true ? true : input.dailyTop === false ? false : todo.dailyTop,
    link: input.link !== undefined ? httpUrlOf(input.link) : todo.link,
    imageUrl: input.imageUrl !== undefined ? httpUrlOf(input.imageUrl) : todo.imageUrl,
    timeframe: typeof input.timeframe === 'string' ? input.timeframe : todo.timeframe,
    module: input.module !== undefined ? (typeof input.module === 'string' ? input.module : null) : todo.module,
    scope: input.scope != null ? scopeOf(input.scope) : todo.scope,
    sortOrder: typeof input.sortOrder === 'number' ? input.sortOrder : todo.sortOrder,
    scheduledDate: input.scheduledDate === null ? null : input.scheduledDate !== undefined ? dateOf(input.scheduledDate) : todo.scheduledDate,
    completedAt:
      (typeof input.status === 'string' ? input.status : todo.status) === 'done'
        ? typeof data.completedAt === 'string'
          ? data.completedAt
          : nowIso()
        : null,
    snoozedUntil: input.snoozedUntil === null ? null : input.snoozedUntil !== undefined ? dateOf(input.snoozedUntil) : todo.snoozedUntil,
    assignee: input.assignee === 'bot' || input.ownerId === 'bot' ? 'bot' : kidOf(input.assignee) ? kidOf(input.assignee) : input.assignee === 'bruce' || input.assignee === 'summer' || input.assignee === 'shared' || input.ownerId === 'bruce' || input.ownerId === 'summer' || input.ownerId === 'shared' ? undefined : data.assignee,
    botLane:
      input.botLane === 'approved' || input.botLane === 'pending' || input.botLane === 'none'
        ? input.botLane
        : input.assignee === 'bot' || input.ownerId === 'bot'
          ? 'pending'
          : input.assignee != null || input.ownerId != null
            ? 'none'
            : data.botLane,
  }
  const status = typeof input.status === 'string' ? input.status : todo.status
  await db.run(
    'UPDATE module_items SET title = ?, status = ?, tags = ?, data = ?, owner_id = ?, version = version + 1, updated_at = ? WHERE id = ?',
    [
      cleanText(input.title, 120) || todo.title,
      status,
      tagsParam(db, Array.isArray(input.tags) ? input.tags.map(String) : todo.tags),
      jsonParam(db, next),
      ownerDb(input.ownerId === 'bot' || input.assignee === 'bot' || kidOf(input.assignee) ? 'shared' : ownerOf(input.ownerId ?? input.assignee, todo.ownerId)),
      nowIso(),
      id,
    ],
  )
  if (status === 'done' && todo.status !== 'done' && todo.maintenanceId) {
    await completeMaintenance(db, actor, todo.maintenanceId, { fromTodo: true })
  }
  if (todo.maintenanceId && input.snoozedUntil !== undefined) {
    await db.run('UPDATE maintenance_items SET snoozed_until = ?, updated_at = ? WHERE id = ?', [next.snoozedUntil, nowIso(), todo.maintenanceId])
    await surfaceDueMaintenance(db)
  }
  const updated = todoFromRow((await db.queryOne('SELECT * FROM module_items WHERE id = ?', [id]))!)
  await audit(db, actor, status === 'done' ? 'complete' : 'update', 'family_todo', id, `${actorLabel(actor)} updated ${updated.title}`, updated)
  return updated
}

export async function snoozeTodo(db: Db, actor: ModuleActor, id: string, until?: string): Promise<FamilyTodo | { error: string; status: number }> {
  const snoozedUntil = dateOf(until) ?? addDays(todayInPt(), 1)
  const patched = await patchTodo(db, actor, id, { snoozedUntil })
  if ('error' in patched) return patched
  if (patched.maintenanceId) {
    await db.run('UPDATE maintenance_items SET snoozed_until = ?, updated_at = ? WHERE id = ?', [snoozedUntil, nowIso(), patched.maintenanceId])
  }
  return patched
}

export async function createMaintenance(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<MaintenanceItem | { error: string }> {
  await ensureMaintenance(db)
  const assetName = cleanText(input.assetName, 80)
  const task = cleanText(input.task, 80)
  if (!assetName || !task) return { error: 'asset_and_task_required' }
  const today = todayInPt()
  const intervalDays = daysOf(input.intervalDays, 90)
  const lastCompletedDate = dateOf(input.lastCompletedDate)
  const id = uuid()
  const at = nowIso()
  await db.run(
    `INSERT INTO maintenance_items (id, asset_name, task, category, interval_days, last_completed_date, next_due_date, lead_window_days, assigned_to, notes, status, calendar_sync_status, snoozed_until, todo_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'queued_for_calendar', NULL, NULL, ?, ?)`,
    [
      id,
      assetName,
      task,
      categoryOf(input.category),
      intervalDays,
      lastCompletedDate,
      dateOf(input.nextDueDate) ?? nextDueDate(lastCompletedDate, intervalDays, today),
      daysOf(input.leadWindowDays, 14),
      ownerOf(input.assignedTo),
      cleanText(input.notes, 240),
      at,
      at,
    ],
  )
  await surfaceDueMaintenance(db)
  const item = maintenanceFromRow((await db.queryOne('SELECT * FROM maintenance_items WHERE id = ?', [id]))!)
  await ingestEvent(db, {
    type: 'maintenance.calendar_sync',
    payload: { maintenanceId: id, title: `${item.assetName}: ${item.task}`, date: item.nextDueDate, calendar: 'shared_family' },
    moduleSlot: 'todos',
    tags: ['maintenance'],
    source: actor.kind === 'person' ? { kind: 'app', personId: actor.personId, surface: 'web' } : { kind: 'bot', botId: actor.botId },
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
  })
  await audit(db, actor, 'create', 'maintenance_item', id, `${actorLabel(actor)} added maintenance ${item.task}`, item)
  return item
}

export async function patchMaintenance(db: Db, actor: ModuleActor, id: string, input: Record<string, unknown>): Promise<MaintenanceItem | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM maintenance_items WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const item = maintenanceFromRow(current)
  const intervalDays = input.intervalDays != null ? daysOf(input.intervalDays, item.intervalDays) : item.intervalDays
  const lastCompletedDate = input.lastCompletedDate !== undefined ? dateOf(input.lastCompletedDate) : item.lastCompletedDate
  await db.run(
    `UPDATE maintenance_items SET asset_name = ?, task = ?, category = ?, interval_days = ?, last_completed_date = ?, next_due_date = ?, lead_window_days = ?, assigned_to = ?, notes = ?, status = ?, updated_at = ? WHERE id = ?`,
    [
      cleanText(input.assetName, 80) || item.assetName,
      cleanText(input.task, 80) || item.task,
      input.category != null ? categoryOf(input.category) : item.category,
      intervalDays,
      lastCompletedDate,
      dateOf(input.nextDueDate) ?? nextDueDate(lastCompletedDate, intervalDays, todayInPt()),
      input.leadWindowDays != null ? daysOf(input.leadWindowDays, item.leadWindowDays) : item.leadWindowDays,
      ownerOf(input.assignedTo, item.assignedTo),
      input.notes != null ? cleanText(input.notes, 240) : item.notes,
      input.status === 'active' || input.status === 'paused' || input.status === 'template' ? input.status : item.status,
      nowIso(),
      id,
    ],
  )
  await surfaceDueMaintenance(db)
  const updated = maintenanceFromRow((await db.queryOne('SELECT * FROM maintenance_items WHERE id = ?', [id]))!)
  await audit(db, actor, 'update', 'maintenance_item', id, `${actorLabel(actor)} updated maintenance ${updated.task}`, updated)
  return updated
}

export async function activateTemplate(db: Db, actor: ModuleActor, id: string, input: Record<string, unknown> = {}): Promise<MaintenanceItem | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM maintenance_items WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  return patchMaintenance(db, actor, id, { ...input, status: 'active', lastCompletedDate: input.lastCompletedDate ?? todayInPt() })
}

export async function completeMaintenance(
  db: Db,
  actor: ModuleActor,
  id: string,
  options: { fromTodo?: boolean } = {},
): Promise<MaintenanceItem | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM maintenance_items WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const item = maintenanceFromRow(current)
  const today = todayInPt()
  const nextDue = addDays(today, item.intervalDays)
  await db.run(
    'UPDATE maintenance_items SET last_completed_date = ?, next_due_date = ?, snoozed_until = NULL, calendar_sync_status = ?, updated_at = ? WHERE id = ?',
    [today, nextDue, 'queued_for_calendar', nowIso(), id],
  )
  await db.run('INSERT INTO maintenance_history (id, maintenance_id, completed_on, completed_by, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
    uuid(),
    id,
    today,
    actorLabel(actor),
    item.notes,
    nowIso(),
  ])
  if (item.todoId && !options.fromTodo) {
    await db.run("UPDATE module_items SET status = 'done', updated_at = ? WHERE id = ?", [nowIso(), item.todoId])
  }
  await surfaceDueMaintenance(db)
  const updated = maintenanceFromRow((await db.queryOne('SELECT * FROM maintenance_items WHERE id = ?', [id]))!)
  await ingestEvent(db, {
    type: 'maintenance.completed',
    payload: { maintenanceId: id, nextDueDate: updated.nextDueDate, calendar: 'shared_family' },
    moduleSlot: 'todos',
    tags: ['maintenance'],
    source: actor.kind === 'person' ? { kind: 'app', personId: actor.personId, surface: 'web' } : { kind: 'bot', botId: actor.botId },
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
  })
  await audit(db, actor, 'complete', 'maintenance_item', id, `${actorLabel(actor)} completed ${updated.task}`, updated)
  return updated
}

export async function markCalendar(db: Db, actor: ModuleActor, id: string, status: CalendarSyncStatus): Promise<MaintenanceItem | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM maintenance_items WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  await db.run('UPDATE maintenance_items SET calendar_sync_status = ?, updated_at = ? WHERE id = ?', [status, nowIso(), id])
  const item = maintenanceFromRow((await db.queryOne('SELECT * FROM maintenance_items WHERE id = ?', [id]))!)
  await ingestEvent(db, {
    type: 'maintenance.calendar_sync',
    payload: { maintenanceId: id, title: `${item.assetName}: ${item.task}`, date: item.nextDueDate, status, calendar: 'shared_family' },
    moduleSlot: 'todos',
    tags: ['maintenance', 'calendar'],
    source: actor.kind === 'person' ? { kind: 'app', personId: actor.personId, surface: 'web' } : { kind: 'bot', botId: actor.botId },
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
  })
  await audit(db, actor, 'update', 'maintenance_item', id, `${actorLabel(actor)} updated calendar sync for ${item.task}`, item)
  return item
}

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

export async function handleTodosMaintenance(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  await ensureMaintenance(db)
  const url = pathOf(req).replace(/^\/api\/v1/, '/api')
  const method = req.method || 'GET'
  const raw = method === 'GET' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS)
  if (!actor) return

  if ((url === '/api/todos' || url === '/api/maintenance') && method === 'GET') {
    json(res, 200, await readTodosMaintenance(db))
    return
  }
  if (url === '/api/todos' && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const created = await createTodo(db, actor, body)
    if ('error' in created) return json(res, 400, created)
    json(res, 201, created)
    return
  }
  const todoMatch = url.match(/^\/api\/todos\/([^/]+)$/)
  if (todoMatch && (method === 'PATCH' || method === 'PUT')) {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const updated = await patchTodo(db, actor, todoMatch[1], body)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  if (url === '/api/todos/reorder' && method === 'POST') {
    const body = parseJsonBody(raw) ?? {}
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : []
    for (const [index, id] of ids.entries()) {
      const updated = await patchTodo(db, actor, id, { sortOrder: index + 1 })
      if ('error' in updated) return json(res, updated.status, { error: updated.error })
    }
    json(res, 200, await readTodosMaintenance(db))
    return
  }
  const deleteTodo = url.match(/^\/api\/todos\/([^/]+)$/)
  if (deleteTodo && method === 'DELETE') {
    const current = await db.queryOne('SELECT id FROM module_items WHERE id = ? AND deleted_at IS NULL', [deleteTodo[1]])
    if (!current) return json(res, 404, { error: 'not_found' })
    await db.run('UPDATE module_items SET deleted_at = ?, updated_at = ? WHERE id = ?', [nowIso(), nowIso(), deleteTodo[1]])
    json(res, 200, { ok: true })
    return
  }
  const completeTodo = url.match(/^\/api\/todos\/([^/]+)\/complete$/)
  if (completeTodo && method === 'POST') {
    const updated = await patchTodo(db, actor, completeTodo[1], { status: 'done' })
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  const snoozeMatch = url.match(/^\/api\/todos\/([^/]+)\/snooze$/)
  if (snoozeMatch && method === 'POST') {
    const body = parseJsonBody(raw) ?? {}
    const updated = await snoozeTodo(db, actor, snoozeMatch[1], typeof body.until === 'string' ? body.until : undefined)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  if (url === '/api/maintenance/items' && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const created = await createMaintenance(db, actor, body)
    if ('error' in created) return json(res, 400, created)
    json(res, 201, created)
    return
  }
  const maintenanceMatch = url.match(/^\/api\/maintenance\/items\/([^/]+)$/)
  if (maintenanceMatch && (method === 'PATCH' || method === 'PUT')) {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const updated = await patchMaintenance(db, actor, maintenanceMatch[1], body)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  const completeMaint = url.match(/^\/api\/maintenance\/items\/([^/]+)\/complete$/)
  if (completeMaint && method === 'POST') {
    const updated = await completeMaintenance(db, actor, completeMaint[1])
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  const activateMatch = url.match(/^\/api\/maintenance\/templates\/([^/]+)\/activate$/)
  if (activateMatch && method === 'POST') {
    const body = parseJsonBody(raw) ?? {}
    const updated = await activateTemplate(db, actor, activateMatch[1], body)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  const calendarMatch = url.match(/^\/api\/maintenance\/items\/([^/]+)\/calendar$/)
  if (calendarMatch && method === 'POST') {
    const body = parseJsonBody(raw) ?? {}
    const status = body.status === 'synced' || body.status === 'failed' || body.status === 'queued_for_calendar' ? body.status : 'queued_for_calendar'
    const updated = await markCalendar(db, actor, calendarMatch[1], status)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  if ((url === '/api/maintenance/calendar' || url === '/api/maintenance/calendar.ics') && method === 'GET') {
    const state = await readTodosMaintenance(db)
    if (url.endsWith('.ics')) {
      const ics = buildMaintenanceIcs(
        state.maintenance
          .filter((item) => item.status === 'active')
          .map((item) => ({
            id: item.id,
            assetName: item.assetName,
            task: item.task,
            nextDueDate: item.nextDueDate,
            notes: item.notes,
            assignedTo: item.assignedTo,
          })),
      )
      res.statusCode = 200
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
      res.setHeader('Content-Disposition', 'attachment; filename="opsal-maintenance.ics"')
      res.end(ics)
      return
    }
    json(res, 200, { items: state.calendar, feed: '/api/maintenance/calendar.ics' })
    return
  }

  json(res, 404, { error: 'not_found' })
}
