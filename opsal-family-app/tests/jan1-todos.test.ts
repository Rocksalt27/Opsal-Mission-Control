import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { openDatabase } from '../backend/src/db.ts'
import { ensureJan1Todos } from '../backend/src/jan1-todos.ts'
import { createTodo, readTodosMaintenance } from '../backend/src/maintenance.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import type { Db } from '../backend/src/db.ts'

describe('jan 1 master to-dos', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-jan1-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('adds the fence and Brad deductible items once and leaves other to-dos alone', async () => {
    const before = await readTodosMaintenance(db)
    const fence = before.todos.find((todo) => todo.id === 'jan1-fence')
    const brad = before.todos.find((todo) => todo.id === 'jan1-brad-deductible')
    assert.equal(fence?.title, 'Repair temporary fence')
    assert.match(fence?.notes ?? '', /Temporary fence repair after the tree came down/)
    assert.equal(fence?.status, 'open')
    assert.equal(brad?.title, 'Prepare to pay neighbor Brad $1,000 for insurance deductible')
    assert.equal(
      brad?.notes,
      "Good-neighbor payment toward Brad's ~$1,000 insurance deductible from our tree falling on his house — ready when they approach us.",
    )
    const kept = await createTodo(db, { kind: 'person', personId: 'bruce' }, { title: 'Keep this existing to-do', notes: 'Do not change' })
    assert.equal('error' in kept, false)
    await ensureJan1Todos(db)
    await seedDatabase(db)
    const after = await readTodosMaintenance(db)
    assert.equal(after.todos.filter((todo) => todo.title === 'Repair temporary fence').length, 1)
    assert.equal(after.todos.filter((todo) => todo.title === 'Prepare to pay neighbor Brad $1,000 for insurance deductible').length, 1)
    assert.equal(after.todos.some((todo) => todo.title === 'Keep this existing to-do' && todo.notes === 'Do not change'), true)
    assert.equal(after.todos.some((todo) => todo.title === 'Buy snow socks'), true)
  })
})
