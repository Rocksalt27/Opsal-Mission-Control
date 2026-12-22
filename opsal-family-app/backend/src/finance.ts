import type { IncomingMessage, ServerResponse } from 'node:http'
import { writeAudit, personActor } from './audit.ts'
import { json, readRaw, requireMember, verifiedMember } from './auth.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { verifyBotRequest } from './hub.ts'
import { nowIso, parseJson } from './util.ts'

export type FinanceCategory = {
  name: string
  actual: number
  plan: number
  remaining: number
  rollover?: number
  available?: number
  watch?: boolean
}

export type FinanceGroup = {
  id: 'fixed' | 'guilt-free'
  title: string
  actual: number
  plan: number
  remaining: number
  status: 'under' | 'over'
  rollover?: number
  available?: number
  categories: FinanceCategory[]
}

export type FinanceSnapshot = {
  month: string
  monthLabel: string
  asOf: string
  day: number
  daysInMonth: number
  source: 'monarch'
  groups: FinanceGroup[]
  creditCard: {
    account: string
    mask: string
    institution: string
    ownership: string
    balance: number
    lastSyncedAt: string
  }
  updatedAt: string
  updatedBy: string
}

const BOT_WRITERS = new Set(['ramit-bot', 'chief-bot'])

export const DECEMBER_2026_SNAPSHOT: FinanceSnapshot = {
  month: '2026-12',
  monthLabel: 'December 2026',
  asOf: '2026-12-21',
  day: 21,
  daysInMonth: 31,
  source: 'monarch',
  groups: [
    {
      id: 'fixed',
      title: 'Fixed Costs',
      actual: 4951.59,
      plan: 6742,
      rollover: -440.13,
      available: 6301.87,
      remaining: 1350.28,
      status: 'under',
      categories: [
        { name: 'Housing', actual: 2478.71, plan: 2478, remaining: -0.71 },
        { name: 'Groceries', actual: 1655.94, plan: 1200, remaining: -455.94, watch: true },
        { name: 'Down To Earth', actual: 935, plan: 720, remaining: -215, watch: true },
        { name: 'Utilities', actual: 297.49, plan: 720, rollover: -272.16, available: 447.84, remaining: 150.35 },
        { name: 'Transportation', actual: 191.92, plan: 400, remaining: 208.08 },
        { name: 'Rental expense (garbage)', actual: 50.7, plan: 0, remaining: -50.7 },
        { name: 'Rental Maintenance', actual: 38.97, plan: 0, remaining: -38.97 },
        { name: 'Miscellaneous', actual: 11.98, plan: 140, remaining: 128.02 },
        { name: 'Clothing', actual: 0, plan: 80, remaining: 80 },
        { name: 'Phone', actual: 0, plan: 94, remaining: 94 },
        { name: 'Subscriptions', actual: -31.21, plan: 200, rollover: -167.97, available: 32.03, remaining: 63.24 },
        { name: 'Insurance', actual: -677.91, plan: 710, remaining: 1387.91 },
      ],
    },
    {
      id: 'guilt-free',
      title: 'Guilt-Free Spending',
      actual: 450.22,
      plan: 2210,
      remaining: 1759.78,
      status: 'under',
      categories: [
        { name: 'Shopping', actual: 185.74, plan: 920, remaining: 734.26 },
        { name: 'Dining Out', actual: 183.49, plan: 350, remaining: 166.51 },
        { name: 'Personal AI subscriptions', actual: 60, plan: 0, remaining: -60 },
        { name: 'Extracurricular', actual: 20.99, plan: 0, remaining: -20.99 },
        { name: 'Travel & Vacation', actual: 0, plan: 720, remaining: 720 },
        { name: 'Other', actual: 0, plan: 220, remaining: 220 },
      ],
    },
  ],
  creditCard: {
    account: 'Costco Anywhere Visa® Card by Citi',
    mask: '2713',
    institution: 'Citibank Online',
    ownership: 'Joint',
    balance: 5118.78,
    lastSyncedAt: '2026-12-21T00:50:31Z',
  },
  updatedAt: '2026-12-21T00:50:31Z',
  updatedBy: 'monarch',
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1_000_000_000 ? value : null
}

function category(value: unknown): FinanceCategory | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const name = typeof row.name === 'string' ? row.name.trim() : ''
  const actual = finite(row.actual)
  const plan = finite(row.plan)
  const remaining = finite(row.remaining)
  if (!name || name.length > 80 || actual == null || plan == null || remaining == null) return null
  const next: FinanceCategory = { name, actual, plan, remaining, watch: row.watch === true }
  const rollover = row.rollover == null ? undefined : finite(row.rollover)
  const available = row.available == null ? undefined : finite(row.available)
  if (row.rollover != null && rollover == null) return null
  if (row.available != null && available == null) return null
  if (rollover != null) next.rollover = rollover
  if (available != null) next.available = available
  return next
}

export function parseFinanceSnapshot(value: unknown): FinanceSnapshot | null {
  if (!value || typeof value !== 'object') return null
  const body = value as Record<string, unknown>
  if (!/^\d{4}-\d{2}$/.test(String(body.month ?? ''))) return null
  if (typeof body.monthLabel !== 'string' || body.monthLabel.length > 40) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.asOf ?? ''))) return null
  const day = finite(body.day)
  const daysInMonth = finite(body.daysInMonth)
  if (day == null || daysInMonth == null || day < 1 || day > 31 || daysInMonth < 28 || daysInMonth > 31 || day > daysInMonth) return null
  if (!Array.isArray(body.groups) || body.groups.length !== 2) return null
  const groups: FinanceGroup[] = []
  for (const groupValue of body.groups) {
    if (!groupValue || typeof groupValue !== 'object') return null
    const group = groupValue as Record<string, unknown>
    if (group.id !== 'fixed' && group.id !== 'guilt-free') return null
    if (typeof group.title !== 'string' || group.title.length > 40) return null
    const actual = finite(group.actual)
    const plan = finite(group.plan)
    const remaining = finite(group.remaining)
    if (actual == null || plan == null || remaining == null) return null
    if (group.status !== 'under' && group.status !== 'over') return null
    if (!Array.isArray(group.categories) || group.categories.length > 40) return null
    const categories = group.categories.map(category)
    if (categories.some((item) => item == null)) return null
    const next: FinanceGroup = {
      id: group.id,
      title: group.title,
      actual,
      plan,
      remaining,
      status: group.status,
      categories: categories as FinanceCategory[],
    }
    const rollover = group.rollover == null ? undefined : finite(group.rollover)
    const available = group.available == null ? undefined : finite(group.available)
    if (group.rollover != null && rollover == null) return null
    if (group.available != null && available == null) return null
    if (rollover != null) next.rollover = rollover
    if (available != null) next.available = available
    groups.push(next)
  }
  if (groups[0]?.id !== 'fixed' || groups[1]?.id !== 'guilt-free') return null
  const card = body.creditCard
  if (!card || typeof card !== 'object') return null
  const credit = card as Record<string, unknown>
  const balance = finite(credit.balance)
  if (
    balance == null ||
    typeof credit.account !== 'string' ||
    credit.account.length > 80 ||
    typeof credit.mask !== 'string' ||
    !/^\d{4}$/.test(credit.mask) ||
    typeof credit.institution !== 'string' ||
    credit.institution.length > 80 ||
    typeof credit.ownership !== 'string' ||
    credit.ownership.length > 40 ||
    typeof credit.lastSyncedAt !== 'string' ||
    Number.isNaN(Date.parse(credit.lastSyncedAt))
  ) {
    return null
  }
  return {
    month: String(body.month),
    monthLabel: body.monthLabel,
    asOf: String(body.asOf),
    day,
    daysInMonth,
    source: 'monarch',
    groups,
    creditCard: {
      account: credit.account,
      mask: credit.mask,
      institution: credit.institution,
      ownership: credit.ownership,
      balance,
      lastSyncedAt: credit.lastSyncedAt,
    },
    updatedAt: nowIso(),
    updatedBy: 'pending',
  }
}

export async function ensureFinance(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS finance_snapshots (
      id TEXT PRIMARY KEY,
      month TEXT NOT NULL,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
  `)
  const existing = await db.queryOne('SELECT id FROM finance_snapshots WHERE id = ?', ['current'])
  if (existing) return
  await db.run('INSERT INTO finance_snapshots (id, month, payload, updated_at, updated_by) VALUES (?, ?, ?, ?, ?)', [
    'current',
    DECEMBER_2026_SNAPSHOT.month,
    jsonParam(db, DECEMBER_2026_SNAPSHOT),
    DECEMBER_2026_SNAPSHOT.updatedAt,
    DECEMBER_2026_SNAPSHOT.updatedBy,
  ])
}

export async function readFinance(db: Db): Promise<FinanceSnapshot> {
  await ensureFinance(db)
  const row = await db.queryOne('SELECT payload FROM finance_snapshots WHERE id = ?', ['current'])
  return parseJson(row?.payload, DECEMBER_2026_SNAPSHOT) as FinanceSnapshot
}

async function saveFinance(db: Db, snapshot: FinanceSnapshot, updatedBy: string): Promise<FinanceSnapshot> {
  const next = { ...snapshot, updatedAt: nowIso(), updatedBy }
  await db.run(
    'UPDATE finance_snapshots SET month = ?, payload = ?, updated_at = ?, updated_by = ? WHERE id = ?',
    [next.month, jsonParam(db, next), next.updatedAt, updatedBy, 'current'],
  )
  return next
}

function headerMap(req: IncomingMessage): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(req.headers)) {
    out[key.toLowerCase()] = Array.isArray(value) ? value[0] : value
  }
  return out
}

export async function handleFinance(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  await ensureFinance(db)
  if (req.method === 'GET') {
    const person = await requireMember(req, res)
    if (!person) return
    json(res, 200, await readFinance(db))
    return
  }
  if (req.method !== 'POST') {
    json(res, 405, { error: 'method_not_allowed' })
    return
  }

  const raw = (await readRaw(req)).toString('utf8')
  const headers = headerMap(req)
  let updatedBy = ''
  let actor: { kind: 'person'; personId: 'bruce' | 'summer' } | { kind: 'bot'; botId: string } | null = null
  if (headers['x-opsal-bot-id']) {
    const verified = await verifyBotRequest(db, headers, raw)
    if ('error' in verified) {
      json(res, verified.status, { error: verified.error })
      return
    }
    if (!BOT_WRITERS.has(verified.botId)) {
      json(res, 403, { error: 'forbidden' })
      return
    }
    updatedBy = verified.botId
    actor = { kind: 'bot', botId: verified.botId }
  } else {
    const person = (await verifiedMember(req)) ?? (await requireMember(req, res))
    if (!person) return
    updatedBy = person
    actor = { kind: 'person', personId: person }
  }

  let parsed: unknown
  try {
    parsed = raw ? JSON.parse(raw) : {}
  } catch {
    json(res, 400, { error: 'invalid_snapshot' })
    return
  }
  const snapshot = parseFinanceSnapshot(parsed)
  if (!snapshot) {
    json(res, 400, { error: 'invalid_snapshot' })
    return
  }
  const saved = await saveFinance(db, snapshot, updatedBy)
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action: 'update',
    entityType: 'finance_snapshot',
    entityId: saved.month,
    moduleSlot: 'finance',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    after: { month: saved.month, updatedBy },
    summary: `Updated the ${saved.monthLabel} money snapshot`,
  })
  json(res, 200, saved)
}
