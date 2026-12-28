import type { IncomingMessage, ServerResponse } from 'node:http'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { authorizeModuleActor, parseJsonBody, readModuleBody } from './module-auth.ts'
import { nowIso, todayInPt, uuid } from './util.ts'

export type WishItem = {
  id: string
  title: string
  ownerId: string
  estimatedCostUsd: number | null
  notes: string
  checked: boolean
}

export type MoneyCheckin = {
  month: string
  lastMonthReview: string
  nextMonthPlan: string
  overtimeNotes: string
  hangups: string
}

const WISH_SEED: Array<{ id: string; title: string; estimatedCostUsd: number | null; notes: string }> = [
  { id: 'wish-couch', title: 'Nicer (not too nice) couch', estimatedCostUsd: 1000, notes: 'Once Luke finishes potty training' },
  { id: 'wish-rug', title: 'Kilim wool rug', estimatedCostUsd: 600, notes: '' },
  { id: 'wish-pitchers', title: 'Glass or ceramic pitchers to replace plastic pitchers', estimatedCostUsd: null, notes: '' },
  { id: 'wish-teapot', title: 'Larger teapot with small teacups for tea time', estimatedCostUsd: null, notes: '' },
  { id: 'wish-garland', title: 'Live garland for the bare walls', estimatedCostUsd: null, notes: '' },
  { id: 'wish-airpods', title: 'New AirPods', estimatedCostUsd: null, notes: '' },
]

export async function ensureWishlist(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS wish_list_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      estimated_cost_usd REAL,
      notes TEXT,
      checked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE IF NOT EXISTS money_checkins (
      month TEXT PRIMARY KEY,
      last_month_review TEXT,
      next_month_plan TEXT,
      overtime_notes TEXT,
      hangups TEXT,
      updated_at TEXT NOT NULL
    );
  `)
  const at = nowIso()
  for (const item of WISH_SEED) {
    const existing = await db.queryOne('SELECT id FROM wish_list_items WHERE id = ?', [item.id])
    if (existing) continue
    await db.run(
      `INSERT INTO wish_list_items (id, title, owner_id, estimated_cost_usd, notes, checked, created_at, updated_at, deleted_at)
       VALUES (?, ?, 'summer', ?, ?, 0, ?, ?, NULL)`,
      [item.id, item.title, item.estimatedCostUsd, item.notes, at, at],
    )
  }
}

function itemFromRow(row: Record<string, unknown>): WishItem {
  return {
    id: String(row.id),
    title: String(row.title),
    ownerId: String(row.owner_id),
    estimatedCostUsd: row.estimated_cost_usd == null ? null : Number(row.estimated_cost_usd),
    notes: String(row.notes ?? ''),
    checked: Number(row.checked) === 1,
  }
}

export async function readWishlist(db: Db): Promise<{ items: WishItem[]; checkin: MoneyCheckin }> {
  await ensureWishlist(db)
  const month = todayInPt().slice(0, 7)
  const items = (await db.query('SELECT * FROM wish_list_items WHERE deleted_at IS NULL ORDER BY checked ASC, title ASC')).map(itemFromRow)
  const row = await db.queryOne<Record<string, unknown>>('SELECT * FROM money_checkins WHERE month = ?', [month])
  return {
    items,
    checkin: {
      month,
      lastMonthReview: String(row?.last_month_review ?? ''),
      nextMonthPlan: String(row?.next_month_plan ?? ''),
      overtimeNotes: String(row?.overtime_notes ?? ''),
      hangups: String(row?.hangups ?? ''),
    },
  }
}

export async function handleWishlist(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  const url = ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
  const method = (req.method || 'GET').toUpperCase()
  const raw = method === 'GET' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, new Set(['chief-bot', 'ramit']))
  if (!actor) return json(res, 401, { error: 'unauthorized' })
  if (url === '/api/wishlist' && method === 'GET') return json(res, 200, await readWishlist(db))
  if (url === '/api/wishlist/items' && method === 'POST') {
    await ensureWishlist(db)
    const body = parseJsonBody(raw) ?? {}
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : ''
    if (!title) return json(res, 400, { error: 'title_required' })
    const id = uuid()
    const at = nowIso()
    const cost = typeof body.estimatedCostUsd === 'number' ? body.estimatedCostUsd : null
    await db.run(
      `INSERT INTO wish_list_items (id, title, owner_id, estimated_cost_usd, notes, checked, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, NULL)`,
      [id, title, actor.kind === 'person' ? actor.personId : 'summer', cost, typeof body.notes === 'string' ? body.notes.slice(0, 240) : '', at, at],
    )
    return json(res, 201, itemFromRow((await db.queryOne('SELECT * FROM wish_list_items WHERE id = ?', [id]))!))
  }
  const itemMatch = url.match(/^\/api\/wishlist\/items\/([^/]+)$/)
  if (itemMatch && method === 'PATCH') {
    await ensureWishlist(db)
    const current = await db.queryOne('SELECT * FROM wish_list_items WHERE id = ? AND deleted_at IS NULL', [itemMatch[1]])
    if (!current) return json(res, 404, { error: 'not_found' })
    const before = itemFromRow(current)
    const body = parseJsonBody(raw) ?? {}
    const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 120) : before.title
    const notes = typeof body.notes === 'string' ? body.notes.slice(0, 240) : before.notes
    const cost = body.estimatedCostUsd === null ? null : typeof body.estimatedCostUsd === 'number' ? body.estimatedCostUsd : before.estimatedCostUsd
    const checked = typeof body.checked === 'boolean' ? body.checked : before.checked
    await db.run('UPDATE wish_list_items SET title = ?, notes = ?, estimated_cost_usd = ?, checked = ?, updated_at = ? WHERE id = ?', [
      title,
      notes,
      cost,
      checked ? 1 : 0,
      nowIso(),
      before.id,
    ])
    return json(res, 200, itemFromRow((await db.queryOne('SELECT * FROM wish_list_items WHERE id = ?', [before.id]))!))
  }
  if (url === '/api/wishlist/checkin' && method === 'PUT') {
    await ensureWishlist(db)
    const body = parseJsonBody(raw) ?? {}
    const month = todayInPt().slice(0, 7)
    const text = (value: unknown) => (typeof value === 'string' ? value.slice(0, 500) : '')
    const existing = await db.queryOne('SELECT month FROM money_checkins WHERE month = ?', [month])
    const values = [text(body.lastMonthReview), text(body.nextMonthPlan), text(body.overtimeNotes), text(body.hangups), nowIso(), month]
    if (existing) {
      await db.run(
        'UPDATE money_checkins SET last_month_review = ?, next_month_plan = ?, overtime_notes = ?, hangups = ?, updated_at = ? WHERE month = ?',
        values,
      )
    } else {
      await db.run(
        'INSERT INTO money_checkins (last_month_review, next_month_plan, overtime_notes, hangups, updated_at, month) VALUES (?, ?, ?, ?, ?, ?)',
        values,
      )
    }
    return json(res, 200, (await readWishlist(db)).checkin)
  }
  json(res, 404, { error: 'not_found' })
}
