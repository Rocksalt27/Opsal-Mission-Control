import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  isSearchSource,
  listingCopy,
  type FindKind,
  type FindStatus,
  type ListingStatus,
  type OutreachStatus,
  type SearchSource,
  type SearchStatus,
} from '../../shared/buysell.ts'
import { writeAudit, personActor } from './audit.ts'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { getDispatch } from './hub.ts'
import { actorLabel, authorizeModuleActor, parseJsonBody, readModuleBody, type ModuleActor } from './module-auth.ts'
import { nowIso, parseJson, uuid } from './util.ts'

export type BuySearch = {
  id: string
  title: string
  sources: SearchSource[]
  budgetUsd: number | null
  urgency: string
  timing: string
  outreachStatus: OutreachStatus
  outreachNotes: string
  status: SearchStatus
  createdAt: string
  updatedAt: string
}

export type BuyFind = {
  id: string
  searchId: string | null
  kind: FindKind
  title: string
  priceUsd: number | null
  condition: string
  url: string
  source: SearchSource
  outreachStatus: OutreachStatus
  outreachNotes: string
  status: FindStatus
  createdAt: string
  updatedAt: string
}

export type SaleListing = {
  id: string
  title: string
  description: string
  salePriceUsd: number
  pickupLocation: string
  status: ListingStatus
  dispatchId: string | null
  copyText: string
  createdAt: string
  updatedAt: string
}

export type BuySellState = {
  searches: BuySearch[]
  finds: BuyFind[]
  listings: SaleListing[]
  pendingApprovals: Array<{
    dispatchId: string
    kind: 'sale' | 'purchase'
    title: string
    salePriceUsd?: number
    pickupLocation?: string
    findId?: string
    listingId?: string
  }>
}

const BOT_WRITERS = new Set(['mark', 'chief-bot', 'summer-boss-bot'])

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function money(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return null
}

function sourcesFrom(value: unknown): SearchSource[] {
  const raw = Array.isArray(value) ? value.map(String) : typeof value === 'string' ? value.split(',') : []
  const sources = raw.map((item) => item.trim().toLowerCase()).filter(isSearchSource)
  return sources.length ? [...new Set(sources)] : ['facebook', 'craigslist']
}

function searchFromRow(row: Record<string, unknown>): BuySearch {
  return {
    id: String(row.id),
    title: String(row.title),
    sources: parseJson<SearchSource[]>(row.sources, ['facebook', 'craigslist']),
    budgetUsd: row.budget_usd == null ? null : Number(row.budget_usd),
    urgency: String(row.urgency ?? 'normal'),
    timing: String(row.timing ?? ''),
    outreachStatus: String(row.outreach_status ?? 'none') as OutreachStatus,
    outreachNotes: String(row.outreach_notes ?? ''),
    status: String(row.status) as SearchStatus,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function findFromRow(row: Record<string, unknown>): BuyFind {
  return {
    id: String(row.id),
    searchId: row.search_id == null ? null : String(row.search_id),
    kind: String(row.kind) as FindKind,
    title: String(row.title),
    priceUsd: row.price_usd == null ? null : Number(row.price_usd),
    condition: String(row.condition ?? ''),
    url: String(row.url ?? ''),
    source: String(row.source ?? 'facebook') as SearchSource,
    outreachStatus: String(row.outreach_status ?? 'none') as OutreachStatus,
    outreachNotes: String(row.outreach_notes ?? ''),
    status: String(row.status) as FindStatus,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function listingFromRow(row: Record<string, unknown>): SaleListing {
  const listing = {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ''),
    salePriceUsd: Number(row.sale_price_usd),
    pickupLocation: String(row.pickup_location ?? ''),
    status: String(row.status) as ListingStatus,
    dispatchId: row.dispatch_id == null ? null : String(row.dispatch_id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
  return { ...listing, copyText: listingCopy(listing) }
}

async function audit(db: Db, actor: ModuleActor, action: 'create' | 'update' | 'complete' | 'approve' | 'reject', entityType: string, entityId: string, summary: string, after?: unknown) {
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: 'purchases',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    after,
    summary,
  })
}

export async function ensureBuySell(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS buy_searches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      sources TEXT NOT NULL,
      budget_usd REAL,
      urgency TEXT NOT NULL,
      timing TEXT,
      outreach_status TEXT NOT NULL,
      outreach_notes TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS buy_finds (
      id TEXT PRIMARY KEY,
      search_id TEXT,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      price_usd REAL,
      condition TEXT,
      url TEXT,
      source TEXT NOT NULL,
      outreach_status TEXT NOT NULL,
      outreach_notes TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sale_listings (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      sale_price_usd REAL NOT NULL,
      pickup_location TEXT NOT NULL,
      status TEXT NOT NULL,
      dispatch_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `)
  const count = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM buy_searches')
  if (count && Number(count.n) > 0) return
  const at = nowIso()
  const searchId = uuid()
  await db.run(
    `INSERT INTO buy_searches (id, title, sources, budget_usd, urgency, timing, outreach_status, outreach_notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [searchId, 'Kids bike', jsonParam(db, ['facebook', 'craigslist', 'local']), 80, 'soon', 'Need before spring rides', 'called', 'Left a voicemail with a Marketplace seller.', 'hunting', at, at],
  )
  await db.run(
    `INSERT INTO buy_finds (id, search_id, kind, title, price_usd, condition, url, source, outreach_status, outreach_notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), searchId, 'used', 'Used 16-inch kids bike', 65, 'good', 'https://example.invalid/bike', 'facebook', 'called', 'Seller can meet this weekend.', 'new', at, at],
  )
  await db.run(
    `INSERT INTO buy_finds (id, search_id, kind, title, price_usd, condition, url, source, outreach_status, outreach_notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), searchId, 'deal', 'New bike local shop deal', 79, 'new', 'https://example.invalid/shop-bike', 'local', 'none', 'Best local fallback if used hunt misses.', 'new', at, at],
  )
  const listingId = uuid()
  await db.run(
    `INSERT INTO sale_listings (id, title, description, sale_price_usd, pickup_location, status, dispatch_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [listingId, 'Wooden step stool', 'Solid kids step stool, lightly used.', 18, 'Front porch pickup', 'drafted', null, at, at],
  )
  await submitListing(db, { kind: 'bot', botId: 'mark' }, listingId)
}

export async function listSearches(db: Db): Promise<BuySearch[]> {
  await ensureBuySell(db)
  return (await db.query('SELECT * FROM buy_searches ORDER BY updated_at DESC')).map(searchFromRow)
}

export async function listFinds(db: Db): Promise<BuyFind[]> {
  await ensureBuySell(db)
  return (await db.query('SELECT * FROM buy_finds ORDER BY updated_at DESC')).map(findFromRow)
}

export async function listListings(db: Db): Promise<SaleListing[]> {
  await ensureBuySell(db)
  return (await db.query('SELECT * FROM sale_listings ORDER BY updated_at DESC')).map(listingFromRow)
}

export async function readBuySell(db: Db): Promise<BuySellState> {
  await ensureBuySell(db)
  const listings = await listListings(db)
  const finds = await listFinds(db)
  const pendingRows = await db.query("SELECT * FROM bot_dispatches WHERE status = 'awaiting_approval' AND target_bot = 'mark'")
  const pendingApprovals: BuySellState['pendingApprovals'] = []
  for (const row of pendingRows) {
    const dispatch = await getDispatch(db, String(row.id))
    if (!dispatch) continue
    const kind = dispatch.instruction.kind === 'purchase' ? 'purchase' : dispatch.instruction.kind === 'sale_listing' ? 'sale' : null
    if (!kind) continue
    pendingApprovals.push({
      dispatchId: dispatch.id,
      kind,
      title: String(dispatch.preparedResult?.draftTitle ?? dispatch.instruction.title ?? 'MarkBot approval'),
      salePriceUsd: Number(dispatch.preparedResult?.salePriceUsd ?? dispatch.instruction.salePriceUsd ?? 0) || undefined,
      pickupLocation: String(dispatch.preparedResult?.pickupLocation ?? dispatch.instruction.pickupLocation ?? '') || undefined,
      findId: typeof dispatch.instruction.findId === 'string' ? dispatch.instruction.findId : undefined,
      listingId: typeof dispatch.instruction.listingId === 'string' ? dispatch.instruction.listingId : undefined,
    })
  }
  return { searches: await listSearches(db), finds, listings, pendingApprovals }
}

export async function createSearch(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<BuySearch | { error: string }> {
  await ensureBuySell(db)
  const title = cleanText(input.title, 80)
  if (!title) return { error: 'title_required' }
  const id = uuid()
  const at = nowIso()
  await db.run(
    `INSERT INTO buy_searches (id, title, sources, budget_usd, urgency, timing, outreach_status, outreach_notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      title,
      jsonParam(db, sourcesFrom(input.sources)),
      money(input.budgetUsd ?? input.budget),
      cleanText(input.urgency, 40) || 'normal',
      cleanText(input.timing, 80),
      cleanText(input.outreachStatus, 40) || 'none',
      cleanText(input.outreachNotes, 240),
      'hunting',
      at,
      at,
    ],
  )
  const search = searchFromRow((await db.queryOne('SELECT * FROM buy_searches WHERE id = ?', [id]))!)
  await audit(db, actor, 'create', 'buy_search', id, `${actorLabel(actor)} started a MarkBot search for ${title}`, search)
  return search
}

export async function updateSearch(db: Db, actor: ModuleActor, id: string, input: Record<string, unknown>): Promise<BuySearch | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM buy_searches WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const before = searchFromRow(current)
  await db.run(
    `UPDATE buy_searches SET title = ?, sources = ?, budget_usd = ?, urgency = ?, timing = ?, outreach_status = ?, outreach_notes = ?, status = ?, updated_at = ? WHERE id = ?`,
    [
      cleanText(input.title, 80) || before.title,
      jsonParam(db, input.sources ? sourcesFrom(input.sources) : before.sources),
      input.budgetUsd === undefined && input.budget === undefined ? before.budgetUsd : money(input.budgetUsd ?? input.budget),
      cleanText(input.urgency, 40) || before.urgency,
      input.timing === undefined ? before.timing : cleanText(input.timing, 80),
      cleanText(input.outreachStatus, 40) || before.outreachStatus,
      input.outreachNotes === undefined ? before.outreachNotes : cleanText(input.outreachNotes, 240),
      cleanText(input.status, 40) || before.status,
      nowIso(),
      id,
    ],
  )
  const search = searchFromRow((await db.queryOne('SELECT * FROM buy_searches WHERE id = ?', [id]))!)
  await audit(db, actor, 'update', 'buy_search', id, `${actorLabel(actor)} updated search ${search.title}`, search)
  return search
}

export async function createFind(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<BuyFind | { error: string }> {
  await ensureBuySell(db)
  const title = cleanText(input.title, 80)
  if (!title) return { error: 'title_required' }
  const id = uuid()
  const at = nowIso()
  const source = isSearchSource(String(input.source ?? '')) ? (String(input.source) as SearchSource) : 'facebook'
  await db.run(
    `INSERT INTO buy_finds (id, search_id, kind, title, price_usd, condition, url, source, outreach_status, outreach_notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      cleanText(input.searchId, 40) || null,
      input.kind === 'deal' ? 'deal' : 'used',
      title,
      money(input.priceUsd ?? input.price),
      cleanText(input.condition, 40),
      cleanText(input.url, 400),
      source,
      cleanText(input.outreachStatus, 40) || 'none',
      cleanText(input.outreachNotes, 240),
      'new',
      at,
      at,
    ],
  )
  if (typeof input.searchId === 'string') {
    await db.run("UPDATE buy_searches SET status = 'found', updated_at = ? WHERE id = ?", [at, input.searchId])
  }
  const find = findFromRow((await db.queryOne('SELECT * FROM buy_finds WHERE id = ?', [id]))!)
  await audit(db, actor, 'create', 'buy_find', id, `${actorLabel(actor)} reported find ${title}`, find)
  return find
}

export async function updateFind(db: Db, actor: ModuleActor, id: string, input: Record<string, unknown>): Promise<BuyFind | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM buy_finds WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const before = findFromRow(current)
  await db.run(
    `UPDATE buy_finds SET title = ?, price_usd = ?, condition = ?, url = ?, source = ?, outreach_status = ?, outreach_notes = ?, status = ?, updated_at = ? WHERE id = ?`,
    [
      cleanText(input.title, 80) || before.title,
      input.priceUsd === undefined && input.price === undefined ? before.priceUsd : money(input.priceUsd ?? input.price),
      input.condition === undefined ? before.condition : cleanText(input.condition, 40),
      input.url === undefined ? before.url : cleanText(input.url, 400),
      isSearchSource(String(input.source ?? '')) ? String(input.source) : before.source,
      cleanText(input.outreachStatus, 40) || before.outreachStatus,
      input.outreachNotes === undefined ? before.outreachNotes : cleanText(input.outreachNotes, 240),
      cleanText(input.status, 40) || before.status,
      nowIso(),
      id,
    ],
  )
  const find = findFromRow((await db.queryOne('SELECT * FROM buy_finds WHERE id = ?', [id]))!)
  await audit(db, actor, 'update', 'buy_find', id, `${actorLabel(actor)} updated find ${find.title}`, find)
  return find
}

async function insertDispatch(
  db: Db,
  input: {
    instruction: Record<string, unknown>
    preparedResult: Record<string, unknown>
    summary: string
  },
): Promise<string> {
  const eventId = uuid()
  const dispatchId = uuid()
  const correlationId = uuid()
  const at = nowIso()
  await db.run(
    `INSERT INTO bus_events (id, type, direction, status, source_kind, source_bot, module_slot, payload, tags, actor_kind, actor_bot, autonomy_tier, correlation_id, occurred_at, received_at, schema_version)
     VALUES (?, ?, 'inbound_to_hub', 'routed', 'bot', 'mark', 'purchases', ?, ?, 'bot', 'mark', 'always_ask', ?, ?, ?, 1)`,
    [eventId, 'listing.drafted', jsonParam(db, input.instruction), db.dialect === 'sqlite' ? jsonParam(db, ['sell']) : '{sell}', correlationId, at, at],
  )
  await db.run(
    `INSERT INTO bot_dispatches (id, event_id, correlation_id, target_bot, autonomy_tier, approval_policy, status, instruction, prepared_result, attempts, created_at, updated_at)
     VALUES (?, ?, ?, 'mark', 'always_ask', 'either_admin', 'awaiting_approval', ?, ?, 0, ?, ?)`,
    [dispatchId, eventId, correlationId, jsonParam(db, input.instruction), jsonParam(db, input.preparedResult), at, at],
  )
  await db.run(
    `INSERT INTO dispatch_status_history (dispatch_id, from_status, to_status, actor_kind, actor_bot, note, at)
     VALUES (?, 'queued', 'awaiting_approval', 'bot', 'mark', ?, ?)`,
    [dispatchId, input.summary, at],
  )
  return dispatchId
}

export async function createListing(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<SaleListing | { error: string }> {
  await ensureBuySell(db)
  const title = cleanText(input.title, 80)
  const salePriceUsd = money(input.salePriceUsd ?? input.price)
  const pickupLocation = cleanText(input.pickupLocation, 120)
  if (!title) return { error: 'title_required' }
  if (salePriceUsd == null) return { error: 'price_required' }
  if (!pickupLocation) return { error: 'pickup_required' }
  const id = uuid()
  const at = nowIso()
  await db.run(
    `INSERT INTO sale_listings (id, title, description, sale_price_usd, pickup_location, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'drafted', ?, ?)`,
    [id, title, cleanText(input.description, 800), salePriceUsd, pickupLocation, at, at],
  )
  const listing = listingFromRow((await db.queryOne('SELECT * FROM sale_listings WHERE id = ?', [id]))!)
  await audit(db, actor, 'create', 'sale_listing', id, `${actorLabel(actor)} drafted listing ${title}`, listing)
  if (input.submitForApproval === true) return submitListing(db, actor, id)
  return listing
}

export async function updateListing(db: Db, actor: ModuleActor, id: string, input: Record<string, unknown>): Promise<SaleListing | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM sale_listings WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const before = listingFromRow(current)
  if (before.status === 'posted' || before.status === 'sold') return { error: 'listing_locked', status: 409 }
  await db.run(
    'UPDATE sale_listings SET title = ?, description = ?, sale_price_usd = ?, pickup_location = ?, status = ?, updated_at = ? WHERE id = ?',
    [
      cleanText(input.title, 80) || before.title,
      input.description === undefined ? before.description : cleanText(input.description, 800),
      input.salePriceUsd === undefined && input.price === undefined ? before.salePriceUsd : (money(input.salePriceUsd ?? input.price) ?? before.salePriceUsd),
      input.pickupLocation === undefined ? before.pickupLocation : cleanText(input.pickupLocation, 120) || before.pickupLocation,
      cleanText(input.status, 40) || before.status,
      nowIso(),
      id,
    ],
  )
  const listing = listingFromRow((await db.queryOne('SELECT * FROM sale_listings WHERE id = ?', [id]))!)
  await audit(db, actor, 'update', 'sale_listing', id, `${actorLabel(actor)} updated listing ${listing.title}`, listing)
  return listing
}

export async function submitListing(db: Db, actor: ModuleActor, id: string): Promise<SaleListing | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM sale_listings WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const listing = listingFromRow(current)
  if (!listing.salePriceUsd || !listing.pickupLocation) return { error: 'price_pickup_required', status: 400 }
  const dispatchId = await insertDispatch(db, {
    instruction: {
      kind: 'sale_listing',
      listingId: listing.id,
      title: listing.title,
      salePriceUsd: listing.salePriceUsd,
      pickupLocation: listing.pickupLocation,
    },
    preparedResult: {
      listingStatus: 'drafted',
      draftTitle: listing.title,
      draftBody: listing.copyText,
      salePriceUsd: listing.salePriceUsd,
      pickupLocation: listing.pickupLocation,
      requiresPricePickup: true,
    },
    summary: `MarkBot drafted ${listing.title} and needs price and pickup approval`,
  })
  await db.run("UPDATE sale_listings SET status = 'awaiting_approval', dispatch_id = ?, updated_at = ? WHERE id = ?", [dispatchId, nowIso(), id])
  await audit(db, actor, 'update', 'sale_listing', id, `${actorLabel(actor)} submitted ${listing.title} for price and pickup approval`)
  return listingFromRow((await db.queryOne('SELECT * FROM sale_listings WHERE id = ?', [id]))!)
}

export async function pursueFind(db: Db, actor: ModuleActor, id: string): Promise<BuyFind | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM buy_finds WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const find = findFromRow(current)
  const dispatchId = await insertDispatch(db, {
    instruction: { kind: 'purchase', findId: find.id, title: find.title, priceUsd: find.priceUsd },
    preparedResult: { draftTitle: find.title, draftBody: `Pursue ${find.title} for $${find.priceUsd ?? '?'}.`, priceUsd: find.priceUsd },
    summary: `MarkBot wants a yes to pursue ${find.title}`,
  })
  void dispatchId
  await db.run("UPDATE buy_finds SET status = 'pursuing', updated_at = ? WHERE id = ?", [nowIso(), id])
  await audit(db, actor, 'update', 'buy_find', id, `${actorLabel(actor)} asked to pursue ${find.title}`)
  return findFromRow((await db.queryOne('SELECT * FROM buy_finds WHERE id = ?', [id]))!)
}

export function saleApprovalReady(chosen: Record<string, unknown> | undefined, prepared: Record<string, unknown> | undefined): { salePriceUsd: number; pickupLocation: string } | null {
  const salePriceUsd = money(chosen?.salePriceUsd ?? chosen?.askingPriceUsd ?? prepared?.salePriceUsd)
  const pickupLocation = cleanText(chosen?.pickupLocation ?? prepared?.pickupLocation, 120)
  if (salePriceUsd == null || salePriceUsd <= 0 || !pickupLocation) return null
  return { salePriceUsd, pickupLocation }
}

export async function applySaleDecision(
  db: Db,
  dispatchId: string,
  decision: 'approve' | 'reject' | 'request_changes',
  chosen?: Record<string, unknown>,
): Promise<void> {
  const listing = await db.queryOne('SELECT * FROM sale_listings WHERE dispatch_id = ?', [dispatchId])
  if (listing) {
    if (decision === 'approve') {
      const ready = saleApprovalReady(chosen, parseJson(listing, {}))
      const price = money(chosen?.salePriceUsd) ?? Number(listing.sale_price_usd)
      const pickup = cleanText(chosen?.pickupLocation, 120) || String(listing.pickup_location)
      await db.run("UPDATE sale_listings SET status = 'posted', sale_price_usd = ?, pickup_location = ?, updated_at = ? WHERE id = ?", [
        price,
        pickup,
        nowIso(),
        String(listing.id),
      ])
      void ready
    } else {
      await db.run("UPDATE sale_listings SET status = ?, updated_at = ? WHERE id = ?", [decision === 'reject' ? 'rejected' : 'drafted', nowIso(), String(listing.id)])
    }
  }
  const dispatch = await getDispatch(db, dispatchId)
  if (dispatch?.instruction.kind === 'purchase' && typeof dispatch.instruction.findId === 'string') {
    await db.run('UPDATE buy_finds SET status = ?, updated_at = ? WHERE id = ?', [decision === 'approve' ? 'pursuing' : 'passed', nowIso(), dispatch.instruction.findId])
  }
}

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

export async function handleBuySell(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  await ensureBuySell(db)
  const url = pathOf(req).replace(/^\/api\/v1/, '/api')
  const method = req.method || 'GET'
  const raw = method === 'GET' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS)
  if (!actor) return

  if ((url === '/api/buysell' || url === '/api/purchases') && method === 'GET') {
    json(res, 200, await readBuySell(db))
    return
  }

  if (url === '/api/buysell/searches' && method === 'GET') {
    json(res, 200, await listSearches(db))
    return
  }
  if (url === '/api/buysell/searches' && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const created = await createSearch(db, actor, body)
    if ('error' in created) return json(res, 400, created)
    json(res, 201, created)
    return
  }
  const searchMatch = url.match(/^\/api\/buysell\/searches\/([^/]+)$/)
  if (searchMatch && method === 'PATCH') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const updated = await updateSearch(db, actor, searchMatch[1], body)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }

  if (url === '/api/buysell/finds' && method === 'GET') {
    json(res, 200, await listFinds(db))
    return
  }
  if (url === '/api/buysell/finds' && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const created = await createFind(db, actor, body)
    if ('error' in created) return json(res, 400, created)
    json(res, 201, created)
    return
  }
  const findMatch = url.match(/^\/api\/buysell\/finds\/([^/]+)$/)
  if (findMatch && method === 'PATCH') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const updated = await updateFind(db, actor, findMatch[1], body)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  const pursueMatch = url.match(/^\/api\/buysell\/finds\/([^/]+)\/pursue$/)
  if (pursueMatch && method === 'POST') {
    const pursued = await pursueFind(db, actor, pursueMatch[1])
    if ('error' in pursued) return json(res, pursued.status, { error: pursued.error })
    json(res, 200, pursued)
    return
  }

  if (url === '/api/buysell/listings' && method === 'GET') {
    json(res, 200, await listListings(db))
    return
  }
  if (url === '/api/buysell/listings' && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const created = await createListing(db, actor, body)
    if ('error' in created) return json(res, 400, created)
    json(res, 201, created)
    return
  }
  const listingMatch = url.match(/^\/api\/buysell\/listings\/([^/]+)$/)
  if (listingMatch && method === 'PATCH') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const updated = await updateListing(db, actor, listingMatch[1], body)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  const submitMatch = url.match(/^\/api\/buysell\/listings\/([^/]+)\/submit$/)
  if (submitMatch && method === 'POST') {
    const submitted = await submitListing(db, actor, submitMatch[1])
    if ('error' in submitted) return json(res, submitted.status, { error: submitted.error })
    json(res, 200, submitted)
    return
  }

  json(res, 404, { error: 'not_found' })
}
