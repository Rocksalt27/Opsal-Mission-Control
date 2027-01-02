import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { budgetMath } from '../shared/trips.ts'
import { openDatabase } from '../backend/src/db.ts'
import { bookSuggestion, createSuggestion, handleTrips, readTrips, saveAmbitions } from '../backend/src/trips.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import { hmacHex } from '../backend/src/util.ts'
import type { Db } from '../backend/src/db.ts'

function response() {
  return {
    statusCode: 200,
    headersSent: false,
    body: '',
    setHeader() {
      return undefined
    },
    end(chunk?: string) {
      this.body = chunk ?? ''
      this.headersSent = true
    },
  }
}

function request(method: string, url: string, raw: string, headers: Record<string, string> = {}) {
  const stream = Readable.from(raw ? [Buffer.from(raw)] : []) as unknown as IncomingMessage
  stream.method = method
  stream.url = url
  stream.headers = headers
  return stream
}

describe('trips and experiences', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-trips-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds a 6-month horizon, yearly ambitions, and finance-linked travel budget math', async () => {
    const state = await readTrips(db)
    assert.equal(state.timeline.length, 6)
    assert.equal(state.horizonStatus, 'booked')
    assert.ok(state.ambitions.length >= 3)
    assert.equal(state.budget.financeTravelPlanUsd, 720)
    assert.equal(state.budget.financeTravelRemainingUsd, 1440)
    assert.equal(state.budget.committedUsd, 90)
    assert.deepEqual(budgetMath({ annualBudgetUsd: 8640, committedUsd: 90, spentUsd: 0 }), {
      annualBudgetUsd: 8640,
      committedUsd: 90,
      spentUsd: 0,
      remainingUsd: 8550,
    })
    assert.equal(state.budget.remainingUsd, 8550)
    assert.ok(state.timeline.some((month) => month.openWindows.length > 0))
    assert.ok(state.suggestions.length >= 2)
  })

  it('books a suggestion, updates remaining budget, and queues calendar sync', async () => {
    const before = await readTrips(db)
    const suggestion = before.suggestions[0]
    assert.ok(suggestion)
    const booked = await bookSuggestion(db, { kind: 'person', personId: 'summer' }, suggestion.id)
    assert.equal('error' in booked, false)
    if ('error' in booked) return
    assert.equal(booked.status, 'booked')
    assert.equal(booked.calendarSyncStatus, 'queued_for_calendar')
    const after = await readTrips(db)
    assert.equal(after.budget.committedUsd, before.budget.committedUsd + suggestion.estimatedCostUsd)
    assert.equal(after.budget.remainingUsd, before.budget.remainingUsd - suggestion.estimatedCostUsd)
    assert.equal(after.suggestions.some((item) => item.id === suggestion.id), false)
    const events = await db.query("SELECT * FROM bus_events WHERE type = 'trip.booked'")
    assert.ok(events.length >= 1)
  })

  it('lets the trip planner bot push a suggestion and refuses unsigned reads', async () => {
    const denied = response()
    await handleTrips(request('GET', '/api/trips', ''), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)

    const cred = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['vacation-planner'])
    assert.ok(cred?.secret)
    const raw = JSON.stringify({
      title: 'Monday museum morning',
      estimatedCostUsd: 45,
      startDate: '2027-04-12',
      endDate: '2027-04-12',
      windowLabel: 'Open weekday morning',
      availability: 'open',
    })
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signed = response()
    await handleTrips(
      request('POST', '/api/trips/suggestions', raw, {
        'x-opsal-bot-id': 'vacation-planner',
        'x-opsal-timestamp': timestamp,
        'x-opsal-signature': hmacHex(cred.secret, `${timestamp}.${raw}`),
        'x-opsal-idempotency-key': 'trip-bot-1',
      }),
      signed as unknown as ServerResponse,
      db,
    )
    assert.equal(signed.statusCode, 201)
    const created = await createSuggestion(db, { kind: 'bot', botId: 'chief-bot' }, { title: 'Chief Bot picnic', startDate: '2027-05-02', estimatedCostUsd: 30 })
    assert.equal('error' in created, false)
    const saved = await saveAmbitions(db, { kind: 'person', personId: 'bruce' }, { annualBudgetUsd: 8000 })
    assert.equal(saved.budget.annualBudgetUsd, 8000)
  })
})
