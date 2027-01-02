import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { suggestionsForDay } from '../shared/battle-match.ts'
import { openDatabase } from '../backend/src/db.ts'
import { readBattleList, saveBattleList } from '../backend/src/battle.ts'
import { ensureDec28Seed } from '../backend/src/dec28-seed.ts'
import { readTodosMaintenance } from '../backend/src/maintenance.ts'
import { ensureWishlist, readWishlist } from '../backend/src/wishlist.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import type { Db } from '../backend/src/db.ts'

describe('dec 28 redesign', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-dec28-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds Summer’s maintenance items and wish list once', async () => {
    await ensureDec28Seed(db)
    await ensureWishlist(db)
    const todos = await readTodosMaintenance(db)
    assert.equal(todos.todos.filter((todo) => todo.id.startsWith('dec28-')).length, 4)
    assert.equal(todos.todos.find((todo) => todo.id === 'dec28-govee')?.ownerId, 'summer')
    assert.equal(todos.todos.find((todo) => todo.id === 'dec28-govee')?.timeframe, 'soon')
    assert.ok(todos.todos.some((todo) => todo.id === 'st-peloton'))
    const wish = await readWishlist(db)
    assert.equal(wish.items.length, 7)
    assert.equal(wish.items.find((item) => item.id === 'wish-couch')?.estimatedCostUsd, 1000)
  })

  it('saves a daily battle list and suggests a hardware stop', async () => {
    const saved = await saveBattleList(db, '2026-12-28', ['dec28-govee', 'dec28-fence'], 'bruce')
    assert.deepEqual(saved.itemIds, ['dec28-govee', 'dec28-fence'])
    const read = await readBattleList(db, '2026-12-29')
    assert.equal(read.itemIds.includes('dec28-govee'), true)
    assert.equal(read.itemIds.includes('dec28-fence'), true)
    const suggestions = suggestionsForDay(
      [{ title: 'Home Depot run in Corvallis', detail: 'hardware pickup' }],
      [{ id: 'hvac', title: 'Replace the HVAC filter', notes: '', status: 'open' }],
    )
    assert.equal(suggestions[0]?.todoId, 'hvac')
  })

  it('ships a bright-only shell with no grocery screen and a print stylesheet', () => {
    const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
    const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
    assert.equal(css.includes('--bg: #f7f6f3'), true)
    assert.equal(css.includes('@media print'), true)
    assert.equal(css.includes('prefers-color-scheme: dark'), false)
    assert.equal(app.includes('GroceryDeck'), false)
    assert.equal(app.includes('data-screen="today"'), true)
    assert.equal(app.includes('data-screen="money"'), true)
    assert.equal(app.includes('data-screen="todos"'), true)
  })
})
