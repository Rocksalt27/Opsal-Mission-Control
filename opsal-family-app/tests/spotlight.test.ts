import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { urgencyForDate } from '../shared/spotlight.ts'
import { openDatabase } from '../backend/src/db.ts'
import { completeSpotlight, dismissSpotlight, handleSpotlight, readSpotlight } from '../backend/src/spotlight.ts'
import { seedDatabase } from '../backend/src/seed.ts'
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

describe('imminent spotlight', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-spotlight-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('aggregates overdue and due-soon items from todos, maintenance, approvals, healthcare, and trips', async () => {
    const state = await readSpotlight(db)
    assert.equal(urgencyForDate('2026-12-20', '2026-12-22'), 'overdue')
    assert.equal(urgencyForDate('2026-12-22', '2026-12-22'), 'today')
    assert.equal(urgencyForDate('2026-12-27', '2026-12-22'), 'soon')
    assert.equal(urgencyForDate('2027-01-20', '2026-12-22'), null)
    assert.ok(state.items.some((item) => item.sourceKind === 'todo'))
    assert.ok(state.items.some((item) => item.sourceKind === 'maintenance'))
    assert.ok(state.items.some((item) => item.sourceKind === 'buysell' && item.action === 'review'))
    assert.ok(state.items.some((item) => item.moduleId === 'healthcare'))
    assert.ok(state.items.some((item) => item.sourceKind === 'trip_suggestion' && item.action === 'review'))
    assert.equal(state.previewCount, 6)
    assert.ok(state.items.every((item) => item.urgency === 'overdue' || item.urgency === 'today' || item.urgency === 'soon'))
  })

  it('completes a to-do and dismisses another spotlight item', async () => {
    const before = await readSpotlight(db)
    const todo = before.items.find((item) => item.sourceKind === 'todo')
    assert.ok(todo)
    const afterDone = await completeSpotlight(db, { kind: 'person', personId: 'summer' }, todo.id)
    assert.equal('error' in afterDone, false)
    if ('error' in afterDone) return
    assert.equal(afterDone.items.some((item) => item.id === todo.id), false)
    const remaining = afterDone.items[0]
    assert.ok(remaining)
    const afterDismiss = await dismissSpotlight(db, { kind: 'person', personId: 'bruce' }, remaining.id)
    assert.equal(afterDismiss.items.some((item) => item.id === remaining.id), false)
  })

  it('refuses unsigned spotlight reads', async () => {
    const denied = response()
    await handleSpotlight(request('GET', '/api/spotlight', ''), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)
  })
})
