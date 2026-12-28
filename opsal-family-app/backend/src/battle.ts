import type { IncomingMessage, ServerResponse } from 'node:http'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { authorizeModuleActor, parseJsonBody, readModuleBody } from './module-auth.ts'
import { nowIso, parseJson, todayInPt } from './util.ts'

export type BattleListState = {
  date: string
  itemIds: string[]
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

export async function readBattleList(db: Db, date = todayInPt()): Promise<BattleListState> {
  await ensureBattleLists(db)
  const row = await db.queryOne<{ item_ids: unknown }>('SELECT item_ids FROM battle_lists WHERE battle_date = ?', [date])
  const itemIds = row ? parseJson<string[]>(row.item_ids, []) : []
  return { date, itemIds: Array.isArray(itemIds) ? itemIds.map(String) : [] }
}

export async function saveBattleList(db: Db, date: string, itemIds: string[], createdBy: string): Promise<BattleListState> {
  await ensureBattleLists(db)
  const unique = [...new Set(itemIds.filter(Boolean))]
  const existing = await db.queryOne('SELECT battle_date FROM battle_lists WHERE battle_date = ?', [date])
  if (existing) {
    await db.run('UPDATE battle_lists SET item_ids = ?, created_at = ?, created_by = ? WHERE battle_date = ?', [
      jsonParam(db, unique),
      nowIso(),
      createdBy,
      date,
    ])
  } else {
    await db.run('INSERT INTO battle_lists (battle_date, item_ids, created_at, created_by) VALUES (?, ?, ?, ?)', [
      date,
      jsonParam(db, unique),
      nowIso(),
      createdBy,
    ])
  }
  return { date, itemIds: unique }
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
    const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : todayInPt()
    const who = actor.kind === 'person' ? actor.personId : actor.botId
    return json(res, 200, await saveBattleList(db, date, ids, who))
  }
  json(res, 404, { error: 'not_found' })
}
