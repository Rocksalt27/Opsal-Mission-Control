import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { GROCERY_STORES } from '../shared/grocery-stores.ts'
import { openDatabase } from '../backend/src/db.ts'
import {
  addGroceryItem,
  clearCheckedGroceries,
  handleGroceries,
  readGroceryList,
  setStoreFulfillment,
  updateGroceryItem,
} from '../backend/src/groceries.ts'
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

describe('grocery list', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-grocery-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds 10 store tags with delivery defaults for Fred Meyer and Azure Foods', async () => {
    const list = await readGroceryList(db)
    assert.equal(list.stores.length, 10)
    assert.deepEqual(
      list.stores.map((store) => store.name),
      GROCERY_STORES.map((store) => store.name),
    )
    assert.equal(list.stores.find((store) => store.id === 'fred-meyer')?.fulfillment, 'delivery')
    assert.equal(list.stores.find((store) => store.id === 'azure-foods')?.fulfillment, 'delivery')
    assert.equal(list.stores.find((store) => store.id === 'costco')?.fulfillment, 'pickup')
    assert.equal(list.stores.find((store) => store.id === 'parsons-farm')?.badge, 'farm stand near Reed College')
  })

  it('adds, retags, checks, and clears grocery items grouped by store', async () => {
    const actor = { kind: 'person' as const, personId: 'summer' as const }
    const milk = await addGroceryItem(db, actor, { name: 'Milk', quantity: '2 gal', storeId: 'costco' })
    const kale = await addGroceryItem(db, actor, { name: 'Kale', store: 'Grocery Outlet' })
    assert.equal('error' in milk, false)
    assert.equal('error' in kale, false)
    if ('error' in milk || 'error' in kale) return
    const moved = await updateGroceryItem(db, actor, milk.id, { storeId: 'fred-meyer' })
    assert.equal('error' in moved, false)
    if ('error' in moved) return
    assert.equal(moved.storeId, 'fred-meyer')
    await updateGroceryItem(db, actor, kale.id, { checked: true })
    const grouped = await readGroceryList(db)
    assert.equal(grouped.groups.find((group) => group.id === 'fred-meyer')?.items[0]?.name, 'Milk')
    assert.equal(grouped.checkedCount, 1)
    const flipped = await setStoreFulfillment(db, actor, 'costco', 'delivery')
    assert.equal('error' in flipped, false)
    if ('error' in flipped) return
    assert.equal(flipped.fulfillment, 'delivery')
    const cleared = await clearCheckedGroceries(db, actor)
    assert.equal(cleared.cleared, 1)
    assert.equal((await readGroceryList(db)).items.some((item) => item.name === 'Kale'), false)
  })

  it('lets Boss Bot add an item and refuses an unsigned write', async () => {
    const denied = response()
    await handleGroceries(request('GET', '/api/groceries', ''), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)

    const cred = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['summer-boss-bot'])
    assert.ok(cred?.secret)
    const raw = JSON.stringify({ name: 'Sausage', storeId: 'ottos', note: 'for Sunday' })
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signed = response()
    await handleGroceries(
      request('POST', '/api/groceries/items', raw, {
        'x-opsal-bot-id': 'summer-boss-bot',
        'x-opsal-timestamp': timestamp,
        'x-opsal-signature': hmacHex(cred.secret, `${timestamp}.${raw}`),
        'x-opsal-idempotency-key': 'grocery-bot-1',
      }),
      signed as unknown as ServerResponse,
      db,
    )
    assert.equal(signed.statusCode, 201)
    const list = await readGroceryList(db)
    assert.equal(list.groups.find((group) => group.id === 'ottos')?.items[0]?.name, 'Sausage')

    const mark = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['mark'])
    assert.ok(mark?.secret)
    const markRaw = JSON.stringify({ name: 'Nope', storeId: 'costco' })
    const markTime = String(Math.floor(Date.now() / 1000))
    const rejected = response()
    await handleGroceries(
      request('POST', '/api/groceries/items', markRaw, {
        'x-opsal-bot-id': 'mark',
        'x-opsal-timestamp': markTime,
        'x-opsal-signature': hmacHex(mark.secret, `${markTime}.${markRaw}`),
        'x-opsal-idempotency-key': 'grocery-bot-2',
      }),
      rejected as unknown as ServerResponse,
      db,
    )
    assert.equal(rejected.statusCode, 403)
  })
})
