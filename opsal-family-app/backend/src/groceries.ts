import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  GROCERY_STORES,
  groceryStore,
  resolveStoreId,
  type FulfillmentMode,
  type GroceryStoreId,
} from '../../shared/grocery-stores.ts'
import { writeAudit, personActor } from './audit.ts'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { actorLabel, authorizeModuleActor, parseJsonBody, readModuleBody, type ModuleActor } from './module-auth.ts'
import { nowIso, uuid } from './util.ts'

export type GroceryItem = {
  id: string
  name: string
  quantity: string | null
  note: string | null
  storeId: GroceryStoreId | ''
  checked: boolean
  createdAt: string
  updatedAt: string
  createdBy: string | null
}

export type GroceryStoreState = {
  id: GroceryStoreId
  name: string
  badge: string
  description: string
  fulfillment: FulfillmentMode
  defaultFulfillment: FulfillmentMode
  itemCount: number
  openCount: number
  updatedAt: string | null
  updatedBy: string | null
}

export type GroceryGroup = GroceryStoreState & { items: GroceryItem[] }

export type GroceryListState = {
  stores: GroceryStoreState[]
  groups: GroceryGroup[]
  items: GroceryItem[]
  openCount: number
  checkedCount: number
}

const BOT_WRITERS = new Set(['summer-boss-bot', 'chief-bot', 'meal-bot', 'cal'])

function asBool(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 't' || value === 'true'
}

function itemFromRow(row: Record<string, unknown>): GroceryItem {
  return {
    id: String(row.id),
    name: String(row.name),
    quantity: row.quantity == null || row.quantity === '' ? null : String(row.quantity),
    note: row.note == null || row.note === '' ? null : String(row.note),
    storeId: groceryStore(String(row.store_id)) ? (String(row.store_id) as GroceryStoreId) : '',
    checked: asBool(row.checked),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    createdBy: row.created_by == null ? null : String(row.created_by),
  }
}

function cleanText(value: unknown, max: number): string | null {
  if (value == null) return null
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return trimmed.slice(0, max)
}

export async function ensureGroceries(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS grocery_store_prefs (
      store_id TEXT PRIMARY KEY,
      fulfillment TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS grocery_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      quantity TEXT,
      note TEXT,
      store_id TEXT NOT NULL,
      checked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      created_by TEXT,
      deleted_at TEXT
    );
  `)
  const at = nowIso()
  for (const store of GROCERY_STORES) {
    const existing = await db.queryOne('SELECT store_id FROM grocery_store_prefs WHERE store_id = ?', [store.id])
    if (!existing) {
      await db.run('INSERT INTO grocery_store_prefs (store_id, fulfillment, updated_at, updated_by) VALUES (?, ?, ?, ?)', [
        store.id,
        store.defaultFulfillment,
        at,
        'system',
      ])
    }
  }
}

export async function readGroceryList(db: Db): Promise<GroceryListState> {
  await ensureGroceries(db)
  const prefRows = await db.query('SELECT * FROM grocery_store_prefs')
  const prefs = new Map(prefRows.map((row) => [String(row.store_id), row]))
  const itemRows = await db.query('SELECT * FROM grocery_items WHERE deleted_at IS NULL ORDER BY checked ASC, created_at ASC')
  const items = itemRows.map(itemFromRow).filter((item) => item.storeId === '' || groceryStore(item.storeId))
  const groups: GroceryGroup[] = GROCERY_STORES.map((store) => {
    const pref = prefs.get(store.id)
    const storeItems = items.filter((item) => item.storeId === store.id)
    const fulfillment = pref && (pref.fulfillment === 'delivery' || pref.fulfillment === 'pickup') ? pref.fulfillment : store.defaultFulfillment
    return {
      id: store.id,
      name: store.name,
      badge: store.badge,
      description: store.description,
      fulfillment,
      defaultFulfillment: store.defaultFulfillment,
      itemCount: storeItems.length,
      openCount: storeItems.filter((item) => !item.checked).length,
      updatedAt: pref?.updated_at == null ? null : String(pref.updated_at),
      updatedBy: pref?.updated_by == null ? null : String(pref.updated_by),
      items: storeItems,
    }
  })
  return {
    stores: groups.map(({ items: _items, ...store }) => store),
    groups,
    items,
    openCount: items.filter((item) => !item.checked).length,
    checkedCount: items.filter((item) => item.checked).length,
  }
}

async function audit(
  db: Db,
  actor: ModuleActor,
  action: 'create' | 'update' | 'complete' | 'delete',
  entityId: string,
  summary: string,
  after?: unknown,
  before?: unknown,
) {
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action,
    entityType: 'grocery_item',
    entityId,
    moduleSlot: 'groceries',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    before,
    after,
    summary,
  })
}

export async function addGroceryItem(
  db: Db,
  actor: ModuleActor,
  input: { name?: unknown; quantity?: unknown; note?: unknown; storeId?: unknown; store?: unknown },
): Promise<GroceryItem | { error: string }> {
  await ensureGroceries(db)
  const name = cleanText(input.name, 80)
  const requestedStore = input.storeId ?? input.store
  const storeId = requestedStore == null || requestedStore === '' ? '' : resolveStoreId(requestedStore)
  if (!name) return { error: 'name_required' }
  if (storeId == null) return { error: 'unknown_store' }
  const id = uuid()
  const at = nowIso()
  await db.run(
    `INSERT INTO grocery_items (id, name, quantity, note, store_id, checked, created_at, updated_at, created_by)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    [id, name, cleanText(input.quantity, 40), cleanText(input.note, 160), storeId, at, at, actorLabel(actor)],
  )
  const item = itemFromRow((await db.queryOne('SELECT * FROM grocery_items WHERE id = ?', [id]))!)
  await audit(db, actor, 'create', id, `${actorLabel(actor)} added ${item.name}${storeId ? ` to ${groceryStore(storeId)?.name}` : ''}`, item)
  return item
}

export async function updateGroceryItem(
  db: Db,
  actor: ModuleActor,
  id: string,
  input: Record<string, unknown>,
): Promise<GroceryItem | { error: string; status: number }> {
  await ensureGroceries(db)
  const current = await db.queryOne('SELECT * FROM grocery_items WHERE id = ? AND deleted_at IS NULL', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const before = itemFromRow(current)
  const name = input.name == null ? before.name : cleanText(input.name, 80)
  if (!name) return { error: 'name_required', status: 400 }
  const requestedStore = input.storeId ?? input.store
  const storeId = input.storeId == null && input.store == null ? before.storeId : requestedStore === '' || requestedStore == null ? '' : resolveStoreId(requestedStore)
  if (storeId == null) return { error: 'unknown_store', status: 400 }
  const quantity = input.quantity === undefined ? before.quantity : cleanText(input.quantity, 40)
  const note = input.note === undefined ? before.note : cleanText(input.note, 160)
  const checked = input.checked === undefined ? before.checked : Boolean(input.checked)
  const at = nowIso()
  await db.run('UPDATE grocery_items SET name = ?, quantity = ?, note = ?, store_id = ?, checked = ?, updated_at = ? WHERE id = ?', [
    name,
    quantity,
    note,
    storeId,
    checked ? 1 : 0,
    at,
    id,
  ])
  const item = itemFromRow((await db.queryOne('SELECT * FROM grocery_items WHERE id = ?', [id]))!)
  const action = checked && !before.checked ? 'complete' : 'update'
  await audit(db, actor, action, id, `${actorLabel(actor)} updated ${item.name}`, item, before)
  return item
}

export async function deleteGroceryItem(db: Db, actor: ModuleActor, id: string): Promise<{ ok: true } | { error: string; status: number }> {
  await ensureGroceries(db)
  const current = await db.queryOne('SELECT * FROM grocery_items WHERE id = ? AND deleted_at IS NULL', [id])
  if (!current) return { error: 'not_found', status: 404 }
  await db.run('UPDATE grocery_items SET deleted_at = ?, updated_at = ? WHERE id = ?', [nowIso(), nowIso(), id])
  await audit(db, actor, 'delete', id, `${actorLabel(actor)} deleted ${String(current.name)}`, null, itemFromRow(current))
  return { ok: true }
}

export async function clearCheckedGroceries(db: Db, actor: ModuleActor): Promise<{ cleared: number }> {
  await ensureGroceries(db)
  const rows = await db.query('SELECT * FROM grocery_items WHERE deleted_at IS NULL AND checked = 1')
  const at = nowIso()
  for (const row of rows) {
    await db.run('UPDATE grocery_items SET deleted_at = ?, updated_at = ? WHERE id = ?', [at, at, String(row.id)])
  }
  if (rows.length) {
    await audit(db, actor, 'delete', 'checked', `${actorLabel(actor)} cleared ${rows.length} checked grocery item${rows.length === 1 ? '' : 's'}`, {
      cleared: rows.length,
    })
  }
  return { cleared: rows.length }
}

export async function setStoreFulfillment(
  db: Db,
  actor: ModuleActor,
  storeValue: unknown,
  fulfillmentValue: unknown,
): Promise<GroceryStoreState | { error: string; status: number }> {
  await ensureGroceries(db)
  const storeId = resolveStoreId(storeValue)
  if (!storeId) return { error: 'unknown_store', status: 404 }
  if (fulfillmentValue !== 'delivery' && fulfillmentValue !== 'pickup') return { error: 'invalid_fulfillment', status: 400 }
  const before = await db.queryOne('SELECT * FROM grocery_store_prefs WHERE store_id = ?', [storeId])
  await db.run('UPDATE grocery_store_prefs SET fulfillment = ?, updated_at = ?, updated_by = ? WHERE store_id = ?', [
    fulfillmentValue,
    nowIso(),
    actorLabel(actor),
    storeId,
  ])
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action: 'configure',
    entityType: 'grocery_store',
    entityId: storeId,
    moduleSlot: 'groceries',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    before,
    after: { storeId, fulfillment: fulfillmentValue },
    summary: `${actorLabel(actor)} set ${groceryStore(storeId)?.name} to ${fulfillmentValue}`,
  })
  const list = await readGroceryList(db)
  return list.stores.find((store) => store.id === storeId)!
}

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

export async function handleGroceries(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  await ensureGroceries(db)
  const url = pathOf(req).replace(/^\/api\/v1/, '/api')
  const method = req.method || 'GET'
  const raw = method === 'GET' || method === 'DELETE' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS)
  if (!actor) return

  if ((url === '/api/groceries' || url === '/api/groceries/items') && method === 'GET') {
    json(res, 200, await readGroceryList(db))
    return
  }

  if ((url === '/api/groceries' || url === '/api/groceries/items') && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) {
      json(res, 400, { error: 'invalid_json' })
      return
    }
    const created = await addGroceryItem(db, actor, body)
    if ('error' in created) {
      json(res, 400, created)
      return
    }
    json(res, 201, created)
    return
  }

  if (url === '/api/groceries/clear-checked' && method === 'POST') {
    json(res, 200, await clearCheckedGroceries(db, actor))
    return
  }

  if (url === '/api/groceries/stores' && method === 'GET') {
    json(res, 200, (await readGroceryList(db)).stores)
    return
  }

  const storeMatch = url.match(/^\/api\/groceries\/stores\/([^/]+)$/)
  if (storeMatch && (method === 'PATCH' || method === 'PUT')) {
    const body = parseJsonBody(raw)
    if (!body) {
      json(res, 400, { error: 'invalid_json' })
      return
    }
    const updated = await setStoreFulfillment(db, actor, decodeURIComponent(storeMatch[1]), body.fulfillment)
    if ('error' in updated) {
      json(res, updated.status, { error: updated.error })
      return
    }
    json(res, 200, updated)
    return
  }

  const itemMatch = url.match(/^\/api\/groceries\/items\/([^/]+)$/)
  if (itemMatch && method === 'PATCH') {
    const body = parseJsonBody(raw)
    if (!body) {
      json(res, 400, { error: 'invalid_json' })
      return
    }
    const updated = await updateGroceryItem(db, actor, itemMatch[1], body)
    if ('error' in updated) {
      json(res, updated.status, { error: updated.error })
      return
    }
    json(res, 200, updated)
    return
  }
  if (itemMatch && method === 'DELETE') {
    const deleted = await deleteGroceryItem(db, actor, itemMatch[1])
    if ('error' in deleted) {
      json(res, deleted.status, { error: deleted.error })
      return
    }
    json(res, 200, deleted)
    return
  }

  json(res, 404, { error: 'not_found' })
}
