import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { openDatabase } from '../backend/src/db.ts'
import { readBattleList } from '../backend/src/battle.ts'
import { ensureJan1NebulizerTodo } from '../backend/src/jan1-nebulizer.ts'
import { createTodo, readTodosMaintenance } from '../backend/src/maintenance.ts'
import { readWishlist } from '../backend/src/wishlist.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import type { Db } from '../backend/src/db.ts'

describe('jan 1 nebulizer to-do', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-nebulizer-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('adds the Frida nebulizer item once and leaves other family data alone', async () => {
    const before = await readTodosMaintenance(db)
    const item = before.todos.find((todo) => todo.title === 'Buy Frida nebulizer and racemic epinephrine')
    assert.equal(item?.notes, 'Preventative care for kids in case of croup')
    assert.equal(item?.status, 'open')
    assert.equal(before.todos.filter((todo) => /nebulizer|racemic epinephrine/i.test(todo.title)).length, 1)

    const kept = await createTodo(db, { kind: 'person', personId: 'summer' }, { title: 'Keep this existing to-do', notes: 'Do not change' })
    assert.equal('error' in kept, false)
    const battleBefore = await readBattleList(db)
    const wishBefore = await readWishlist(db)
    await db.run("DELETE FROM hub_seeds WHERE id = 'jan1-nebulizer-todo'")
    await ensureJan1NebulizerTodo(db)
    await seedDatabase(db)
    const after = await readTodosMaintenance(db)
    assert.equal(after.todos.filter((todo) => todo.title === 'Buy Frida nebulizer and racemic epinephrine').length, 1)
    assert.equal(after.todos.some((todo) => todo.title === 'Keep this existing to-do' && todo.notes === 'Do not change'), true)
    assert.equal(after.todos.some((todo) => todo.title === 'Buy life vest for Annon'), true)
    assert.deepEqual((await readBattleList(db)).itemIds, battleBefore.itemIds)
    assert.equal((await readWishlist(db)).items.length, wishBefore.items.length)
  })
})
