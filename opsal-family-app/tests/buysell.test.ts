import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { listingCopy } from '../shared/buysell.ts'
import { openDatabase } from '../backend/src/db.ts'
import { createFind, createListing, createSearch, handleBuySell, readBuySell, saleApprovalReady, submitListing } from '../backend/src/buysell.ts'
import { decideDispatch, getDispatch } from '../backend/src/hub.ts'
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

describe('buy and sell', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-buysell-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds an active search, found items, and a sale listing waiting on price and pickup approval', async () => {
    const state = await readBuySell(db)
    const bikeSearch = state.searches.find((search) => search.title === 'Kids bike')
    assert.equal(bikeSearch?.title, 'Kids bike')
    assert.ok(bikeSearch?.sources.includes('facebook'))
    assert.ok(state.finds.some((find) => find.kind === 'used'))
    assert.ok(state.finds.some((find) => find.kind === 'deal'))
    const stool = state.listings.find((listing) => listing.title === 'Wooden step stool')
    assert.equal(stool?.status, 'awaiting_approval')
    assert.ok(state.pendingApprovals.some((item) => item.kind === 'sale' && item.pickupLocation === 'Front porch pickup'))
    assert.match(listingCopy({ title: 'Stool', description: 'Nice', salePriceUsd: 18, pickupLocation: 'Front porch pickup' }), /Pickup: Front porch pickup/)
    const bike = state.finds.find((find) => find.title.includes('bike') && find.kind === 'used')
    assert.ok((bike?.scamRiskScore ?? 0) > 0)
    assert.equal(bike?.kidGear, true)
    assert.equal(bike?.recallStatus, 'check')
    assert.ok(bike?.fairPriceLowUsd != null && bike.fairPriceHighUsd != null)
    assert.equal(bike?.exactAddress, null)
    assert.equal(bikeSearch?.priceDropTargetUsd, 70)
    assert.ok((state.radar ?? []).some((item) => item.category === 'bike' && item.season === 'spring'))
    assert.ok((state.radar ?? []).some((item) => item.category === 'fitness' && item.season === 'january'))
    assert.ok(stool?.platforms.includes('facebook'))
  })

  it('refuses to post a listing until Bruce or Summer approve an edited price and pickup location', async () => {
    const actor = { kind: 'person' as const, personId: 'bruce' as const }
    const listing = await createListing(db, actor, {
      title: 'Rain boots',
      description: 'Kids rain boots',
      salePriceUsd: 12,
      pickupLocation: 'Side gate',
    })
    assert.equal('error' in listing, false)
    if ('error' in listing) return
    const submitted = await submitListing(db, actor, listing.id)
    assert.equal('error' in submitted, false)
    if ('error' in submitted) return
    assert.ok(submitted.dispatchId)
    assert.equal(saleApprovalReady({}, { salePriceUsd: 12 }), null)
    await db.run('UPDATE bot_dispatches SET prepared_result = ? WHERE id = ?', [JSON.stringify({ draftTitle: 'Rain boots', salePriceUsd: 12 }), submitted.dispatchId])
    await assert.rejects(() => decideDispatch(db, submitted.dispatchId!, 'summer', 'approve', { decidedVia: 'web' }), /price_pickup_required/)
    await db.run(
      'UPDATE bot_dispatches SET prepared_result = ? WHERE id = ?',
      [JSON.stringify({ draftTitle: 'Rain boots', salePriceUsd: 12, pickupLocation: 'Side gate', requiresPricePickup: true }), submitted.dispatchId],
    )
    const approved = await decideDispatch(db, submitted.dispatchId!, 'summer', 'approve', {
      decidedVia: 'web',
      chosenOption: { salePriceUsd: 15, pickupLocation: 'Front porch pickup' },
    })
    assert.equal(approved?.status, 'completed')
    const posted = (await readBuySell(db)).listings.find((item) => item.id === listing.id)
    assert.equal(posted?.status, 'posted')
    assert.equal(posted?.salePriceUsd, 15)
    assert.equal(posted?.pickupLocation, 'Front porch pickup')
  })

  it('lets MarkBot create a search and report a find, and refuses unsigned reads', async () => {
    const denied = response()
    await handleBuySell(request('GET', '/api/buysell', ''), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)

    const cred = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['mark'])
    assert.ok(cred?.secret)
    const raw = JSON.stringify({ title: 'Kids scooter', budgetUsd: 40, sources: ['craigslist', 'facebook'] })
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signed = response()
    await handleBuySell(
      request('POST', '/api/buysell/searches', raw, {
        'x-opsal-bot-id': 'mark',
        'x-opsal-timestamp': timestamp,
        'x-opsal-signature': hmacHex(cred.secret, `${timestamp}.${raw}`),
        'x-opsal-idempotency-key': 'mark-search-1',
      }),
      signed as unknown as ServerResponse,
      db,
    )
    assert.equal(signed.statusCode, 201)
    const search = await createSearch(db, { kind: 'bot', botId: 'chief-bot' }, { title: 'Wagon', budgetUsd: 50 })
    assert.equal('error' in search, false)
    const find = await createFind(db, { kind: 'bot', botId: 'mark' }, {
      title: 'Used wagon',
      priceUsd: 35,
      source: 'craigslist',
      kind: 'used',
      scamRiskScore: 22,
      recallStatus: 'check',
      fairPriceLowUsd: 25,
      fairPriceHighUsd: 45,
      maxOfferUsd: 38,
    })
    assert.equal('error' in find, false)
    if (!('error' in find)) {
      assert.equal(find.scamRiskScore, 22)
      assert.equal(find.maxOfferUsd, 38)
    }
    const radar = (await readBuySell(db)).radar.find((item) => item.category === 'stroller')
    assert.ok(radar)
    const listed = await (await import('../backend/src/buysell.ts')).listRadarItem(db, { kind: 'person', personId: 'summer' }, radar!.id)
    assert.equal('error' in listed, false)
    if (!('error' in listed)) {
      assert.equal(listed.status, 'awaiting_approval')
      assert.ok(listed.platforms.includes('offerup'))
    }
    const shareDenied = response()
    const credMark = cred
    const shareRaw = '{}'
    const shareTime = String(Math.floor(Date.now() / 1000))
    await handleBuySell(
      request('POST', `/api/buysell/finds/${'error' in find ? 'missing' : find.id}/share-address`, shareRaw, {
        'x-opsal-bot-id': 'mark',
        'x-opsal-timestamp': shareTime,
        'x-opsal-signature': hmacHex(credMark.secret, `${shareTime}.${shareRaw}`),
        'x-opsal-idempotency-key': 'mark-share-1',
      }),
      shareDenied as unknown as ServerResponse,
      db,
    )
    assert.equal(shareDenied.statusCode, 403)
    const pending = await db.query("SELECT id FROM bot_dispatches WHERE status = 'awaiting_approval' AND target_bot = 'mark'")
    assert.ok(pending.length >= 1)
    const dispatch = await getDispatch(db, String(pending[0].id))
    assert.equal(dispatch?.status, 'awaiting_approval')
  })
})
