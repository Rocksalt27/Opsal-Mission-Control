import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { googleCalendarDayUrl, googleCalendarWeekUrl, rangeDates } from '../shared/family-calendar.ts'
import { openDatabase } from '../backend/src/db.ts'
import { handleFamilyCalendar, readFamilyCalendar, syncCalendarEvents, syncCalendarShifts } from '../backend/src/family-calendar.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import { hmacHex, todayInPt } from '../backend/src/util.ts'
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

describe('family calendar', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-calendar-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('builds today, tomorrow, and week timelines from meals, maintenance, healthcare, trips, and shift badges', async () => {
    const today = todayInPt()
    assert.deepEqual(rangeDates(today, 'today'), [today])
    assert.equal(rangeDates(today, 'week').length, 7)
    assert.match(googleCalendarDayUrl('2026-12-22'), /calendar\/r\/day\/2026\/12\/22/)
    assert.match(googleCalendarWeekUrl('2026-12-22'), /calendar\/r\/week\/2026\/12\/22/)
    const week = await readFamilyCalendar(db, 'week')
    assert.equal(week.range, 'week')
    assert.ok(week.items.some((item) => item.category === 'meal'))
    assert.ok(week.items.some((item) => item.category === 'shift'))
    assert.ok(week.items.some((item) => item.category === 'maintenance'))
    assert.ok(week.items.some((item) => item.category === 'healthcare'))
    assert.ok(week.items.some((item) => item.category === 'trip'))
    assert.ok(week.items.some((item) => item.category === 'todo'))
    assert.equal(week.dates.length, 7)
    assert.match(week.googleUrl, /calendar\.google\.com\/calendar\/r\/week\//)
    const horizon = await readFamilyCalendar(db, 'horizon')
    assert.equal(horizon.dates[0] > today, true)
    assert.equal(horizon.dates.includes(today), false)
    assert.equal(week.items.some((item) => item.title === 'Debit Day · Bruce off' || item.category === 'calendar'), true)
  })

  it('lets Chief Bot sync Google events and Bruce shift blocks', async () => {
    const today = todayInPt()
    await syncCalendarEvents(db, { kind: 'bot', botId: 'chief-bot' }, {
      replace: true,
      events: [{ id: 'gcal-1', title: 'Family calendar hold', startDate: today, startTime: '18:00', endTime: '19:00' }],
    })
    await syncCalendarShifts(db, { kind: 'bot', botId: 'summer-boss-bot' }, {
      replace: true,
      shifts: [{ id: 'shift-1', date: today, label: 'Bruce 24-hour shift', startTime: '07:00', endTime: '07:00' }],
    })
    const state = await readFamilyCalendar(db, 'today')
    assert.equal(state.syncLabel, null)
    assert.ok(state.items.some((item) => item.category === 'calendar' && item.title === 'Family calendar hold'))
    assert.ok(state.items.some((item) => item.category === 'shift' && item.title === 'Bruce 24-hour shift'))
  })

  it('refuses unsigned calendar reads', async () => {
    const denied = response()
    await handleFamilyCalendar(request('GET', '/api/calendar?range=today', ''), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)

    const cred = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['chief-bot'])
    assert.ok(cred?.secret)
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signed = response()
    await handleFamilyCalendar(
      request('GET', '/api/calendar?range=tomorrow', '', {
        'x-opsal-bot-id': 'chief-bot',
        'x-opsal-timestamp': timestamp,
        'x-opsal-signature': hmacHex(cred.secret, `${timestamp}.`),
        'x-opsal-idempotency-key': 'calendar-bot-1',
      }),
      signed as unknown as ServerResponse,
      db,
    )
    assert.equal(signed.statusCode, 200)
  })
})
