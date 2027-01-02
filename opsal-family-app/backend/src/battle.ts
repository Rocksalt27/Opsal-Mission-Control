import type { IncomingMessage, ServerResponse } from 'node:http'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { authorizeModuleActor, parseJsonBody, readModuleBody } from './module-auth.ts'
import { nowIso, parseJson, todayInPt } from './util.ts'

const PERSISTENT = 'persistent'

export type BattleListState = {
  date: string
  itemIds: string[]
}

type StoredBattle = {
  itemIds: string[]
  excludedIds: string[]
}

export async function ensureBattleLists(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS battle_lists (
      battle_date TEXT PRIMARY KEY,
      item_ids TEXT NOT NULL,
      created_at TEXT NOT NULL,
      created_by TEXT
    );
  `)
}

function parseStored(raw: unknown): StoredBattle {
  const parsed = parseJson<unknown>(raw, [])
  if (Array.isArray(parsed)) return { itemIds: parsed.map(String), excludedIds: [] }
  if (parsed && typeof parsed === 'object') {
    const row = parsed as { itemIds?: unknown; excludedIds?: unknown }
    return {
      itemIds: Array.isArray(row.itemIds) ? row.itemIds.map(String) : [],
      excludedIds: Array.isArray(row.excludedIds) ? row.excludedIds.map(String) : [],
    }
  }
  return { itemIds: [], excludedIds: [] }
}

async function loadStored(db: Db): Promise<StoredBattle> {
  await ensureBattleLists(db)
  const persistent = await db.queryOne<{ item_ids: unknown }>('SELECT item_ids FROM battle_lists WHERE battle_date = ?', [PERSISTENT])
  if (persistent) return parseStored(persistent.item_ids)
  const rows = await db.query<{ item_ids: unknown }>('SELECT item_ids FROM battle_lists')
  const itemIds = [...new Set(rows.flatMap((row) => parseStored(row.item_ids).itemIds))]
  return { itemIds, excludedIds: [] }
}

async function writeStored(db: Db, stored: StoredBattle, createdBy: string): Promise<void> {
  const existing = await db.queryOne('SELECT battle_date FROM battle_lists WHERE battle_date = ?', [PERSISTENT])
  const payload = jsonParam(db, stored)
  if (existing) {
    await db.run('UPDATE battle_lists SET item_ids = ?, created_at = ?, created_by = ? WHERE battle_date = ?', [payload, nowIso(), createdBy, PERSISTENT])
  } else {
    await db.run('INSERT INTO battle_lists (battle_date, item_ids, created_at, created_by) VALUES (?, ?, ?, ?)', [PERSISTENT, payload, nowIso(), createdBy])
  }
}

async function dueScheduledIds(db: Db, today: string): Promise<string[]> {
  const rows = await db.query<{ id: string; status: string; data: unknown }>(
    "SELECT id, status, data FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL",
  )
  return rows
    .filter((row) => row.status !== 'done')
    .filter((row) => {
      const data = parseJson<Record<string, unknown>>(row.data, {})
      return typeof data.scheduledDate === 'string' && data.scheduledDate <= today
    })
    .map((row) => String(row.id))
}

export async function readBattleList(db: Db, date = todayInPt()): Promise<BattleListState> {
  const stored = await loadStored(db)
  const due = await dueScheduledIds(db, date)
  const excluded = new Set(stored.excludedIds)
  const itemIds = [...new Set([...stored.itemIds, ...due.filter((id) => !excluded.has(id))])]
  if (itemIds.length !== stored.itemIds.length || itemIds.some((id) => !stored.itemIds.includes(id))) {
    await writeStored(db, { itemIds, excludedIds: stored.excludedIds }, 'system')
  }
  return { date, itemIds }
}

export async function saveBattleList(db: Db, _date: string, itemIds: string[], createdBy: string): Promise<BattleListState> {
  const stored = await loadStored(db)
  const unique = [...new Set(itemIds.filter(Boolean))]
  const removed = stored.itemIds.filter((id) => !unique.includes(id))
  const excludedIds = [...new Set([...stored.excludedIds.filter((id) => !unique.includes(id)), ...removed])]
  await writeStored(db, { itemIds: unique, excludedIds }, createdBy)
  return { date: todayInPt(), itemIds: unique }
}

export async function handleBattleList(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  const url = ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
  const method = (req.method || 'GET').toUpperCase()
  const raw = method === 'GET' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, new Set(['chief-bot', 'ramit']))
  if (!actor) return json(res, 401, { error: 'unauthorized' })
  if (url === '/api/battle-list' && method === 'GET') {
    return json(res, 200, await readBattleList(db))
  }
  if (url === '/api/battle-list' && method === 'PUT') {
    const body = parseJsonBody(raw) ?? {}
    const ids = Array.isArray(body.itemIds) ? body.itemIds.map(String) : []
    const who = actor.kind === 'person' ? actor.personId : actor.botId
    return json(res, 200, await saveBattleList(db, todayInPt(), ids, who))
  }
  json(res, 404, { error: 'not_found' })
}
