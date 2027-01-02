import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { openDatabase } from '../backend/src/db.ts'
import { DECEMBER_2026_SNAPSHOT, handleFinance, parseFinanceSnapshot, readFinance } from '../backend/src/finance.ts'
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

function request(method: string, raw: string, headers: Record<string, string> = {}) {
  const stream = Readable.from(raw ? [Buffer.from(raw)] : []) as unknown as IncomingMessage
  stream.method = method
  stream.url = '/api/finance'
  stream.headers = headers
  return stream
}

describe('finance snapshot', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-finance-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds the January 2027 Monarch snapshot', async () => {
    const snapshot = await readFinance(db)
    assert.equal(snapshot.month, '2027-01')
    assert.equal(snapshot.groups[0]?.actual, 0)
    assert.equal(snapshot.groups[0]?.plan, 6743)
    assert.equal(snapshot.groups[0]?.remaining, 6743)
    assert.equal(snapshot.groups[1]?.actual, 80.81)
    assert.equal(snapshot.groups[1]?.remaining, 2129.19)
    assert.equal(snapshot.creditCard.balance, 3136.97)
    assert.equal(snapshot.accounts?.find((account) => account.id === 'checking')?.balance, 8665.31)
    assert.equal(snapshot.accounts?.find((account) => account.id === 'savings')?.balance, 2105)
    assert.equal(snapshot.creditCard.mask, '2713')
    assert.equal(snapshot.groups[1]?.categories.find((row) => row.name === 'Shopping')?.actual, 80.81)
  })

  it('refuses an unsigned read and lets Ramit Bot replace the snapshot', async () => {
    const denied = response()
    await handleFinance(request('GET', ''), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)

    const cred = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['ramit-bot'])
    assert.ok(cred?.secret)
    const next = structuredClone(DECEMBER_2026_SNAPSHOT)
    next.groups[1].actual = 500
    const raw = JSON.stringify(next)
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signed = response()
    await handleFinance(
      request('POST', raw, {
        'x-opsal-bot-id': 'ramit-bot',
        'x-opsal-timestamp': timestamp,
        'x-opsal-signature': hmacHex(cred.secret, `${timestamp}.${raw}`),
        'x-opsal-idempotency-key': 'finance-test-1',
      }),
      signed as unknown as ServerResponse,
      db,
    )
    assert.equal(signed.statusCode, 200)
    assert.equal((await readFinance(db)).groups[1]?.actual, 500)

    const markRaw = JSON.stringify(DECEMBER_2026_SNAPSHOT)
    const markTime = String(Math.floor(Date.now() / 1000))
    const mark = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['mark'])
    assert.ok(mark?.secret)
    const rejected = response()
    await handleFinance(
      request('POST', markRaw, {
        'x-opsal-bot-id': 'mark',
        'x-opsal-timestamp': markTime,
        'x-opsal-signature': hmacHex(mark.secret, `${markTime}.${markRaw}`),
        'x-opsal-idempotency-key': 'finance-test-2',
      }),
      rejected as unknown as ServerResponse,
      db,
    )
    assert.equal(rejected.statusCode, 403)
    assert.equal(parseFinanceSnapshot({ month: 'nope' }), null)
  })
})
