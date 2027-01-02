import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { openDatabase } from '../backend/src/db.ts'
import { readTodosMaintenance } from '../backend/src/maintenance.ts'
import { readWishlist } from '../backend/src/wishlist.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import type { Db } from '../backend/src/db.ts'

describe('jan 1 batch 2 and 3 reconcile', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-batch23-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('adds missing open, completed, and wish-list items without duplicating existing ones', async () => {
    const todos = await readTodosMaintenance(db)
    const open = todos.todos.filter((todo) => todo.status !== 'done')
    const done = todos.todos.filter((todo) => todo.status === 'done')

    assert.equal(open.filter((todo) => /nordfjord|akle couch quilt/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /permanent makeup/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /tesla hubcap/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /legos per pound/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /leather couch to george/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /tax advisor/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /bend trip/i.test(todo.title) && !/priscilla/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /irish dance/i.test(todo.title)).length, 1)
    assert.equal(open.some((todo) => /potty train luke/i.test(todo.title)), false)

    assert.equal(done.some((todo) => /molly/i.test(todo.title)), true)
    assert.equal(done.some((todo) => /potty train luke/i.test(todo.title) && todo.completedAt), true)
    assert.equal(done.some((todo) => /powell/i.test(todo.title)), true)
    assert.equal(done.some((todo) => /katie/i.test(todo.title)), true)
    assert.equal(done.some((todo) => /lantern stroll/i.test(todo.title)), true)
    assert.equal(done.filter((todo) => /fireplace fixing/i.test(todo.title)).length, 1)

    const birthday = open.find((todo) => /water rescue/i.test(todo.title) || /bruce's birthday/i.test(todo.title))
    assert.equal(birthday?.scheduledDate, '2027-03-24')
    assert.equal(open.filter((todo) => /gmail/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /^photos\b/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /homeschool topics/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /ipad/i.test(todo.title) && /channel/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /journal writing/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /reseed the lawn/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /stain the fence/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /refrigerator cubbies/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /drywall patching/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /chair covers/i.test(todo.title)).length, 1)
    assert.equal(open.filter((todo) => /newport trip/i.test(todo.title)).length, 1)

    const wish = await readWishlist(db)
    assert.equal(wish.items.filter((item) => /couch/i.test(item.title)).length, 1)
    assert.equal(wish.items.filter((item) => /airpods/i.test(item.title)).length, 1)
    assert.equal(wish.items.filter((item) => /serrated knife/i.test(item.title)).length, 1)
    assert.equal(wish.items.length, 7)
    assert.equal(wish.items.find((item) => item.id === 'wish-couch')?.title, 'Nicer (not too nice) couch')
  })
})
