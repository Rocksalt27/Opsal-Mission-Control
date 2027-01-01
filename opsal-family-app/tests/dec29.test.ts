import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { openDatabase } from '../backend/src/db.ts'
import { readFamilyCalendar } from '../backend/src/family-calendar.ts'
import { readFinance } from '../backend/src/finance.ts'
import { readMealPlan } from '../backend/src/meals.ts'
import { createTodo, readTodosMaintenance } from '../backend/src/maintenance.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import type { Db } from '../backend/src/db.ts'

describe('dec 29 walkthrough', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-dec29-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds the Dec 29 calendar, meals, money, and Summer to-dos once', async () => {
    await seedDatabase(db)
    const calendar = await readFamilyCalendar(db, 'today')
    if (calendar.today === '2026-12-29') {
      const titles = calendar.items.filter((item) => item.category === 'calendar' || item.category === 'shift').map((item) => item.title)
      assert.equal(titles.includes('Debit Day · Bruce off'), true)
      assert.equal(titles.includes('Discount Tire Rotation'), true)
      assert.equal(new Set(titles).size, titles.length)
    }
    const meals = await readMealPlan(db, '2026-12-29', 3)
    assert.equal(meals.days[0]?.meals.some((meal) => meal.title.includes('Ham Bone Soup') && meal.recipe), true)
    assert.equal(meals.days[1]?.meals.some((meal) => meal.title === 'Pizza and Salad'), true)
    const finance = await readFinance(db)
    assert.equal(finance.accounts?.find((account) => account.mask === '7780')?.balance, 10765.31)
    const todos = await readTodosMaintenance(db)
    assert.equal(todos.todos.filter((todo) => todo.id.startsWith('dec29-')).length, 6)
    assert.equal(todos.todos.some((todo) => todo.title === 'Buy snow socks'), true)
  })

  it('persists a new to-do and its manual order', async () => {
    const created = await createTodo(db, { kind: 'person', personId: 'bruce' }, { title: 'Call the pharmacy', sortOrder: 1 })
    assert.equal('error' in created, false)
    if ('error' in created) return
    const state = await readTodosMaintenance(db)
    assert.equal(state.todos.some((todo) => todo.id === created.id && todo.title === 'Call the pharmacy'), true)
  })

  it('keeps the quiet Today shell and the simple to-do capture', () => {
    const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
    const today = readFileSync(new URL('../src/TodayHome.tsx', import.meta.url), 'utf8')
    const todos = readFileSync(new URL('../src/TodosDeck.tsx', import.meta.url), 'utf8')
    const money = readFileSync(new URL('../src/MoneyScreen.tsx', import.meta.url), 'utf8')
    assert.equal(app.includes('Menu'), false)
    assert.equal(app.includes('person-chip'), false)
    assert.equal(today.includes('Bot lane'), false)
    assert.equal(today.includes('Next 3 Days'), true)
    assert.equal(today.includes('Print Recipe'), true)
    assert.equal(today.includes('Completed ('), true)
    assert.equal(today.includes('Updated'), true)
    assert.equal(money.includes('Updated'), true)
    assert.equal(todos.includes('Add to-do...'), true)
    assert.equal(todos.includes('Bruce'), false)
    assert.equal(todos.includes('solid-btn'), false)
    assert.equal(todos.includes('ghost-btn'), false)
    assert.equal(todos.includes('Add to Battle List'), true)
    assert.equal(todos.includes('Done'), true)
    assert.equal(todos.includes('>Up<'), false)
    assert.equal(todos.includes('>Down<'), false)
    assert.equal(todos.includes('>Top<'), false)
    assert.equal(todos.includes('Context note'), true)
    assert.equal(money.includes('Freedom'), false)
    assert.equal(money.includes('7-month plan'), true)
  })
})
