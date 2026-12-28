import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { nowIso } from './util.ts'

const TODOS = [
  {
    id: 'dec28-govee',
    title: 'Troubleshoot or replace the Govee lights on the left-hand side',
    timeframe: 'soon',
  },
  {
    id: 'dec28-lawn',
    title: 'Reseed the lawn in spring, including thatching and leveling',
    timeframe: 'spring',
  },
  {
    id: 'dec28-cubbies',
    title: 'Find and reorder 3 broken plastic refrigerator cubbies',
    timeframe: 'someday',
  },
  {
    id: 'dec28-fence',
    title: 'Stain the fence and possibly stain the concrete in the spring',
    timeframe: 'spring',
  },
] as const

export async function ensureDec28Seed(db: Db): Promise<void> {
  const at = nowIso()
  for (const todo of TODOS) {
    const existing = await db.queryOne('SELECT id FROM module_items WHERE id = ?', [todo.id])
    if (existing) continue
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, 'summer', 1, 'person', 'summer', NULL, 'person', 'summer', NULL, ?, ?)`,
      [
        todo.id,
        todo.title,
        db.dialect === 'sqlite' ? jsonParam(db, ['maintenance', 'home']) : '{maintenance,home}',
        jsonParam(db, {
          priority: 'normal',
          timeframe: todo.timeframe,
          notes: 'House maintenance',
          module: 'maintenance',
          durationMinutes: 30,
          scope: 'one-shot',
          seed: 'dec28',
        }),
        at,
        at,
      ],
    )
  }
}
