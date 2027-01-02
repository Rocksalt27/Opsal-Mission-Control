import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { EXAMPLE_FREEDOM_SNAPSHOT, freedomPicture } from '../shared/freedom.ts'
import { openDatabase } from '../backend/src/db.ts'
import { handleFreedom, readFreedom, saveFreedom } from '../backend/src/freedom.ts'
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

describe('freedom tile', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-freedom-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds example numbers, FI status, yearly surplus, and the Ramit sync label', async () => {
    const state = await readFreedom(db)
    const expected = freedomPicture(EXAMPLE_FREEDOM_SNAPSHOT)
    assert.equal(state.source, 'example')
    assert.equal(state.exampleLabel, 'Example / Awaiting Ramit Bot Sync')
    assert.equal(state.freedomCapitalUsd, 1_500_000)
    assert.equal(state.coastFiHit, true)
    assert.equal(state.fullFiHit, false)
    assert.equal(state.aheadOfYearlyTarget, true)
    assert.equal(state.surplusUsd, 100_000)
    assert.equal(state.drawdownAvailableUsd, 100_000)
    assert.equal(state.retirementAge, 53)
    assert.equal(state.spouseAlreadyRetired, true)
    assert.equal(state.tenYearProgress, expected.tenYearProgress)
  })

  it('lets Summer edit targets and keeps the example label until Ramit syncs', async () => {
    const saved = await saveFreedom(db, { kind: 'person', personId: 'summer' }, { yearlyTargetUsd: 1_600_000 })
    assert.equal(saved.source, 'example')
    assert.equal(saved.exampleLabel, 'Example / Awaiting Ramit Bot Sync')
    assert.equal(saved.aheadOfYearlyTarget, false)
    assert.equal(saved.surplusUsd, 0)
  })

  it('lets Ramit Bot sync live numbers and refuses unsigned reads', async () => {
    const denied = response()
    await handleFreedom(request('GET', '/api/freedom', ''), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)

    const cred = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['ramit-bot'])
    assert.ok(cred?.secret)
    const raw = JSON.stringify({
      investmentsAndAssetsUsd: 1_100_000,
      pensionCapitalEquivalentUsd: 550_000,
      yearlyTargetUsd: 1_450_000,
      asOf: '2026-12-22',
    })
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signed = response()
    await handleFreedom(
      request('PUT', '/api/retirement', raw, {
        'x-opsal-bot-id': 'ramit-bot',
        'x-opsal-timestamp': timestamp,
        'x-opsal-signature': hmacHex(cred.secret, `${timestamp}.${raw}`),
        'x-opsal-idempotency-key': 'freedom-ramit-1',
      }),
      signed as unknown as ServerResponse,
      db,
    )
    assert.equal(signed.statusCode, 200)
    const live = JSON.parse(signed.body) as { source: string; exampleLabel: string | null; freedomCapitalUsd: number; surplusUsd: number }
    assert.equal(live.source, 'ramit_sync')
    assert.equal(live.exampleLabel, null)
    assert.equal(live.freedomCapitalUsd, 1_650_000)
    assert.equal(live.surplusUsd, 200_000)
  })
})
