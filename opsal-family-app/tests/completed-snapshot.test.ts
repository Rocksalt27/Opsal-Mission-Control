import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { openDatabase } from '../backend/src/db.ts'
import { readBattleList, saveBattleList } from '../backend/src/battle.ts'
import { ensureDec30Reconcile } from '../backend/src/dec30-reconcile.ts'
import { applyLiveSnapshot, readLiveSnapshotFile, readLiveStatus } from '../backend/src/live-snapshot.ts'
import { createTodo, patchTodo, readTodosMaintenance } from '../backend/src/maintenance.ts'
import { readFinance } from '../backend/src/finance.ts'
import { readFamilyCalendar } from '../backend/src/family-calendar.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import type { Db } from '../backend/src/db.ts'

describe('completed history and live snapshot', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-completed-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('stores completedAt when a to-do is marked done', async () => {
    const actor = { kind: 'person' as const, personId: 'bruce' as const }
    const created = await createTodo(db, actor, { title: 'Finish the thank-you notes', notes: 'Use the blue cards', scheduledDate: '2026-12-30' })
    assert.equal('error' in created, false)
    if ('error' in created) return
    const done = await patchTodo(db, actor, created.id, { status: 'done' })
    assert.equal('error' in done, false)
    if ('error' in done) return
    assert.equal(done.status, 'done')
    assert.equal(typeof done.completedAt, 'string')
    const again = await readTodosMaintenance(db)
    const stored = again.todos.find((todo) => todo.id === created.id)
    assert.equal(stored?.completedAt, done.completedAt)
    assert.equal(stored?.notes, 'Use the blue cards')
    assert.equal(stored?.scheduledDate, '2026-12-30')
  })

  it('applies the live snapshot without wiping user to-dos, battle list, or completion history', async () => {
    const actor = { kind: 'person' as const, personId: 'summer' as const }
    const kept = await createTodo(db, actor, { title: 'Keep this note', notes: 'Do not wipe', scheduledDate: '2026-12-31' })
    assert.equal('error' in kept, false)
    if ('error' in kept) return
    await saveBattleList(db, '2026-12-30', [kept.id], 'summer')
    const done = await patchTodo(db, actor, kept.id, { status: 'done' })
    assert.equal('error' in done, false)
    if ('error' in done) return

    const snapshot = readLiveSnapshotFile()
    const newer = { ...snapshot, updatedAt: '2026-12-31T13:00:00.000Z' }
    const applied = await applyLiveSnapshot(db, newer)
    assert.equal(applied, true)

    const todos = await readTodosMaintenance(db)
    const stored = todos.todos.find((todo) => todo.id === kept.id)
    assert.equal(stored?.notes, 'Do not wipe')
    assert.equal(stored?.scheduledDate, '2026-12-31')
    assert.equal(stored?.status, 'done')
    assert.equal(stored?.completedAt, done.completedAt)
    const battle = await readBattleList(db, '2026-12-31')
    assert.equal(battle.itemIds.includes(kept.id), true)

    const live = await readLiveStatus(db)
    assert.equal(live.updatedAt, newer.updatedAt)
    const finance = await readFinance(db)
    assert.equal(finance.accounts?.find((account) => account.id === 'checking')?.balance, 10300.36)
    const calendar = await readFamilyCalendar(db, 'week')
    assert.equal(calendar.items.some((item) => item.title.includes('Print Day 10') || item.title.includes('White chicken chili') || item.title.includes('Green Ember')), true)
  })

  it('marks Summer Dec 30 completed items and drops duplicate Bend or lantern rows', async () => {
    const actor = { kind: 'person' as const, personId: 'summer' as const }
    await db.run("DELETE FROM hub_seeds WHERE id = 'dec30-528-sync'")
    const extraBend = await createTodo(db, actor, { title: 'Bend trip packing list' })
    const extraLantern = await createTodo(db, actor, { title: 'Valley lantern walk' })
    const secondLantern = await createTodo(db, actor, { title: 'Valley lantern walk tickets' })
    assert.equal('error' in extraBend || 'error' in extraLantern || 'error' in secondLantern, false)
    await ensureDec30Reconcile(db)

    const todos = await readTodosMaintenance(db)
    const toyota = todos.todos.find((todo) => todo.title === 'Schedule Toyota maintenance')
    const fireplace = todos.todos.find((todo) => todo.title === 'Fireplace fixing')
    const allie = todos.todos.find((todo) => /^Text Allie\b/i.test(todo.title))
    const molly = todos.todos.find((todo) => /Molly/i.test(todo.title) && /together/i.test(todo.title))
    const rosemary = todos.todos.find((todo) => /Rosemary/i.test(todo.title) && /Circle Round/i.test(todo.title))
    const priscilla = todos.todos.find((todo) => /^Call Priscilla\b/i.test(todo.title))
    const garage = todos.todos.find((todo) => /Garage cleanup day/i.test(todo.title))
    const blanket = todos.todos.find((todo) => /blanket with Grandma/i.test(todo.title))
    for (const todo of [toyota, fireplace, allie, molly, rosemary, priscilla, garage, blanket]) {
      assert.equal(todo?.status, 'done')
      assert.equal(typeof todo?.completedAt, 'string')
    }
    assert.equal(fireplace?.completedAt?.startsWith('2026-12-29'), true)
    assert.equal(allie?.completedAt?.startsWith('2026-12-30'), true)

    const bend = todos.todos.filter((todo) => /bend trip/i.test(todo.title) && !/priscilla/i.test(todo.title))
    const lantern = todos.todos.filter((todo) => /valley lantern walk/i.test(todo.title))
    assert.equal(bend.length, 1)
    assert.equal(lantern.length, 1)
  })
})
