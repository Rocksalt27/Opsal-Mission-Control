import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { addDays } from '../shared/maintenance.ts'
import { batchOf, isImminent } from '../shared/todo-triage.ts'
import { openDatabase } from '../backend/src/db.ts'
import { createTodo, patchTodo, readTodosMaintenance, snoozeTodo } from '../backend/src/maintenance.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import { todayInPt } from '../backend/src/util.ts'
import type { Db } from '../backend/src/db.ts'

describe('unified master to-do list', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-triage-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('does not auto-assign an owner and keeps an explicit choice', async () => {
    const created = await createTodo(db, { kind: 'person', personId: 'bruce' }, { title: 'Call the dentist' })
    assert.equal('error' in created, false)
    if ('error' in created) return
    assert.equal(created.assignee, 'shared')
    assert.equal(created.botLane, 'none')
    const overridden = await createTodo(db, { kind: 'person', personId: 'summer' }, { title: 'Call the school', ownerId: 'summer', assignee: 'summer', durationMinutes: 30, priority: 'medium', scope: 'couple-days' })
    assert.equal('error' in overridden, false)
    if ('error' in overridden) return
    assert.equal(overridden.assignee, 'summer')
    assert.equal(overridden.durationMinutes, 30)
    assert.equal(overridden.priority, 'normal')
    assert.equal(overridden.scope, 'couple-days')
    const kid = await createTodo(db, { kind: 'person', personId: 'summer' }, { title: 'Pack the lunch', assignee: 'luke' })
    assert.equal('error' in kid, false)
    if ('error' in kid) return
    assert.equal(kid.assignee, 'luke')
  })

  it('pins at most three daily top items, snoozes to a date, and stores a bucket', async () => {
    const actor = { kind: 'person' as const, personId: 'bruce' as const }
    const ids: string[] = []
    for (const title of ['Focus one', 'Focus two', 'Focus three', 'Focus four']) {
      const created = await createTodo(db, actor, { title, ownerId: 'bruce', timeframe: 'this_week', dueDate: addDays(todayInPt(), 2) })
      assert.equal('error' in created, false)
      if ('error' in created) return
      ids.push(created.id)
      assert.equal(created.timeframe, 'this_week')
    }
    for (const id of ids.slice(0, 3)) {
      const pinned = await patchTodo(db, actor, id, { dailyTop: true })
      assert.equal('error' in pinned, false)
    }
    const fourth = await patchTodo(db, actor, ids[3], { dailyTop: true })
    assert.equal('error' in fourth && fourth.error, 'daily_top_full')
    const until = addDays(todayInPt(), 7)
    const snoozed = await snoozeTodo(db, actor, ids[0], until)
    assert.equal('error' in snoozed, false)
    if ('error' in snoozed) return
    assert.equal(snoozed.snoozedUntil, until)
    const state = await readTodosMaintenance(db)
    assert.equal(state.todos.filter((todo) => todo.dailyTop && todo.status !== 'done').length, 3)
    assert.equal(isImminent({ status: 'open', dueDate: todayInPt(), snoozedUntil: null }, todayInPt()), true)
    assert.equal(batchOf('Call the dentist', [], null), 'Phone calls')
  })

  it('reads older to-dos that have no duration or helper fields', async () => {
    const state = await readTodosMaintenance(db)
    const older = state.todos.find((todo) => todo.id === 'st-peloton')
    assert.ok(older)
    assert.equal(older?.durationMinutes, 15)
    assert.equal(older?.dailyTop, false)
    assert.equal(older?.helperBot, null)
  })
})
