import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { openDatabase } from '../backend/src/db.ts'
import { readBattleList, saveBattleList } from '../backend/src/battle.ts'
import { createTodo, patchTodo } from '../backend/src/maintenance.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import type { Db } from '../backend/src/db.ts'

describe('persistent battle list', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-battle-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('keeps unfinished battle items on the next day and promotes a due scheduled item', async () => {
    const actor = { kind: 'person' as const, personId: 'bruce' as const }
    const kept = await createTodo(db, actor, { title: 'Carry this over' })
    const later = await createTodo(db, actor, { title: 'Toyota later', scheduledDate: '2026-12-31' })
    const due = await createTodo(db, actor, { title: 'Due today', scheduledDate: '2026-12-30' })
    assert.equal('error' in kept || 'error' in later || 'error' in due, false)
    if ('error' in kept || 'error' in later || 'error' in due) return
    await saveBattleList(db, '2026-12-29', [kept.id], 'bruce')
    const nextDay = await readBattleList(db, '2026-12-30')
    assert.equal(nextDay.itemIds.includes(kept.id), true)
    assert.equal(nextDay.itemIds.includes(due.id), true)
    assert.equal(nextDay.itemIds.includes(later.id), false)
    const removed = await saveBattleList(db, '2026-12-30', nextDay.itemIds.filter((id) => id !== due.id), 'bruce')
    const again = await readBattleList(db, '2026-12-30')
    assert.equal(again.itemIds.includes(due.id), false)
    assert.equal(removed.itemIds.includes(kept.id), true)
    const patched = await patchTodo(db, actor, later.id, { scheduledDate: null })
    assert.equal('error' in patched, false)
    if ('error' in patched) return
    assert.equal(patched.scheduledDate, null)
  })

  it('labels the list Battle List and batches checkbox adds', () => {
    const today = readFileSync(new URL('../src/TodayHome.tsx', import.meta.url), 'utf8')
    const todos = readFileSync(new URL('../src/TodosDeck.tsx', import.meta.url), 'utf8')
    assert.equal(today.includes('Today’s Battle List'), false)
    assert.equal(today.includes('Battle List'), true)
    assert.equal(todos.includes('Add to Battle List'), true)
    assert.equal(todos.includes('Scheduled day'), true)
  })
})
