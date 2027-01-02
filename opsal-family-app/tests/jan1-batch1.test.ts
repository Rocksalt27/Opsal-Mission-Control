import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { openDatabase } from '../backend/src/db.ts'
import { readBattleList } from '../backend/src/battle.ts'
import { readTodosMaintenance } from '../backend/src/maintenance.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import { todayInPt } from '../backend/src/util.ts'
import type { Db } from '../backend/src/db.ts'

describe('jan 1 batch 1 reconcile', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-batch1-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('adds only missing items, enriches open matches, and does not reopen completed history', async () => {
    const state = await readTodosMaintenance(db)
    const open = state.todos.filter((todo) => todo.status !== 'done')
    const done = state.todos.filter((todo) => todo.status === 'done')

    assert.equal(open.filter((todo) => /govee/i.test(todo.title) && /phone/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /thank-you card/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /1password/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /^dump run$/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /peloton/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /thule/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /anne marie/i.test(todo.title)).length, 1)
    assert.equal(open.some((todo) => /^fix broken fence$/i.test(todo.title)), false)

    const fence = open.find((todo) => todo.id === 'jan1-fence')
    assert.equal(fence?.scheduledDate, '2027-01-02')
    assert.match(fence?.notes ?? '', /tree came down/)
    assert.match(fence?.notes ?? '', /Sat Jan 2/)

    const reunion = open.find((todo) => /reunion/i.test(todo.title))
    assert.equal(reunion?.scheduledDate, '2027-01-04')
    const password = open.find((todo) => /1password/i.test(todo.title))
    assert.equal(password?.scheduledDate, '2027-01-02')

    assert.equal(done.some((todo) => todo.title === 'Fireplace fixing'), true)
    const battle = await readBattleList(db)
    const due = todayInPt() >= '2027-01-02'
    assert.equal(battle.itemIds.includes('jan1-fence'), due)
    assert.equal(battle.itemIds.includes(password?.id ?? ''), due)
  })
})
