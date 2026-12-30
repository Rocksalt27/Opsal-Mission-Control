import type { IncomingMessage, ServerResponse } from 'node:http'
import { ADMIN_CAPABILITIES, FAMILY_MEMBERS } from '../../shared/auth-roles.ts'
import { MODULE_SLOT_IDS, isModuleSlotId } from '../../shared/module-registry.ts'
import type { ModuleSlotId } from '../../shared/module-registry.ts'
import {
  currentPerson,
  handleIdentity,
  handleLock,
  handleSession,
  handleUnlock,
  json,
  readJson,
  readRaw,
  requireMember,
  sessionValid,
} from './auth.ts'
import { writeAudit, personActor } from './audit.ts'
import { assembleBrief, getBrief, latestBrief, publishBrief, recordStandup } from './brief.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { handleBuySell, readBuySell } from './buysell.ts'
import { handleFinance } from './finance.ts'
import { handleFreedom, readFreedom } from './freedom.ts'
import { handleGroceries, readGroceryList } from './groceries.ts'
import { handleHealthcare, readHealthcare } from './healthcare.ts'
import { handleHomeschool, readStudio } from './homeschool.ts'
import { handleMeals, readMealPlan } from './meals.ts'
import { handleTrips, readTrips } from './trips.ts'
import { ensureMaintenance, handleTodosMaintenance, readTodosMaintenance } from './maintenance.ts'
import { handleBattleList } from './battle.ts'
import { handleWishlist } from './wishlist.ts'
import { handleSpotlight } from './spotlight.ts'
import { handleFamilyCalendar } from './family-calendar.ts'
import { handleWeather } from './weather.ts'
import { handleLiveStatus } from './live-snapshot.ts'
import { decideDispatch, getDispatch, ingestEvent, reportBotResult, verifyBotRequest } from './hub.ts'
import { dispatchPush, policyFromRow } from './push.ts'
import { dispatchFromRow, eventFromRow, itemFromRow, ruleFromRow } from './rows.ts'
import { asArray, nowIso, parseJson, uuid } from './util.ts'

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

function queryOf(req: IncomingMessage): URLSearchParams {
  return new URL(req.url || '/', 'http://local').searchParams
}

function headerMap(req: IncomingMessage): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(req.headers)) {
    out[key.toLowerCase()] = Array.isArray(value) ? value[0] : value
  }
  return out
}

async function slotManifest(db: Db, id: string) {
  const row = await db.queryOne('SELECT * FROM module_slots WHERE id = ?', [id])
  if (!row) return null
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ''),
    status: String(row.status),
    boardOrder: Number(row.board_order),
    suggestedFillPhase: Number(row.suggested_fill_phase ?? 0),
    visual: parseJson(row.visual, {}),
    permissions: parseJson(row.permissions, {}),
    notifications: parseJson(row.notifications, {}),
    config: parseJson(row.config, {}),
    version: Number(row.version),
    deepLink: `opsalfamily://module/${row.id}`,
  }
}

async function boardState(db: Db) {
  const layoutRow = await db.queryOne('SELECT * FROM board_layout WHERE id = 1')
  const slots = []
  for (const id of MODULE_SLOT_IDS) {
    const manifest = await slotManifest(db, id)
    if (manifest) slots.push(manifest)
  }
  await ensureMaintenance(db)
  const items = await db.query("SELECT * FROM module_items WHERE deleted_at IS NULL")
  const todos = items.filter((item) => item.slot_id === 'todos')
  const todoState = await readTodosMaintenance(db)
  const openTodos = todos.filter((item) => item.status !== 'done')
  const pending = await db.query("SELECT id FROM bot_dispatches WHERE status = 'awaiting_approval'")
  const brief = await latestBrief(db)
  const grocery = await readGroceryList(db)
  const meals = await readMealPlan(db)
  const studio = await readStudio(db)
  const buysell = await readBuySell(db)
  const trips = await readTrips(db)
  const freedom = await readFreedom(db)
  const healthcare = await readHealthcare(db)
  const todayDinner = meals.days[0]?.meals.find((meal) => meal.slot === 'dinner')
  const layoutOrder = layoutRow ? asArray(layoutRow.slot_order) : [...MODULE_SLOT_IDS]
  return {
    layout: {
      slotOrder: layoutOrder.length ? layoutOrder : [...MODULE_SLOT_IDS],
      hiddenSlots: layoutRow ? asArray(layoutRow.hidden_slots) : [],
      theme: layoutRow ? parseJson(layoutRow.theme, {}) : {},
      version: layoutRow ? Number(layoutRow.version) : 1,
      updatedBy: layoutRow?.updated_by ?? null,
      updatedAt: layoutRow ? String(layoutRow.updated_at) : nowIso(),
    },
    slots: slots.sort((a, b) => layoutOrder.indexOf(a.id) - layoutOrder.indexOf(b.id) || a.boardOrder - b.boardOrder),
    summaries: slots.map((slot) => {
      if (slot.id === 'finance') {
        return {
          slotId: 'finance',
          headline: 'December money check-in',
          chips: [{ label: 'Source', value: 'Monarch', tone: 'good' }],
          updatedAt: nowIso(),
        }
      }
      if (slot.id === 'groceries') {
        return {
          slotId: 'groceries',
          headline: `${grocery.openCount} item${grocery.openCount === 1 ? '' : 's'} to grab`,
          chips: [
            { label: 'Open', value: grocery.openCount, tone: 'warn' },
            { label: 'Stores', value: grocery.stores.filter((store) => store.openCount > 0).length, tone: 'good' },
          ],
          updatedAt: nowIso(),
        }
      }
      if (slot.id === 'meals') {
        return {
          slotId: 'meals',
          headline: todayDinner ? todayDinner.title : "Today's meals",
          chips: [{ label: 'MacroFactor', value: `${Math.round(meals.targets.kcal)} kcal`, tone: 'good' }],
          updatedAt: nowIso(),
        }
      }
      if (slot.id === 'homeschool') {
        return {
          slotId: 'homeschool',
          headline: `${studio.sheets.length} morning sheet${studio.sheets.length === 1 ? '' : 's'} ready`,
          chips: [
            { label: 'Stars', value: studio.rewards.stars, tone: 'good' },
            { label: 'Theme', value: studio.rewards.interestTheme, tone: 'neutral' },
          ],
          updatedAt: nowIso(),
        }
      }
      if (slot.id === 'purchases') {
        return {
          slotId: 'purchases',
          headline: `${buysell.searches.filter((search) => search.status === 'hunting').length} active searches`,
          chips: [
            { label: 'Approvals', value: buysell.pendingApprovals.length, tone: buysell.pendingApprovals.length ? 'warn' : 'good' },
            { label: 'Listings', value: buysell.listings.length, tone: 'neutral' },
          ],
          updatedAt: nowIso(),
        }
      }
      if (slot.id === 'vacation') {
        return {
          slotId: 'vacation',
          headline: trips.horizonStatus === 'booked' ? 'Something is booked' : trips.horizonStatus === 'in_works' ? 'Something is in the works' : 'Open windows ahead',
          chips: [
            { label: 'Remaining', value: Math.round(trips.budget.remainingUsd), tone: 'good' },
            { label: 'Ideas', value: trips.suggestions.length, tone: 'neutral' },
          ],
          updatedAt: nowIso(),
        }
      }
      if (slot.id === 'retirement') {
        return {
          slotId: 'retirement',
          headline: freedom.exampleLabel ?? (freedom.fullFiHit ? 'Full FI number hit' : freedom.coastFiHit ? 'Coast FI number hit' : 'Freedom check-in'),
          chips: [
            { label: 'Coast FI', value: freedom.coastFiHit ? 'Hit' : 'Open', tone: freedom.coastFiHit ? 'good' : 'warn' },
            { label: 'Year', value: freedom.aheadOfYearlyTarget ? 'Ahead' : 'On path', tone: freedom.aheadOfYearlyTarget ? 'good' : 'neutral' },
          ],
          progress: Math.min(1, freedom.tenYearProgress),
          updatedAt: nowIso(),
        }
      }
      if (slot.id === 'healthcare') {
        const overdue = healthcare.visits.filter((visit) => visit.status === 'overdue').length
        return {
          slotId: 'healthcare',
          headline: overdue ? `${overdue} preventative visit${overdue === 1 ? '' : 's'} overdue` : 'Family health check-in',
          chips: [
            { label: 'Profiles', value: healthcare.profiles.length, tone: 'good' },
            { label: 'Due', value: healthcare.visits.filter((visit) => visit.status !== 'up_to_date').length, tone: overdue ? 'warn' : 'neutral' },
          ],
          updatedAt: nowIso(),
        }
      }
      if (slot.id === 'todos') {
        return {
          slotId: 'todos',
          headline: `${openTodos.length} open win${openTodos.length === 1 ? '' : 's'}`,
          chips: [
            { label: 'Open', value: openTodos.length, tone: 'warn' },
            { label: 'Maintenance', value: todoState.todos.filter((todo) => todo.maintenanceBadge && todo.status !== 'done').length, tone: 'warn' },
          ],
          progress: todos.length ? (todos.length - openTodos.length) / todos.length : 0,
          updatedAt: nowIso(),
        }
      }
      return {
        slotId: slot.id,
        headline: 'Slot reserved',
        chips: [{ label: 'Status', value: slot.status, tone: 'neutral' }],
        updatedAt: nowIso(),
      }
    }),
    pendingApprovals: pending.length,
    latestBriefDate: brief?.briefDate ?? null,
    items: items.map(itemFromRow),
  }
}

async function listDispatches(db: Db, params: URLSearchParams) {
  let sql = 'SELECT * FROM bot_dispatches WHERE 1=1'
  const values: string[] = []
  if (params.get('status')) {
    sql += ' AND status = ?'
    values.push(params.get('status')!)
  }
  if (params.get('botId')) {
    sql += ' AND target_bot = ?'
    values.push(params.get('botId')!)
  }
  if (params.get('correlationId')) {
    sql += ' AND correlation_id = ?'
    values.push(params.get('correlationId')!)
  }
  sql += ' ORDER BY updated_at DESC'
  const rows = await db.query(sql, values)
  const out = []
  for (const row of rows) {
    const history = await db.query('SELECT * FROM dispatch_status_history WHERE dispatch_id = ? ORDER BY id ASC', [String(row.id)])
    const approvals = await db.query('SELECT * FROM dispatch_approvals WHERE dispatch_id = ?', [String(row.id)])
    out.push(dispatchFromRow(row, history, approvals))
  }
  return out
}

export async function handleApi(req: IncomingMessage, res: ServerResponse, db: Db): Promise<boolean> {
  const url = pathOf(req)
  const method = req.method || 'GET'
  if (!url.startsWith('/api/')) return false

  try {
    if (url === '/api/session' && method === 'GET') {
      await handleSession(req, res)
      return true
    }
    if (url === '/api/health' && method === 'GET') {
      const { passwordConfigured } = await import('./auth.ts')
      json(res, 200, { ok: true, passwordConfigured: passwordConfigured(), dialect: db.dialect })
      return true
    }
    if (url === '/api/unlock' && method === 'POST') {
      await handleUnlock(req, res, db)
      return true
    }
    if (url === '/api/lock' && method === 'POST') {
      handleLock(req, res)
      return true
    }
    if (url === '/api/identity' && method === 'POST') {
      await handleIdentity(req, res, db)
      return true
    }

    if ((url === '/api/finance' || url === '/api/v1/finance' || url === '/api/sync/money') && (method === 'GET' || method === 'POST')) {
      await handleFinance(req, res, db)
      return true
    }

    if (url === '/api/groceries' || url.startsWith('/api/groceries/') || url === '/api/v1/groceries' || url.startsWith('/api/v1/groceries/')) {
      await handleGroceries(req, res, db)
      return true
    }

    if (url === '/api/meals' || url.startsWith('/api/meals/') || url === '/api/v1/meals' || url.startsWith('/api/v1/meals/')) {
      await handleMeals(req, res, db)
      return true
    }

    if (url === '/api/homeschool' || url.startsWith('/api/homeschool/') || url === '/api/v1/homeschool' || url.startsWith('/api/v1/homeschool/')) {
      await handleHomeschool(req, res, db)
      return true
    }

    if (
      url === '/api/buysell' ||
      url.startsWith('/api/buysell/') ||
      url === '/api/purchases' ||
      url === '/api/v1/buysell' ||
      url.startsWith('/api/v1/buysell/') ||
      url === '/api/v1/purchases'
    ) {
      await handleBuySell(req, res, db)
      return true
    }

    if (
      url === '/api/trips' ||
      url.startsWith('/api/trips/') ||
      url === '/api/vacation' ||
      url === '/api/v1/trips' ||
      url.startsWith('/api/v1/trips/') ||
      url === '/api/v1/vacation'
    ) {
      await handleTrips(req, res, db)
      return true
    }

    if (
      url === '/api/freedom' ||
      url.startsWith('/api/freedom/') ||
      url === '/api/retirement' ||
      url.startsWith('/api/retirement/') ||
      url === '/api/v1/freedom' ||
      url.startsWith('/api/v1/freedom/') ||
      url === '/api/v1/retirement' ||
      url.startsWith('/api/v1/retirement/')
    ) {
      await handleFreedom(req, res, db)
      return true
    }

    if (
      url === '/api/todos' ||
      url.startsWith('/api/todos/') ||
      url === '/api/maintenance' ||
      url.startsWith('/api/maintenance/') ||
      url === '/api/v1/todos' ||
      url.startsWith('/api/v1/todos/') ||
      url === '/api/v1/maintenance' ||
      url.startsWith('/api/v1/maintenance/')
    ) {
      await handleTodosMaintenance(req, res, db)
      return true
    }

    if (url === '/api/battle-list' || url === '/api/v1/battle-list') {
      await handleBattleList(req, res, db)
      return true
    }

    if (url === '/api/wishlist' || url.startsWith('/api/wishlist/') || url === '/api/v1/wishlist' || url.startsWith('/api/v1/wishlist/')) {
      await handleWishlist(req, res, db)
      return true
    }

    if (url === '/api/healthcare' || url.startsWith('/api/healthcare/') || url === '/api/v1/healthcare' || url.startsWith('/api/v1/healthcare/')) {
      await handleHealthcare(req, res, db)
      return true
    }

    if (url === '/api/spotlight' || url.startsWith('/api/spotlight/') || url === '/api/v1/spotlight' || url.startsWith('/api/v1/spotlight/')) {
      await handleSpotlight(req, res, db)
      return true
    }

    if (url === '/api/sync/calendar' || url === '/api/calendar' || url.startsWith('/api/calendar/') || url === '/api/v1/calendar' || url.startsWith('/api/v1/calendar/')) {
      await handleFamilyCalendar(req, res, db)
      return true
    }

    if (url === '/api/weather' || url === '/api/v1/weather') {
      await handleWeather(req, res, db)
      return true
    }

    if (url === '/api/live-status' || url === '/api/v1/live-status') {
      await handleLiveStatus(req, res, db)
      return true
    }

    if ((url === '/api/bots/webhook' || url === '/api/v1/bots/webhook') && method === 'POST') {
      const raw = (await readRaw(req)).toString('utf8')
      const verified = await verifyBotRequest(db, headerMap(req), raw)
      if ('error' in verified) {
        json(res, verified.status, { error: verified.error })
        return true
      }
      const body = JSON.parse(raw || '{}') as Record<string, unknown>
      if (body.dispatchId && body.status && body.summary) {
        await reportBotResult(db, verified.botId, {
          dispatchId: String(body.dispatchId),
          botId: verified.botId,
          correlationId: String(body.correlationId ?? ''),
          status: body.status as 'in_progress' | 'completed' | 'failed',
          awaitingHumanReview: Boolean(body.awaitingHumanReview),
          summary: String(body.summary),
          result: (body.result as Record<string, unknown>) ?? undefined,
          boardUpdates: body.boardUpdates as never,
          followUpEvent: body.followUpEvent as never,
          reportedAt: nowIso(),
        })
        json(res, 202, { status: 'processed' })
        return true
      }
      if (body.botId && body.briefDate && body.sections) {
        await recordStandup(db, {
          botId: verified.botId,
          briefDate: String(body.briefDate),
          submittedAt: String(body.submittedAt ?? nowIso()),
          sections: body.sections as never,
          shortSummary: body.shortSummary as string[] | undefined,
          nothingToReport: Boolean(body.nothingToReport),
        })
        json(res, 202, { status: 'processed' })
        return true
      }
      const event = await ingestEvent(db, {
        type: String(body.type ?? 'bot.event'),
        payload: (body.payload as Record<string, unknown>) ?? body,
        moduleSlot: isModuleSlotId(String(body.moduleSlot ?? '')) ? (body.moduleSlot as ModuleSlotId) : undefined,
        tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
        source: { kind: 'bot', botId: verified.botId },
        actor: { kind: 'bot', botId: verified.botId },
        idempotencyKey: headerMap(req)['x-opsal-idempotency-key'],
      })
      json(res, 202, { eventId: event.id, correlationId: event.correlationId, status: event.status })
      return true
    }

    const person = await requireMember(req, res)
    if (!person) return true

    if ((url === '/api/me' || url === '/api/v1/me') && method === 'GET') {
      json(res, 200, {
        person,
        displayName: FAMILY_MEMBERS[person].displayName,
        role: 'admin',
        fullAdmin: true,
        capabilities: ADMIN_CAPABILITIES,
      })
      return true
    }

    if ((url === '/api/board' || url === '/api/v1/board') && method === 'GET') {
      json(res, 200, await boardState(db))
      return true
    }

    if ((url === '/api/board/layout' || url === '/api/v1/board/layout') && method === 'PUT') {
      const body = await readJson(req)
      const current = await db.queryOne('SELECT * FROM board_layout WHERE id = 1')
      const version = Number(req.headers['if-match'] ?? body.version ?? current?.version ?? 1)
      if (current && Number(current.version) !== version && req.headers['if-match']) {
        json(res, 409, { code: 'version_conflict', message: 'Reload and retry' })
        return true
      }
      const slotOrder = Array.isArray(body.slotOrder) ? body.slotOrder.map(String) : asArray(current?.slot_order)
      const hidden = Array.isArray(body.hiddenSlots) ? body.hiddenSlots.map(String) : asArray(current?.hidden_slots)
      await db.run('UPDATE board_layout SET slot_order = ?, hidden_slots = ?, theme = ?, version = version + 1, updated_by = ?, updated_at = ? WHERE id = 1', [
        db.dialect === 'sqlite' ? jsonParam(db, slotOrder) : `{${slotOrder.join(',')}}`,
        db.dialect === 'sqlite' ? jsonParam(db, hidden) : `{${hidden.join(',')}}`,
        jsonParam(db, body.theme ?? parseJson(current?.theme, {})),
        person,
        nowIso(),
      ])
      await writeAudit(db, {
        actor: personActor(person),
        action: 'reorder',
        entityType: 'board_layout',
        entityId: '1',
        via: 'web',
        before: current,
        after: { slotOrder, hidden },
        summary: `${person} updated the board layout`,
      })
      json(res, 200, (await boardState(db)).layout)
      return true
    }

    if ((url === '/api/modules' || url === '/api/v1/modules') && method === 'GET') {
      const slots = []
      for (const id of MODULE_SLOT_IDS) slots.push(await slotManifest(db, id))
      json(res, 200, slots)
      return true
    }

    const moduleMatch = url.match(/^\/api(?:\/v1)?\/modules\/([^/]+)$/)
    if (moduleMatch && method === 'GET') {
      const slot = await slotManifest(db, moduleMatch[1])
      if (!slot) json(res, 404, { code: 'not_found', message: 'Unknown slot' })
      else json(res, 200, slot)
      return true
    }
    if (moduleMatch && method === 'PATCH') {
      const body = await readJson(req)
      const current = await db.queryOne('SELECT * FROM module_slots WHERE id = ?', [moduleMatch[1]])
      if (!current) {
        json(res, 404, { code: 'not_found', message: 'Unknown slot' })
        return true
      }
      await db.run(
        'UPDATE module_slots SET status = COALESCE(?, status), config = ?, visual = ?, version = version + 1, updated_by_kind = ?, updated_by_person = ?, updated_at = ? WHERE id = ?',
        [
          typeof body.status === 'string' ? body.status : null,
          jsonParam(db, body.config ?? parseJson(current.config, {})),
          jsonParam(db, body.visual ?? parseJson(current.visual, {})),
          'person',
          person,
          nowIso(),
          moduleMatch[1],
        ],
      )
      await writeAudit(db, {
        actor: personActor(person),
        action: 'configure',
        entityType: 'module_slot',
        entityId: moduleMatch[1],
        moduleSlot: isModuleSlotId(moduleMatch[1]) ? moduleMatch[1] : undefined,
        via: 'web',
        before: current,
        after: body,
        summary: `${person} configured ${moduleMatch[1]}`,
      })
      json(res, 200, await slotManifest(db, moduleMatch[1]))
      return true
    }

    const itemsMatch = url.match(/^\/api(?:\/v1)?\/modules\/([^/]+)\/items$/)
    if (itemsMatch && method === 'GET') {
      const rows = await db.query('SELECT * FROM module_items WHERE slot_id = ? AND deleted_at IS NULL ORDER BY created_at DESC', [itemsMatch[1]])
      json(res, 200, rows.map(itemFromRow))
      return true
    }
    if (itemsMatch && method === 'POST') {
      const body = await readJson(req)
      const id = uuid()
      const tags = Array.isArray(body.tags) ? body.tags.map(String) : []
      const at = nowIso()
      await db.run(
        `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, updated_by_kind, updated_by_person, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'person', ?, 'person', ?, ?, ?)`,
        [
          id,
          itemsMatch[1],
          String(body.kind ?? 'todo'),
          String(body.title ?? 'Untitled'),
          String(body.status ?? 'open'),
          db.dialect === 'sqlite' ? jsonParam(db, tags) : `{${tags.join(',')}}`,
          jsonParam(db, body.data ?? {}),
          typeof body.ownerId === 'string' ? body.ownerId : person,
          person,
          person,
          at,
          at,
        ],
      )
      const item = itemFromRow((await db.queryOne('SELECT * FROM module_items WHERE id = ?', [id]))!)
      await writeAudit(db, {
        actor: personActor(person),
        action: 'create',
        entityType: 'module_item',
        entityId: id,
        moduleSlot: isModuleSlotId(itemsMatch[1]) ? itemsMatch[1] : undefined,
        via: 'web',
        after: item,
        summary: `${person} created ${item.title}`,
      })
      if (itemsMatch[1] === 'todos') {
        await ingestEvent(db, {
          type: tags.length ? 'todo.tagged' : 'todo.created',
          payload: { todoId: id, title: item.title, itemName: item.title, ...(item.data as object) },
          moduleSlot: 'todos',
          tags,
          source: { kind: 'app', personId: person, surface: 'web' },
          actor: personActor(person),
        })
      }
      json(res, 201, itemFromRow((await db.queryOne('SELECT * FROM module_items WHERE id = ?', [id]))!))
      return true
    }

    const itemMatch = url.match(/^\/api(?:\/v1)?\/modules\/([^/]+)\/items\/([^/]+)$/)
    if (itemMatch && method === 'PATCH') {
      const body = await readJson(req)
      const current = await db.queryOne('SELECT * FROM module_items WHERE id = ? AND deleted_at IS NULL', [itemMatch[2]])
      if (!current) {
        json(res, 404, { code: 'not_found', message: 'Unknown item' })
        return true
      }
      const tags = Array.isArray(body.tags) ? body.tags.map(String) : asArray(current.tags)
      const status = typeof body.status === 'string' ? body.status : String(current.status)
      await db.run(
        'UPDATE module_items SET title = ?, status = ?, tags = ?, data = ?, owner_id = ?, version = version + 1, updated_by_kind = ?, updated_by_person = ?, updated_at = ? WHERE id = ?',
        [
          typeof body.title === 'string' ? body.title : String(current.title),
          status,
          db.dialect === 'sqlite' ? jsonParam(db, tags) : `{${tags.join(',')}}`,
          jsonParam(db, body.data ?? parseJson(current.data, {})),
          typeof body.ownerId === 'string' ? body.ownerId : current.owner_id == null ? null : String(current.owner_id),
          'person',
          person,
          nowIso(),
          itemMatch[2],
        ],
      )
      const item = itemFromRow((await db.queryOne('SELECT * FROM module_items WHERE id = ?', [itemMatch[2]]))!)
      await writeAudit(db, {
        actor: personActor(person),
        action: status === 'done' ? 'complete' : 'update',
        entityType: 'module_item',
        entityId: item.id,
        moduleSlot: isModuleSlotId(itemMatch[1]) ? itemMatch[1] : undefined,
        via: 'web',
        before: current,
        after: item,
        summary: `${person} updated ${item.title}`,
      })
      const prevTags = asArray(current.tags)
      if (itemMatch[1] === 'todos' && tags.some((tag) => !prevTags.includes(tag))) {
        await ingestEvent(db, {
          type: 'todo.tagged',
          payload: { todoId: item.id, title: item.title, itemName: item.title },
          moduleSlot: 'todos',
          tags,
          source: { kind: 'app', personId: person, surface: 'web' },
          actor: personActor(person),
        })
      }
      if (itemMatch[1] === 'todos' && status === 'done' && current.status !== 'done') {
        await ingestEvent(db, {
          type: 'todo.completed',
          payload: { todoId: item.id, title: item.title },
          moduleSlot: 'todos',
          tags,
          source: { kind: 'app', personId: person, surface: 'web' },
          actor: personActor(person),
        })
      }
      json(res, 200, item)
      return true
    }
    if (itemMatch && method === 'DELETE') {
      await db.run('UPDATE module_items SET deleted_at = ?, updated_by_kind = ?, updated_by_person = ? WHERE id = ?', [nowIso(), 'person', person, itemMatch[2]])
      await writeAudit(db, {
        actor: personActor(person),
        action: 'delete',
        entityType: 'module_item',
        entityId: itemMatch[2],
        via: 'web',
        summary: `${person} deleted an item`,
      })
      res.statusCode = 204
      res.end()
      return true
    }

    if ((url === '/api/devices' || url === '/api/v1/devices') && method === 'POST') {
      const body = await readJson(req)
      const id = typeof body.deviceId === 'string' ? body.deviceId : uuid()
      const channels = Array.isArray(body.enabledChannels) ? body.enabledChannels.map(String) : ['urgent', 'approvals', 'morning_brief', 'bot_updates', 'gentle_nudge']
      const existing = await db.queryOne<{ id: string; owner_id: string }>('SELECT id, owner_id FROM devices WHERE id = ?', [id])
      if (existing && existing.owner_id !== person) {
        json(res, 403, { error: 'forbidden' })
        return true
      }
      if (existing) {
        await db.run('UPDATE devices SET push_token = ?, enabled_channels = ?, last_seen_at = ? WHERE id = ? AND owner_id = ?', [
          String(body.pushToken ?? ''),
          db.dialect === 'sqlite' ? jsonParam(db, channels) : `{${channels.join(',')}}`,
          nowIso(),
          id,
          person,
        ])
      } else {
        await db.run(
          `INSERT INTO devices (id, owner_id, platform, push_token, app_version, os_version, device_model, enabled_channels, registered_at, last_seen_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            person,
            body.platform === 'android' ? 'android' : 'web',
            String(body.pushToken ?? `web-${id}`),
            String(body.appVersion ?? '0.1.0'),
            body.osVersion ? String(body.osVersion) : null,
            body.deviceModel ? String(body.deviceModel) : null,
            db.dialect === 'sqlite' ? jsonParam(db, channels) : `{${channels.join(',')}}`,
            nowIso(),
            nowIso(),
          ],
        )
      }
      json(res, 200, { deviceId: id, owner: person, platform: body.platform ?? 'web', pushToken: body.pushToken, enabledChannels: channels })
      return true
    }

    if ((url === '/api/notifications/preferences/quiet-hours' || url === '/api/v1/notifications/preferences/quiet-hours') && method === 'GET') {
      const row = await db.queryOne('SELECT * FROM quiet_hours_policies WHERE user_id = ?', [person])
      json(res, 200, row ? policyFromRow(row) : null)
      return true
    }
    if ((url === '/api/notifications/preferences/quiet-hours' || url === '/api/v1/notifications/preferences/quiet-hours') && method === 'PUT') {
      const body = await readJson(req)
      await db.run(
        'UPDATE quiet_hours_policies SET enabled = ?, windows = ?, behavior = ?, allow_channels = ?, shift_aware = ?, updated_by = ?, updated_at = ? WHERE user_id = ?',
        [
          db.dialect === 'sqlite' ? (body.enabled === false ? 0 : 1) : body.enabled !== false,
          jsonParam(db, body.windows ?? []),
          String(body.behavior ?? 'hold_until_end'),
          db.dialect === 'sqlite' ? jsonParam(db, body.allowChannels ?? ['urgent']) : `{${((body.allowChannels as string[]) ?? ['urgent']).join(',')}}`,
          db.dialect === 'sqlite' ? (body.shiftAware ? 1 : 0) : Boolean(body.shiftAware),
          person,
          nowIso(),
          person,
        ],
      )
      await writeAudit(db, {
        actor: personActor(person),
        action: 'configure',
        entityType: 'notification_rule',
        entityId: `quiet-hours:${person}`,
        via: 'web',
        after: body,
        summary: `${person} updated quiet hours`,
      })
      const row = await db.queryOne('SELECT * FROM quiet_hours_policies WHERE user_id = ?', [person])
      json(res, 200, row ? policyFromRow(row) : body)
      return true
    }

    if ((url === '/api/notifications/rules' || url === '/api/v1/notifications/rules') && method === 'GET') {
      json(res, 200, await db.query('SELECT * FROM notification_rules'))
      return true
    }
    if ((url === '/api/notifications/rules' || url === '/api/v1/notifications/rules') && method === 'POST') {
      const body = await readJson(req)
      const id = String(body.id ?? uuid())
      await db.run(
        `INSERT INTO notification_rules (id, name, enabled, trigger_event, module_slot, channel, recipients, title_template, body_template, deep_link, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          String(body.name ?? 'Rule'),
          db.dialect === 'sqlite' ? 1 : true,
          String(body.triggerEventType ?? body.trigger_event ?? 'custom'),
          body.moduleSlot ? String(body.moduleSlot) : null,
          String(body.channel ?? 'gentle_nudge'),
          String(body.recipients ?? 'both'),
          String(body.titleTemplate ?? body.title_template ?? 'Notice'),
          String(body.bodyTemplate ?? body.body_template ?? ''),
          body.deepLink ? String(body.deepLink) : null,
          person,
          nowIso(),
        ],
      )
      await writeAudit(db, {
        actor: personActor(person),
        action: 'create',
        entityType: 'notification_rule',
        entityId: id,
        via: 'web',
        after: body,
        summary: `${person} created a notification rule`,
      })
      json(res, 201, { id })
      return true
    }

    if ((url === '/api/notifications/test' || url === '/api/v1/notifications/test') && method === 'POST') {
      const body = await readJson(req).catch(() => ({}) as Record<string, unknown>)
      await dispatchPush(db, [person], {
        channel: (typeof body.channel === 'string' ? body.channel : 'gentle_nudge') as 'urgent',
        priority: 'normal',
        title: 'Opsal Family test push',
        body: 'If you can read this, push dispatch is wired.',
        deepLink: 'opsalfamily://board',
      })
      json(res, 202, { queued: true, stubbed: !process.env.FCM_PROJECT_ID })
      return true
    }

    if ((url === '/api/bots' || url === '/api/v1/bots') && method === 'GET') {
      const rows = await db.query('SELECT id, display_name, owner, status, transport, writable_slots, allowed_event_types, default_autonomy, notes FROM bot_sources')
      json(
        res,
        200,
        rows.map((row) => ({
          id: row.id,
          displayName: row.display_name,
          owner: row.owner,
          status: row.status,
          transport: row.transport,
          writableSlots: asArray(row.writable_slots),
          allowedEventTypes: asArray(row.allowed_event_types),
          defaultAutonomy: row.default_autonomy,
          notes: row.notes,
        })),
      )
      return true
    }

    if ((url === '/api/hub/events' || url === '/api/v1/hub/events' || url === '/api/bus/events') && method === 'GET') {
      const params = queryOf(req)
      let sql = 'SELECT * FROM bus_events WHERE 1=1'
      const values: string[] = []
      if (params.get('correlationId')) {
        sql += ' AND correlation_id = ?'
        values.push(params.get('correlationId')!)
      }
      if (params.get('type')) {
        sql += ' AND type = ?'
        values.push(params.get('type')!)
      }
      sql += ' ORDER BY received_at DESC LIMIT 100'
      json(res, 200, (await db.query(sql, values)).map(eventFromRow))
      return true
    }
    if ((url === '/api/hub/events' || url === '/api/v1/hub/events' || url === '/api/bus/events') && method === 'POST') {
      const body = await readJson(req)
      const event = await ingestEvent(db, {
        type: String(body.type ?? ''),
        payload: (body.payload as Record<string, unknown>) ?? {},
        moduleSlot: isModuleSlotId(String(body.moduleSlot ?? '')) ? (body.moduleSlot as ModuleSlotId) : undefined,
        tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
        autonomyTier: body.autonomyTier as never,
        correlationId: typeof body.correlationId === 'string' ? body.correlationId : undefined,
        source: { kind: 'app', personId: person, surface: 'web' },
        actor: personActor(person),
      })
      json(res, 202, event)
      return true
    }

    const eventMatch = url.match(/^\/api(?:\/v1)?\/hub\/events\/([^/]+)$/)
    if (eventMatch && method === 'GET') {
      const row = await db.queryOne('SELECT * FROM bus_events WHERE id = ?', [eventMatch[1]])
      if (!row) {
        json(res, 404, { code: 'not_found', message: 'Unknown event' })
        return true
      }
      const related = await db.query('SELECT * FROM bus_events WHERE correlation_id = ? ORDER BY received_at ASC', [String(row.correlation_id)])
      json(res, 200, {
        event: eventFromRow(row),
        relatedEvents: related.map(eventFromRow),
        dispatches: await listDispatches(db, new URLSearchParams({ correlationId: String(row.correlation_id) })),
      })
      return true
    }

    if ((url === '/api/hub/routing-rules' || url === '/api/v1/hub/routing-rules') && method === 'GET') {
      json(res, 200, (await db.query('SELECT * FROM routing_rules ORDER BY priority ASC')).map(ruleFromRow))
      return true
    }

    if ((url === '/api/hub/dispatches' || url === '/api/v1/hub/dispatches' || url === '/api/approvals') && method === 'GET') {
      json(res, 200, await listDispatches(db, queryOf(req)))
      return true
    }

    const dispatchMatch = url.match(/^\/api(?:\/v1)?\/hub\/dispatches\/([^/]+)$/)
    if (dispatchMatch && method === 'GET') {
      const dispatch = await getDispatch(db, dispatchMatch[1])
      if (!dispatch) json(res, 404, { code: 'not_found', message: 'Unknown dispatch' })
      else json(res, 200, dispatch)
      return true
    }

    const decisionMatch = url.match(/^\/api(?:\/v1)?\/hub\/dispatches\/([^/]+)\/decision$/)
    if (decisionMatch && method === 'POST') {
      const body = await readJson(req)
      try {
        const dispatch = await decideDispatch(db, decisionMatch[1], person, body.decision as 'approve' | 'reject' | 'request_changes', {
          note: typeof body.note === 'string' ? body.note : undefined,
          decidedVia: typeof body.decidedVia === 'string' ? body.decidedVia : 'web',
          chosenOption: (body.chosenOption as Record<string, unknown>) ?? undefined,
        })
        json(res, 200, dispatch)
      } catch (error) {
        const status = (error as { status?: number }).status ?? 400
        json(res, status, { code: 'decision_failed', message: error instanceof Error ? error.message : 'failed' })
      }
      return true
    }

    const cancelMatch = url.match(/^\/api(?:\/v1)?\/hub\/dispatches\/([^/]+)\/cancel$/)
    if (cancelMatch && method === 'POST') {
      await db.run("UPDATE bot_dispatches SET status = 'cancelled', updated_at = ? WHERE id = ?", [nowIso(), cancelMatch[1]])
      json(res, 200, await getDispatch(db, cancelMatch[1]))
      return true
    }

    const retryMatch = url.match(/^\/api(?:\/v1)?\/hub\/dispatches\/([^/]+)\/retry$/)
    if (retryMatch && method === 'POST') {
      await db.run("UPDATE bot_dispatches SET status = 'queued', updated_at = ? WHERE id = ? AND status = 'failed'", [nowIso(), retryMatch[1]])
      json(res, 200, await getDispatch(db, retryMatch[1]))
      return true
    }

    if ((url === '/api/hub/demo/appointment' || url === '/api/v1/hub/demo/appointment') && method === 'POST') {
      const body = await readJson(req).catch(() => ({}) as Record<string, unknown>)
      const event = await ingestEvent(db, {
        type: 'health.appointment_needed',
        payload: {
          patient: String(body.patient ?? 'Kid'),
          provider: String(body.provider ?? 'pediatrician'),
          reason: String(body.reason ?? 'checkup'),
          preferredDates: Array.isArray(body.preferredDates) ? body.preferredDates : ['2026-12-23', '2026-12-24', '2026-12-26'],
          flaggedBy: 'healthcare',
        },
        moduleSlot: 'todos',
        tags: ['appointment'],
        source: { kind: 'bot', botId: 'healthcare' },
        actor: { kind: 'bot', botId: 'healthcare', onBehalfOf: person },
      })
      json(res, 202, event)
      return true
    }

    if ((url === '/api/briefs/standups' || url === '/api/v1/briefs/standups' || url === '/api/brief/standups') && method === 'POST') {
      json(res, 401, { error: 'hmac_required' })
      return true
    }

    if ((url === '/api/brief/latest' || url === '/api/briefs/latest') && method === 'GET') {
      json(res, 200, await latestBrief(db))
      return true
    }

    const briefMatch = url.match(/^\/api(?:\/v1)?\/briefs\/([^/]+)$/)
    if (briefMatch && method === 'GET') {
      const brief = (await getBrief(db, briefMatch[1])) ?? (await assembleBrief(db, briefMatch[1]))
      json(res, 200, brief)
      return true
    }
    const publishMatch = url.match(/^\/api(?:\/v1)?\/briefs\/([^/]+)\/publish$/)
    if (publishMatch && method === 'POST') {
      json(res, 200, await publishBrief(db, publishMatch[1]))
      return true
    }

    if ((url === '/api/audit' || url === '/api/v1/audit') && method === 'GET') {
      const params = queryOf(req)
      let sql = 'SELECT * FROM audit_log WHERE 1=1'
      const values: string[] = []
      if (params.get('entityType')) {
        sql += ' AND entity_type = ?'
        values.push(params.get('entityType')!)
      }
      if (params.get('person')) {
        sql += ' AND actor_person = ?'
        values.push(params.get('person')!)
      }
      sql += ' ORDER BY id DESC LIMIT 100'
      json(res, 200, await db.query(sql, values))
      return true
    }

    json(res, 404, { error: 'not_found' })
    return true
  } catch (error) {
    console.error(error)
    if (!res.headersSent) json(res, 500, { error: 'server_error', message: error instanceof Error ? error.message : 'failed' })
    return true
  }
}

export { sessionValid, currentPerson }
void FAMILY_MEMBERS
void MODULE_SLOT_IDS
