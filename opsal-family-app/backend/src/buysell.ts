import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  isListingPlatform,
  isSearchSource,
  listingCopy,
  looksLikeKidGear,
  proposedPickupWindows,
  seasonForCategory,
  type FindKind,
  type FindStatus,
  type ListingPlatform,
  type ListingStatus,
  type OutreachStatus,
  type RecallStatus,
  type ResaleSeason,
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
  priceDropTargetUsd: number | null
  maxOfferUsd: number | null
  pickupWindows: string[]
  addressLock: boolean
  addressShareApproved: boolean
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
  scamRiskScore: number
  redFlagNotes: string
  recallStatus: RecallStatus
  recallNotes: string
  kidGear: boolean
  fairPriceLowUsd: number | null
  fairPriceHighUsd: number | null
  maxOfferUsd: number | null
  pickupWindows: string[]
  addressLock: boolean
  addressShareApproved: boolean
  exactAddress: string | null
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
  platforms: ListingPlatform[]
  minAcceptUsd: number | null
  pickupWindows: string[]
  addressLock: boolean
  addressShareApproved: boolean
  exactAddress: string | null
  recallStatus: RecallStatus
  kidGear: boolean
  createdAt: string
  updatedAt: string
}

export type ResaleRadarItem = {
  id: string
  title: string
  category: string
  season: ResaleSeason
  notes: string
  suggestedPriceUsd: number | null
  status: string
  listingId: string | null
  createdAt: string
  updatedAt: string
}

export type BuySellState = {
  searches: BuySearch[]
  finds: BuyFind[]
  listings: SaleListing[]
  radar: ResaleRadarItem[]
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

function platformsFrom(value: unknown, fallback: ListingPlatform[] = ['facebook']): ListingPlatform[] {
  const raw = Array.isArray(value) ? value.map(String) : typeof value === 'string' ? value.split(',') : []
  const platforms = raw.map((item) => item.trim().toLowerCase()).filter(isListingPlatform)
  return platforms.length ? [...new Set(platforms)] : fallback
}

function windowsFrom(value: unknown): string[] {
  const parsed = Array.isArray(value) ? value.map(String) : parseJson<string[]>(value, [])
  return parsed.map((item) => item.trim()).filter(Boolean).slice(0, 6)
}

function asBool(value: unknown, fallback = false): boolean {
  if (value === true || value === 1 || value === '1' || value === 'true') return true
  if (value === false || value === 0 || value === '0' || value === 'false') return false
  return fallback
}

function recallFrom(value: unknown, kidGear: boolean): RecallStatus {
  if (value === 'clear' || value === 'check' || value === 'recalled' || value === 'unknown') return value
  return kidGear ? 'check' : 'unknown'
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
    priceDropTargetUsd: row.price_drop_target_usd == null ? null : Number(row.price_drop_target_usd),
    maxOfferUsd: row.max_offer_usd == null ? null : Number(row.max_offer_usd),
    pickupWindows: windowsFrom(row.pickup_windows).length ? windowsFrom(row.pickup_windows) : proposedPickupWindows(),
    addressLock: asBool(row.address_lock, true),
    addressShareApproved: asBool(row.address_share_approved, false),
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
    scamRiskScore: Number(row.scam_risk_score ?? 0),
    redFlagNotes: String(row.red_flag_notes ?? ''),
    recallStatus: recallFrom(row.recall_status, asBool(row.kid_gear, looksLikeKidGear(String(row.title)))),
    recallNotes: String(row.recall_notes ?? ''),
    kidGear: asBool(row.kid_gear, looksLikeKidGear(String(row.title))),
    fairPriceLowUsd: row.fair_price_low_usd == null ? null : Number(row.fair_price_low_usd),
    fairPriceHighUsd: row.fair_price_high_usd == null ? null : Number(row.fair_price_high_usd),
    maxOfferUsd: row.max_offer_usd == null ? null : Number(row.max_offer_usd),
    pickupWindows: windowsFrom(row.pickup_windows).length ? windowsFrom(row.pickup_windows) : proposedPickupWindows(),
    addressLock: asBool(row.address_lock, true),
    addressShareApproved: asBool(row.address_share_approved, false),
    exactAddress: asBool(row.address_share_approved, false) ? String(row.exact_address ?? '') || null : null,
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
    platforms: platformsFrom(parseJson(row.platforms, ['facebook'])),
    minAcceptUsd: row.min_accept_usd == null ? null : Number(row.min_accept_usd),
    pickupWindows: windowsFrom(row.pickup_windows).length ? windowsFrom(row.pickup_windows) : proposedPickupWindows(),
    addressLock: asBool(row.address_lock, true),
    addressShareApproved: asBool(row.address_share_approved, false),
    exactAddress: asBool(row.address_share_approved, false) ? String(row.exact_address ?? '') || null : null,
    recallStatus: recallFrom(row.recall_status, asBool(row.kid_gear, looksLikeKidGear(String(row.title)))),
    kidGear: asBool(row.kid_gear, looksLikeKidGear(String(row.title))),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
  return { ...listing, copyText: listingCopy(listing) }
}

function radarFromRow(row: Record<string, unknown>): ResaleRadarItem {
  return {
    id: String(row.id),
    title: String(row.title),
    category: String(row.category ?? ''),
    season: (String(row.season ?? 'year-round') as ResaleSeason) || 'year-round',
    notes: String(row.notes ?? ''),
    suggestedPriceUsd: row.suggested_price_usd == null ? null : Number(row.suggested_price_usd),
    status: String(row.status ?? 'watching'),
    listingId: row.listing_id == null ? null : String(row.listing_id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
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
    CREATE TABLE IF NOT EXISTS resale_radar (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      season TEXT NOT NULL,
      notes TEXT,
      suggested_price_usd REAL,
      status TEXT NOT NULL,
      listing_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `)
  await addBuySellColumns(db)
  await seedRadar(db)
  const count = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM buy_searches')
  if (count && Number(count.n) > 0) {
    await backfillBuySellV2(db)
    return
  }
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
  await backfillBuySellV2(db)
}

async function addColumn(db: Db, table: string, column: string, decl: string): Promise<void> {
  if (db.dialect === 'postgres') {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${decl}`)
    return
  }
  const cols = await db.query<{ name: string }>(`PRAGMA table_info(${table})`)
  if (!cols.some((col) => col.name === column)) await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${decl}`)
}

async function addBuySellColumns(db: Db): Promise<void> {
  await addColumn(db, 'buy_searches', 'price_drop_target_usd', 'REAL')
  await addColumn(db, 'buy_searches', 'max_offer_usd', 'REAL')
  await addColumn(db, 'buy_searches', 'pickup_windows', 'TEXT')
  await addColumn(db, 'buy_searches', 'address_lock', 'INTEGER DEFAULT 1')
  await addColumn(db, 'buy_searches', 'address_share_approved', 'INTEGER DEFAULT 0')
  await addColumn(db, 'buy_finds', 'scam_risk_score', 'INTEGER DEFAULT 0')
  await addColumn(db, 'buy_finds', 'red_flag_notes', 'TEXT')
  await addColumn(db, 'buy_finds', 'recall_status', 'TEXT')
  await addColumn(db, 'buy_finds', 'recall_notes', 'TEXT')
  await addColumn(db, 'buy_finds', 'kid_gear', 'INTEGER DEFAULT 0')
  await addColumn(db, 'buy_finds', 'fair_price_low_usd', 'REAL')
  await addColumn(db, 'buy_finds', 'fair_price_high_usd', 'REAL')
  await addColumn(db, 'buy_finds', 'max_offer_usd', 'REAL')
  await addColumn(db, 'buy_finds', 'pickup_windows', 'TEXT')
  await addColumn(db, 'buy_finds', 'address_lock', 'INTEGER DEFAULT 1')
  await addColumn(db, 'buy_finds', 'address_share_approved', 'INTEGER DEFAULT 0')
  await addColumn(db, 'buy_finds', 'exact_address', 'TEXT')
  await addColumn(db, 'sale_listings', 'platforms', 'TEXT')
  await addColumn(db, 'sale_listings', 'min_accept_usd', 'REAL')
  await addColumn(db, 'sale_listings', 'pickup_windows', 'TEXT')
  await addColumn(db, 'sale_listings', 'address_lock', 'INTEGER DEFAULT 1')
  await addColumn(db, 'sale_listings', 'address_share_approved', 'INTEGER DEFAULT 0')
  await addColumn(db, 'sale_listings', 'exact_address', 'TEXT')
  await addColumn(db, 'sale_listings', 'recall_status', 'TEXT')
  await addColumn(db, 'sale_listings', 'kid_gear', 'INTEGER DEFAULT 0')
}

async function backfillBuySellV2(db: Db): Promise<void> {
  const windows = jsonParam(db, proposedPickupWindows())
  await db.run(
    `UPDATE buy_searches SET price_drop_target_usd = COALESCE(price_drop_target_usd, 70), max_offer_usd = COALESCE(max_offer_usd, budget_usd), pickup_windows = COALESCE(pickup_windows, ?), address_lock = COALESCE(address_lock, 1), address_share_approved = COALESCE(address_share_approved, 0)`,
    [windows],
  )
  const finds = await db.query('SELECT * FROM buy_finds')
  for (const row of finds) {
    const kidGear = looksLikeKidGear(String(row.title))
    if (row.recall_status != null && Number(row.scam_risk_score ?? 0) > 0) continue
    await db.run(
      `UPDATE buy_finds SET scam_risk_score = ?, red_flag_notes = ?, recall_status = ?, recall_notes = ?, kid_gear = ?, fair_price_low_usd = ?, fair_price_high_usd = ?, max_offer_usd = COALESCE(max_offer_usd, ?), pickup_windows = COALESCE(pickup_windows, ?), address_lock = COALESCE(address_lock, 1), address_share_approved = COALESCE(address_share_approved, 0) WHERE id = ?`,
      [
        kidGear ? 18 : 12,
        kidGear ? 'Ask for serial number and a live video walkaround before paying.' : 'Confirm seller history before sending a deposit.',
        kidGear ? 'check' : 'unknown',
        kidGear ? 'CPSC recall check needed for kid gear.' : '',
        kidGear ? 1 : 0,
        Math.max(20, Number(row.price_usd ?? 40) - 15),
        Number(row.price_usd ?? 40) + 20,
        Number(row.price_usd ?? 40),
        windows,
        String(row.id),
      ],
    )
  }
  await db.run(
    `UPDATE sale_listings SET platforms = COALESCE(platforms, ?), min_accept_usd = COALESCE(min_accept_usd, sale_price_usd), pickup_windows = COALESCE(pickup_windows, ?), address_lock = COALESCE(address_lock, 1), address_share_approved = COALESCE(address_share_approved, 0), recall_status = COALESCE(recall_status, 'unknown'), kid_gear = COALESCE(kid_gear, 0)`,
    [jsonParam(db, ['facebook']), windows],
  )
}

async function seedRadar(db: Db): Promise<void> {
  const count = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM resale_radar')
  if (count && Number(count.n) > 0) return
  const at = nowIso()
  const items = [
    { title: 'Outgrown kids bike', category: 'bike', price: 45, notes: 'Ready once the next size arrives.' },
    { title: 'Backup stroller', category: 'stroller', price: 60, notes: 'Keep the everyday stroller; list the spare.' },
    { title: 'Crib conversion kit', category: 'crib', price: 40, notes: 'CPSC check before listing kid sleep gear.' },
    { title: 'Kids rain jackets', category: 'rain jacket', price: 18, notes: 'Fall rain gear turns over quickly.' },
    { title: 'Snow boots', category: 'snow boots', price: 16, notes: 'List before the first cold snap.' },
    { title: 'Adjustable dumbbells', category: 'fitness', price: 50, notes: 'January fitness gear demand.' },
  ]
  for (const item of items) {
    await db.run(
      `INSERT INTO resale_radar (id, title, category, season, notes, suggested_price_usd, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'watching', ?, ?)`,
      [uuid(), item.title, item.category, seasonForCategory(item.category), item.notes, item.price, at, at],
    )
  }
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
  return { searches: await listSearches(db), finds, listings, radar: await listRadar(db), pendingApprovals }
}

export async function listRadar(db: Db): Promise<ResaleRadarItem[]> {
  await ensureBuySell(db)
  return (await db.query('SELECT * FROM resale_radar ORDER BY season ASC, title ASC')).map(radarFromRow)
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
  await applySearchV2(db, id, input)
  const search = searchFromRow((await db.queryOne('SELECT * FROM buy_searches WHERE id = ?', [id]))!)
  await audit(db, actor, 'create', 'buy_search', id, `${actorLabel(actor)} started a MarkBot search for ${title}`, search)
  return search
}

async function applySearchV2(db: Db, id: string, input: Record<string, unknown>): Promise<void> {
  const current = searchFromRow((await db.queryOne('SELECT * FROM buy_searches WHERE id = ?', [id]))!)
  await db.run(
    'UPDATE buy_searches SET price_drop_target_usd = ?, max_offer_usd = ?, pickup_windows = ?, address_lock = ?, address_share_approved = ? WHERE id = ?',
    [
      input.priceDropTargetUsd === undefined ? current.priceDropTargetUsd : money(input.priceDropTargetUsd),
      input.maxOfferUsd === undefined ? current.maxOfferUsd : money(input.maxOfferUsd),
      jsonParam(db, input.pickupWindows ? windowsFrom(input.pickupWindows) : current.pickupWindows),
      input.addressLock === undefined ? (current.addressLock ? 1 : 0) : input.addressLock ? 1 : 0,
      input.addressShareApproved === undefined ? (current.addressShareApproved ? 1 : 0) : input.addressShareApproved ? 1 : 0,
      id,
    ],
  )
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
  await applySearchV2(db, id, input)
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
  await applyFindV2(db, id, input)
  const find = findFromRow((await db.queryOne('SELECT * FROM buy_finds WHERE id = ?', [id]))!)
  await audit(db, actor, 'create', 'buy_find', id, `${actorLabel(actor)} reported find ${title}`, find)
  return find
}

async function applyFindV2(db: Db, id: string, input: Record<string, unknown>): Promise<void> {
  const row = (await db.queryOne('SELECT * FROM buy_finds WHERE id = ?', [id]))!
  const current = findFromRow(row)
  const kidGear = input.kidGear === undefined ? current.kidGear || looksLikeKidGear(current.title) : Boolean(input.kidGear)
  await db.run(
    `UPDATE buy_finds SET scam_risk_score = ?, red_flag_notes = ?, recall_status = ?, recall_notes = ?, kid_gear = ?, fair_price_low_usd = ?, fair_price_high_usd = ?, max_offer_usd = ?, pickup_windows = ?, address_lock = ?, exact_address = ? WHERE id = ?`,
    [
      input.scamRiskScore === undefined ? current.scamRiskScore : Number(input.scamRiskScore) || 0,
      input.redFlagNotes === undefined ? current.redFlagNotes : cleanText(input.redFlagNotes, 240),
      recallFrom(input.recallStatus ?? current.recallStatus, kidGear),
      input.recallNotes === undefined ? current.recallNotes : cleanText(input.recallNotes, 240),
      kidGear ? 1 : 0,
      input.fairPriceLowUsd === undefined ? current.fairPriceLowUsd : money(input.fairPriceLowUsd),
      input.fairPriceHighUsd === undefined ? current.fairPriceHighUsd : money(input.fairPriceHighUsd),
      input.maxOfferUsd === undefined ? current.maxOfferUsd : money(input.maxOfferUsd),
      jsonParam(db, input.pickupWindows ? windowsFrom(input.pickupWindows) : current.pickupWindows),
      input.addressLock === undefined ? (current.addressLock ? 1 : 0) : input.addressLock ? 1 : 0,
      input.exactAddress === undefined ? (row.exact_address == null ? null : String(row.exact_address)) : cleanText(input.exactAddress, 160),
      id,
    ],
  )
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
  await applyFindV2(db, id, input)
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
  await applyListingV2(db, id, input)
  const listing = listingFromRow((await db.queryOne('SELECT * FROM sale_listings WHERE id = ?', [id]))!)
  await audit(db, actor, 'create', 'sale_listing', id, `${actorLabel(actor)} drafted listing ${title}`, listing)
  if (input.submitForApproval === true) return submitListing(db, actor, id)
  return listing
}

async function applyListingV2(db: Db, id: string, input: Record<string, unknown>): Promise<void> {
  const row = (await db.queryOne('SELECT * FROM sale_listings WHERE id = ?', [id]))!
  const current = listingFromRow(row)
  const kidGear = input.kidGear === undefined ? current.kidGear || looksLikeKidGear(current.title) : Boolean(input.kidGear)
  await db.run(
    `UPDATE sale_listings SET platforms = ?, min_accept_usd = ?, pickup_windows = ?, address_lock = ?, exact_address = ?, recall_status = ?, kid_gear = ? WHERE id = ?`,
    [
      jsonParam(db, input.platforms ? platformsFrom(input.platforms, current.platforms) : current.platforms),
      input.minAcceptUsd === undefined ? current.minAcceptUsd : money(input.minAcceptUsd),
      jsonParam(db, input.pickupWindows ? windowsFrom(input.pickupWindows) : current.pickupWindows),
      input.addressLock === undefined ? (current.addressLock ? 1 : 0) : input.addressLock ? 1 : 0,
      input.exactAddress === undefined ? (row.exact_address == null ? null : String(row.exact_address)) : cleanText(input.exactAddress, 160),
      recallFrom(input.recallStatus ?? current.recallStatus, kidGear),
      kidGear ? 1 : 0,
      id,
    ],
  )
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
  await applyListingV2(db, id, input)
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
      platforms: listing.platforms,
    },
    preparedResult: {
      listingStatus: 'drafted',
      draftTitle: listing.title,
      draftBody: listing.copyText,
      salePriceUsd: listing.salePriceUsd,
      pickupLocation: listing.pickupLocation,
      platforms: listing.platforms,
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

  const shareFind = url.match(/^\/api\/buysell\/finds\/([^/]+)\/share-address$/)
  if (shareFind && method === 'POST') {
    if (actor.kind !== 'person') return json(res, 403, { error: 'address_share_requires_admin' })
    const current = await db.queryOne('SELECT id FROM buy_finds WHERE id = ?', [shareFind[1]])
    if (!current) return json(res, 404, { error: 'not_found' })
    await db.run('UPDATE buy_finds SET address_share_approved = 1, address_lock = 0, updated_at = ? WHERE id = ?', [nowIso(), shareFind[1]])
    await audit(db, actor, 'approve', 'buy_find', shareFind[1], `${actorLabel(actor)} approved sharing the exact pickup address`)
    json(res, 200, findFromRow((await db.queryOne('SELECT * FROM buy_finds WHERE id = ?', [shareFind[1]]))!))
    return
  }
  const shareListing = url.match(/^\/api\/buysell\/listings\/([^/]+)\/share-address$/)
  if (shareListing && method === 'POST') {
    if (actor.kind !== 'person') return json(res, 403, { error: 'address_share_requires_admin' })
    const current = await db.queryOne('SELECT id FROM sale_listings WHERE id = ?', [shareListing[1]])
    if (!current) return json(res, 404, { error: 'not_found' })
    await db.run('UPDATE sale_listings SET address_share_approved = 1, address_lock = 0, updated_at = ? WHERE id = ?', [nowIso(), shareListing[1]])
    await audit(db, actor, 'approve', 'sale_listing', shareListing[1], `${actorLabel(actor)} approved sharing the exact pickup address`)
    json(res, 200, listingFromRow((await db.queryOne('SELECT * FROM sale_listings WHERE id = ?', [shareListing[1]]))!))
    return
  }

  if (url === '/api/buysell/radar' && method === 'GET') {
    json(res, 200, await listRadar(db))
    return
  }
  if (url === '/api/buysell/radar' && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const created = await createRadarItem(db, actor, body)
    if ('error' in created) return json(res, 400, created)
    json(res, 201, created)
    return
  }
  const radarMatch = url.match(/^\/api\/buysell\/radar\/([^/]+)$/)
  if (radarMatch && method === 'PATCH') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const updated = await updateRadarItem(db, actor, radarMatch[1], body)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  const radarList = url.match(/^\/api\/buysell\/radar\/([^/]+)\/list$/)
  if (radarList && method === 'POST') {
    const listed = await listRadarItem(db, actor, radarList[1])
    if ('error' in listed) return json(res, listed.status, { error: listed.error })
    json(res, 200, listed)
    return
  }

  json(res, 404, { error: 'not_found' })
}

export async function createRadarItem(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<ResaleRadarItem | { error: string }> {
  await ensureBuySell(db)
  const title = cleanText(input.title, 80)
  if (!title) return { error: 'title_required' }
  const category = cleanText(input.category, 40) || title
  const id = uuid()
  const at = nowIso()
  await db.run(
    `INSERT INTO resale_radar (id, title, category, season, notes, suggested_price_usd, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'watching', ?, ?)`,
    [id, title, category, cleanText(input.season, 20) || seasonForCategory(category), cleanText(input.notes, 240), money(input.suggestedPriceUsd ?? input.price), at, at],
  )
  const item = radarFromRow((await db.queryOne('SELECT * FROM resale_radar WHERE id = ?', [id]))!)
  await audit(db, actor, 'create', 'resale_radar', id, `${actorLabel(actor)} added ${title} to the resale radar`, item)
  return item
}

export async function updateRadarItem(db: Db, actor: ModuleActor, id: string, input: Record<string, unknown>): Promise<ResaleRadarItem | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM resale_radar WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const before = radarFromRow(current)
  const category = cleanText(input.category, 40) || before.category
  await db.run(
    'UPDATE resale_radar SET title = ?, category = ?, season = ?, notes = ?, suggested_price_usd = ?, status = ?, updated_at = ? WHERE id = ?',
    [
      cleanText(input.title, 80) || before.title,
      category,
      cleanText(input.season, 20) || seasonForCategory(category),
      input.notes === undefined ? before.notes : cleanText(input.notes, 240),
      input.suggestedPriceUsd === undefined ? before.suggestedPriceUsd : money(input.suggestedPriceUsd),
      cleanText(input.status, 40) || before.status,
      nowIso(),
      id,
    ],
  )
  const item = radarFromRow((await db.queryOne('SELECT * FROM resale_radar WHERE id = ?', [id]))!)
  await audit(db, actor, 'update', 'resale_radar', id, `${actorLabel(actor)} updated radar item ${item.title}`, item)
  return item
}

export async function listRadarItem(db: Db, actor: ModuleActor, id: string): Promise<SaleListing | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM resale_radar WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const item = radarFromRow(current)
  const listing = await createListing(db, actor, {
    title: item.title,
    description: item.notes || `${item.title} from the household resale radar.`,
    salePriceUsd: item.suggestedPriceUsd ?? 20,
    pickupLocation: 'Front porch pickup',
    platforms: ['facebook', 'offerup', 'nextdoor'],
    minAcceptUsd: item.suggestedPriceUsd ?? 20,
    submitForApproval: true,
  })
  if ('error' in listing) return { error: listing.error, status: 400 }
  await db.run("UPDATE resale_radar SET status = 'listed', listing_id = ?, updated_at = ? WHERE id = ?", [listing.id, nowIso(), id])
  return listing
}
