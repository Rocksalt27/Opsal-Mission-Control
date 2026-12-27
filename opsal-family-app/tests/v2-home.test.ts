import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { rangeDates } from '../shared/family-calendar.ts'
import { freeWindows, fitsWindow } from '../shared/today-view.ts'
import { openDatabase } from '../backend/src/db.ts'
import { addGroceryItem, readGroceryList } from '../backend/src/groceries.ts'
import { createTodo, patchTodo, readTodosMaintenance } from '../backend/src/maintenance.ts'
import { readFamilyCalendar } from '../backend/src/family-calendar.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import type { Db } from '../backend/src/db.ts'

describe('v2 morning view', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-v2-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('keeps one grocery list and treats store tags as optional', async () => {
    const actor = { kind: 'person' as const, personId: 'bruce' as const }
    const oats = await addGroceryItem(db, actor, { name: 'Oats' })
    assert.equal('error' in oats, false)
    if ('error' in oats) return
    assert.equal(oats.storeId, '')
    const list = await readGroceryList(db)
    assert.equal(list.items.some((item) => item.name === 'Oats' && item.storeId === ''), true)
  })

  it('assigns a to-do to a bot one-shot and can approve it', async () => {
    const actor = { kind: 'person' as const, personId: 'summer' as const }
    const created = await createTodo(db, actor, { title: 'Call the dentist', assignee: 'bot' })
    assert.equal('error' in created, false)
    if ('error' in created) return
    assert.equal(created.assignee, 'bot')
    assert.equal(created.botLane, 'pending')
    const approved = await patchTodo(db, actor, created.id, { assignee: 'bot', botLane: 'approved' })
    assert.equal('error' in approved, false)
    if ('error' in approved) return
    assert.equal(approved.botLane, 'approved')
    const state = await readTodosMaintenance(db)
    assert.equal(state.todos.find((todo) => todo.id === created.id)?.botLane, 'approved')
  })

  it('returns the next 3 days and finds a free window between timed events', async () => {
    const calendar = await readFamilyCalendar(db, 'next3')
    assert.equal(calendar.range, 'next3')
    assert.equal(calendar.dates.length, 3)
    assert.deepEqual(rangeDates('2026-12-27', 'next3'), ['2026-12-28', '2026-12-29', '2026-12-30'])
    const windows = freeWindows([
      { title: 'School drop-off', timeLabel: '08:30–09:00' },
      { title: 'Shift', timeLabel: '12:00–13:00' },
    ])
    assert.equal(windows.some((window) => window.start === '09:00' && window.end === '12:00'), true)
    assert.equal(fitsWindow(20, windows), true)
  })
})
