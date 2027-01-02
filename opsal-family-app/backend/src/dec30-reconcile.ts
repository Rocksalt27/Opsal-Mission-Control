import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { parseJson } from './util.ts'

const SEED_ID = 'dec30-528-sync'

const COMPLETIONS: Array<{ match: (title: string) => boolean; completedAt: string }> = [
  { match: (title) => /^schedule toyota maintenance\b/i.test(title), completedAt: '2026-12-30T13:28:00.000Z' },
  { match: (title) => /fireplace fixing/i.test(title), completedAt: '2026-12-29T20:00:00.000Z' },
  { match: (title) => /^text allie\b/i.test(title), completedAt: '2026-12-30T13:28:00.000Z' },
  { match: (title) => /get together with (neighbor )?molly\b/i.test(title), completedAt: '2026-12-30T13:28:00.000Z' },
  { match: (title) => /rosemary/i.test(title) && /circle round/i.test(title), completedAt: '2026-12-30T13:28:00.000Z' },
  { match: (title) => /^call priscilla\b/i.test(title), completedAt: '2026-12-30T13:28:00.000Z' },
  { match: (title) => /garage cleanup day/i.test(title), completedAt: '2026-12-30T13:28:00.000Z' },
  { match: (title) => /plan blanket with grandma/i.test(title), completedAt: '2026-12-30T13:28:00.000Z' },
]

function isBendTrip(title: string): boolean {
  return /bend trip/i.test(title) && !/priscilla/i.test(title)
}

function isValleyLantern(title: string): boolean {
  return /valley lantern walk/i.test(title)
}

async function markComplete(db: Db, row: Record<string, unknown>, completedAt: string): Promise<void> {
  const data = parseJson<Record<string, unknown>>(row.data, {})
  const next = { ...data, completedAt: typeof data.completedAt === 'string' ? data.completedAt : completedAt }
  await db.run('UPDATE module_items SET status = ?, data = ?, updated_at = ? WHERE id = ?', ['done', jsonParam(db, next), completedAt, String(row.id)])
}

async function dropDuplicates(db: Db, rows: Array<Record<string, unknown>>, keepId?: string): Promise<void> {
  if (rows.length < 2) return
  const ranked = [...rows].sort((a, b) => {
    if (keepId) {
      if (String(a.id) === keepId) return -1
      if (String(b.id) === keepId) return 1
    }
    return String(a.created_at).localeCompare(String(b.created_at))
  })
  const at = ranked[0] ? String(ranked[0].updated_at) : new Date().toISOString()
  for (const extra of ranked.slice(1)) {
    await db.run('UPDATE module_items SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', [at, at, String(extra.id)])
  }
}

export async function ensureDec30Reconcile(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `)
  const applied = await db.queryOne('SELECT id FROM hub_seeds WHERE id = ?', [SEED_ID])
  if (applied) return

  const todos = await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL")
  for (const row of todos) {
    const title = String(row.title)
    const rule = COMPLETIONS.find((item) => item.match(title))
    if (!rule) continue
    await markComplete(db, row, rule.completedAt)
  }

  const remaining = await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL")
  await dropDuplicates(
    db,
    remaining.filter((row) => isBendTrip(String(row.title))),
    'st-bend',
  )
  await dropDuplicates(
    db,
    remaining.filter((row) => isValleyLantern(String(row.title))),
  )

  await db.run('INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)', [SEED_ID, '2026-12-30T13:28:00.000Z'])
}
