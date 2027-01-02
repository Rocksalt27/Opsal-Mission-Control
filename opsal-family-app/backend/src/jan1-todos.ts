import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { nowIso } from './util.ts'

const TODOS = [
  {
    id: 'jan1-fence',
    title: 'Repair temporary fence',
    notes: 'Temporary fence repair after the tree came down.',
    sortOrder: 900,
  },
  {
    id: 'jan1-brad-deductible',
    title: 'Prepare to pay neighbor Brad $1,000 for insurance deductible',
    notes: "Good-neighbor payment toward Brad's ~$1,000 insurance deductible from our tree falling on his house — ready when they approach us.",
    sortOrder: 901,
  },
] as const

export async function ensureJan1Todos(db: Db): Promise<void> {
  const at = nowIso()
  for (const todo of TODOS) {
    const existingId = await db.queryOne('SELECT id FROM module_items WHERE id = ?', [todo.id])
    if (existingId) continue
    const existingTitle = await db.queryOne(
      "SELECT id FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL AND title = ?",
      [todo.title],
    )
    if (existingTitle) continue
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, NULL, 1, 'system', NULL, NULL, 'system', NULL, NULL, ?, ?)`,
      [
        todo.id,
        todo.title,
        db.dialect === 'sqlite' ? jsonParam(db, []) : '{}',
        jsonParam(db, { priority: 'normal', timeframe: 'soon', notes: todo.notes, sortOrder: todo.sortOrder, seed: 'jan1' }),
        at,
        at,
      ],
    )
  }
}
