import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { careStatus } from '../shared/healthcare.ts'
import { openDatabase } from '../backend/src/db.ts'
import { handleHealthcare, logVisit, patchProfile, readHealthcare } from '../backend/src/healthcare.ts'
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

describe('family healthcare hub', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-health-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds six profiles, preventative visits, custom vaccine plans, and insurance templates', async () => {
    const state = await readHealthcare(db)
    assert.equal(state.profiles.length, 6)
    assert.equal(state.profiles.filter((profile) => profile.role === 'child').length, 4)
    assert.ok(state.profiles.every((profile) => profile.template))
    assert.ok(state.visits.length >= 6)
    assert.ok(state.visits.some((visit) => visit.status === 'overdue' || visit.status === 'due_soon' || visit.status === 'up_to_date'))
    assert.equal(state.vaccines.length, 4)
    assert.ok(state.insurance.length >= 6)
    assert.equal(state.templateLabel, 'Template / Awaiting records')
    assert.equal(careStatus('2026-12-01', '2026-12-22'), 'overdue')
    assert.equal(careStatus('2026-12-30', '2026-12-22'), 'due_soon')
    assert.equal(careStatus('2027-06-01', '2026-12-22'), 'up_to_date')
  })

  it('lets Summer rename the oldest child and log a visit', async () => {
    const renamed = await patchProfile(db, { kind: 'person', personId: 'summer' }, 'son', { displayName: 'Son', template: false })
    assert.equal('error' in renamed, false)
    const visit = (await readHealthcare(db)).visits[0]
    const logged = await logVisit(db, { kind: 'person', personId: 'bruce' }, visit.id, { lastVisit: todayInPt() })
    assert.equal('error' in logged, false)
    if ('error' in logged) return
    assert.equal(logged.lastVisit, todayInPt())
    assert.equal(logged.template, false)
  })

  it('lets Boss Bot read healthcare records and refuses unsigned reads', async () => {
    const denied = response()
    await handleHealthcare(request('GET', '/api/healthcare', ''), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)

    const cred = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['summer-boss-bot'])
    assert.ok(cred?.secret)
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signed = response()
    await handleHealthcare(
      request('GET', '/api/healthcare', '', {
        'x-opsal-bot-id': 'summer-boss-bot',
        'x-opsal-timestamp': timestamp,
        'x-opsal-signature': hmacHex(cred.secret, `${timestamp}.`),
        'x-opsal-idempotency-key': 'health-bot-1',
      }),
      signed as unknown as ServerResponse,
      db,
    )
    assert.equal(signed.statusCode, 200)
    const body = JSON.parse(signed.body) as { profiles: unknown[]; driveFolderLabel: string }
    assert.equal(body.profiles.length, 6)
    assert.match(body.driveFolderLabel, /Family Healthcare/)
  })
})
