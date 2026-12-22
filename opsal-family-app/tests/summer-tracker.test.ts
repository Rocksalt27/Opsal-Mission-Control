import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { openDatabase } from '../backend/src/db.ts'
import { readBuySell } from '../backend/src/buysell.ts'
import { readHealthcare } from '../backend/src/healthcare.ts'
import { readStudio } from '../backend/src/homeschool.ts'
import { readTodosMaintenance } from '../backend/src/maintenance.ts'
import { ensureSummerTracker } from '../backend/src/summer-tracker.ts'
import { readTrips } from '../backend/src/trips.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import type { Db } from '../backend/src/db.ts'

describe('summer todo tracker seed', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-summer-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds open tracker items onto the family to-do list with owners, due dates, and module tags', async () => {
    const state = await readTodosMaintenance(db)
    const peloton = state.todos.find((todo) => todo.id === 'st-peloton')
    const fossil = state.todos.find((todo) => todo.id === 'st-fossil')
    const insurance = state.todos.find((todo) => todo.id === 'st-insurance')
    assert.equal(peloton?.ownerId, 'shared')
    assert.equal(peloton?.dueDate, '2026-12-21')
    assert.equal(peloton?.timeframe, 'today')
    assert.equal(peloton?.module, 'buysell')
    assert.equal(fossil?.module, 'homeschool')
    assert.equal(insurance?.module, 'healthcare')
    assert.ok(state.todos.filter((todo) => todo.id.startsWith('st-')).length >= 40)
  })

  it('disseminates linked items into buy/sell, trips, homeschool, healthcare, and maintenance without duplicating the seed', async () => {
    const buysell = await readBuySell(db)
    assert.ok(buysell.listings.some((listing) => listing.title === 'Peloton' && listing.salePriceUsd === 275))
    assert.ok(buysell.listings.some((listing) => listing.title.includes('Thule') && listing.salePriceUsd === 200))
    assert.ok(buysell.searches.some((search) => search.title.includes('Sienna')))
    const trips = await readTrips(db)
    assert.ok(trips.booked.some((trip) => trip.id === 'st-trip-timberline' && trip.startDate === '2027-01-24'))
    const studio = await readStudio(db)
    assert.ok(studio.topics.some((topic) => topic.title.includes('Fossil math test')))
    assert.ok(studio.sheets.some((sheet) => sheet.kidId === 'son' && sheet.checklist.some((task) => task.label.includes('Fossil math test'))))
    const health = await readHealthcare(db)
    assert.ok(health.visits.some((visit) => visit.id === 'st-health-insurance'))
    const maintenance = await readTodosMaintenance(db)
    assert.ok(maintenance.maintenance.some((item) => item.id === 'st-maint-toyota'))
    await ensureSummerTracker(db)
    const again = await readTodosMaintenance(db)
    assert.equal(again.todos.filter((todo) => todo.id === 'st-peloton').length, 1)
  })
})
