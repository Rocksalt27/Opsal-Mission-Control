import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { openDatabase } from '../backend/src/db.ts'
import { readBattleList } from '../backend/src/battle.ts'
import { ensureJan1AnnonTodos } from '../backend/src/jan1-annon.ts'
import { createTodo, readTodosMaintenance } from '../backend/src/maintenance.ts'
import { readWishlist } from '../backend/src/wishlist.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import type { Db } from '../backend/src/db.ts'

describe('jan 1 Annon to-dos', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-annon-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('adds the two Annon items once and leaves the Ato shoes row intact', async () => {
    const before = await readTodosMaintenance(db)
    const shoes = before.todos.find((todo) => todo.title === 'Teach Annon to tie his shoes')
    const vest = before.todos.find((todo) => todo.title === 'Buy life vest for Annon')
    const ato = before.todos.find((todo) => todo.id === 'st-ato')
    assert.equal(shoes?.notes, 'Before winter break ends (January)')
    assert.equal(shoes?.status, 'open')
    assert.equal(vest?.notes, "January / Soon · long-standing item — don't want to be caught without one when needed")
    assert.equal(vest?.status, 'open')
    assert.equal(ato?.title, 'Ato shoes/socks/lifejacket')
    assert.equal(ato?.status, 'open')
    assert.match(ato?.notes ?? '', /January/)
    assert.equal(before.todos.filter((todo) => /life ?vest|lifejacket/i.test(todo.title)).length, 2)

    const kept = await createTodo(db, { kind: 'person', personId: 'summer' }, { title: 'Keep this existing to-do', notes: 'Do not change' })
    assert.equal('error' in kept, false)
    const battleBefore = await readBattleList(db)
    const wishBefore = await readWishlist(db)
    await db.run("DELETE FROM hub_seeds WHERE id = 'jan1-annon-todos'")
    await ensureJan1AnnonTodos(db)
    await seedDatabase(db)
    const after = await readTodosMaintenance(db)
    assert.equal(after.todos.filter((todo) => todo.title === 'Teach Annon to tie his shoes').length, 1)
    assert.equal(after.todos.filter((todo) => todo.title === 'Buy life vest for Annon').length, 1)
    assert.equal(after.todos.find((todo) => todo.id === 'st-ato')?.title, 'Ato shoes/socks/lifejacket')
    assert.equal(after.todos.some((todo) => todo.title === 'Keep this existing to-do' && todo.notes === 'Do not change'), true)
    assert.deepEqual((await readBattleList(db)).itemIds, battleBefore.itemIds)
    assert.equal((await readWishlist(db)).items.length, wishBefore.items.length)
  })
})
