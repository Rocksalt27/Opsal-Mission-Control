import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { nowIso } from './util.ts'

const SEED_ID = 'jan1-nebulizer-todo'

const TODO = {
  id: 'jan1-frida-nebulizer',
  title: 'Buy Frida nebulizer and racemic epinephrine',
  notes: 'Preventative care for kids in case of croup',
  sortOrder: 920,
}

function matches(title: string): boolean {
  return /nebulizer/i.test(title) || /racemic epinephrine/i.test(title) || (/frida/i.test(title) && /croup|epinephrine/i.test(title))
}

export async function ensureJan1NebulizerTodo(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `)
  const applied = await db.queryOne('SELECT id FROM hub_seeds WHERE id = ?', [SEED_ID])
  if (applied) return

  const existingId = await db.queryOne('SELECT id FROM module_items WHERE id = ?', [TODO.id])
  const rows = await db.query("SELECT id, title, status FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL")
  const match = rows.find((row) => matches(String(row.title)))
  const at = nowIso()
  if (!existingId && !match) {
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, NULL, 1, 'system', NULL, NULL, 'system', NULL, NULL, ?, ?)`,
      [
        TODO.id,
        TODO.title,
        db.dialect === 'sqlite' ? jsonParam(db, []) : '{}',
        jsonParam(db, { priority: 'normal', timeframe: 'soon', notes: TODO.notes, sortOrder: TODO.sortOrder, seed: SEED_ID }),
        at,
        at,
      ],
    )
  }

  await db.run('INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)', [SEED_ID, at])
}
