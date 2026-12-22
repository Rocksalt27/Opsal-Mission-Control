import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { addDays, nextDueDate, shouldSurfaceMaintenance } from '../shared/maintenance.ts'
import { openDatabase } from '../backend/src/db.ts'
import { completeMaintenance, createTodo, handleTodosMaintenance, readTodosMaintenance, snoozeTodo } from '../backend/src/maintenance.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import { hmacHex, todayInPt } from '../backend/src/util.ts'
import type { Db } from '../backend/src/db.ts'

function response() {
  return {
    statusCode: 200,
    headersSent: false,
    body: '',
    headers: {} as Record<string, string>,
    setHeader(name: string, value: string) {
      this.headers[name] = value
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

describe('family todos and maintenance', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-maint-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds starter templates and surfaces due maintenance on the family to-do list', async () => {
    const state = await readTodosMaintenance(db)
    assert.ok(state.templates.length >= 8)
    assert.ok(state.templates.every((item) => item.template && item.notes.includes('Starter template')))
    assert.ok(state.maintenance.some((item) => item.task === 'HVAC filter change'))
    assert.ok(state.todos.some((todo) => todo.maintenanceBadge && todo.title.includes('HVAC filter change')))
    assert.equal(
      shouldSurfaceMaintenance({
        status: 'active',
        nextDueDate: addDays(todayInPt(), 3),
        leadWindowDays: 7,
        snoozedUntil: null,
        today: todayInPt(),
      }),
      true,
    )
    assert.equal(nextDueDate('2026-12-01', 30, '2026-12-22'), '2026-12-31')
  })

  it('sorts family todos, snoozes them, and reschedules maintenance after completion', async () => {
    await createTodo(db, { kind: 'person', personId: 'summer' }, { title: 'High priority call', ownerId: 'summer', priority: 'high', dueDate: '2026-12-23' })
    await createTodo(db, { kind: 'person', personId: 'bruce' }, { title: 'Shared low chore', ownerId: 'shared', priority: 'low', dueDate: '2026-12-30' })
    const before = await readTodosMaintenance(db)
    const open = before.todos.filter((todo) => todo.status !== 'done')
    assert.equal(open[0]?.priority, 'high')
    const snoozed = await snoozeTodo(db, { kind: 'person', personId: 'bruce' }, open[0].id)
    assert.equal('error' in snoozed, false)
    const afterSnooze = await readTodosMaintenance(db)
    const snoozedTodo = afterSnooze.todos.find((todo) => todo.id === open[0].id)
    assert.ok(snoozedTodo?.snoozedUntil)

    const hvac = before.maintenance.find((item) => item.task === 'HVAC filter change')
    assert.ok(hvac)
    const completed = await completeMaintenance(db, { kind: 'person', personId: 'bruce' }, hvac.id)
    assert.equal('error' in completed, false)
    if ('error' in completed) return
    assert.equal(completed.lastCompletedDate, todayInPt())
    assert.equal(completed.nextDueDate, addDays(todayInPt(), hvac.intervalDays))
    const after = await readTodosMaintenance(db)
    assert.ok(after.history.some((row) => row.maintenanceId === hvac.id))
    assert.equal(after.todos.some((todo) => todo.maintenanceId === hvac.id && todo.status !== 'done'), false)
  })

  it('exports an ics feed and lets Chief Bot add a todo', async () => {
    const denied = response()
    await handleTodosMaintenance(request('GET', '/api/todos', ''), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)

    const cred = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['chief-bot'])
    assert.ok(cred?.secret)
    const raw = JSON.stringify({ title: 'Chief Bot reminder', ownerId: 'bruce', priority: 'normal' })
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signed = response()
    await handleTodosMaintenance(
      request('POST', '/api/todos', raw, {
        'x-opsal-bot-id': 'chief-bot',
        'x-opsal-timestamp': timestamp,
        'x-opsal-signature': hmacHex(cred.secret, `${timestamp}.${raw}`),
        'x-opsal-idempotency-key': 'todo-bot-1',
      }),
      signed as unknown as ServerResponse,
      db,
    )
    assert.equal(signed.statusCode, 201)

    const icsRes = response()
    await handleTodosMaintenance(
      request('GET', '/api/maintenance/calendar.ics', '', {
        'x-opsal-bot-id': 'chief-bot',
        'x-opsal-timestamp': timestamp,
        'x-opsal-signature': hmacHex(cred.secret, `${timestamp}.`),
        'x-opsal-idempotency-key': 'todo-bot-ics',
      }),
      icsRes as unknown as ServerResponse,
      db,
    )
    assert.equal(icsRes.statusCode, 200)
    assert.match(icsRes.body, /BEGIN:VCALENDAR/)
    assert.match(icsRes.body, /HVAC filter change|Washer tub clean/)
  })
})
