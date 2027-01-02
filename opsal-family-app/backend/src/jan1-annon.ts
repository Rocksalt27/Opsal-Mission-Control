import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { nowIso } from './util.ts'

const SEED_ID = 'jan1-annon-todos'

const TODOS = [
  {
    id: 'jan1-annon-shoes',
    title: 'Teach Annon to tie his shoes',
    notes: 'Before winter break ends (January)',
    sortOrder: 910,
    match: (title: string) => /tie (his |annon'?s )?shoes/i.test(title) || /teach annon to tie/i.test(title),
  },
  {
    id: 'jan1-annon-life-vest',
    title: 'Buy life vest for Annon',
    notes: "January / Soon · long-standing item — don't want to be caught without one when needed",
    sortOrder: 911,
    match: (title: string) => {
      if (/^ato\b/i.test(title) && /shoes/i.test(title) && /socks/i.test(title)) return false
      return /life ?vest/i.test(title) || (/lifejacket/i.test(title) && /annon|ato/i.test(title))
    },
  },
] as const

export async function ensureJan1AnnonTodos(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `)
  const applied = await db.queryOne('SELECT id FROM hub_seeds WHERE id = ?', [SEED_ID])
  if (applied) return

  const rows = await db.query("SELECT id, title, status FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL")
  const at = nowIso()
  for (const todo of TODOS) {
    const existingId = await db.queryOne('SELECT id FROM module_items WHERE id = ?', [todo.id])
    if (existingId) continue
    const match = rows.find((row) => todo.match(String(row.title)))
    if (match) continue
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, NULL, 1, 'system', NULL, NULL, 'system', NULL, NULL, ?, ?)`,
      [
        todo.id,
        todo.title,
        db.dialect === 'sqlite' ? jsonParam(db, []) : '{}',
        jsonParam(db, { priority: 'normal', timeframe: 'soon', notes: todo.notes, sortOrder: todo.sortOrder, seed: SEED_ID }),
        at,
        at,
      ],
    )
  }

  await db.run('INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)', [SEED_ID, at])
}
