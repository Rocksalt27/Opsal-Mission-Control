import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  EXAMPLE_FREEDOM_SNAPSHOT,
  freedomPicture,
  type FreedomPicture,
  type FreedomSnapshot,
  type FreedomSource,
} from '../../shared/freedom.ts'
import { writeAudit, personActor } from './audit.ts'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { actorLabel, authorizeModuleActor, parseJsonBody, readModuleBody, type ModuleActor } from './module-auth.ts'
import { nowIso, parseJson } from './util.ts'

const BOT_WRITERS = new Set(['ramit-bot', 'chief-bot', 'summer-boss-bot'])

function finite(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return null
}

function money(value: unknown, fallback: number): number {
  const next = finite(value)
  return next == null || next < 0 ? fallback : next
}

function sourceOf(value: unknown, fallback: FreedomSource): FreedomSource {
  return value === 'ramit_sync' || value === 'example' ? value : fallback
}

export function parseFreedomSnapshot(input: unknown, current: FreedomSnapshot = EXAMPLE_FREEDOM_SNAPSHOT): FreedomSnapshot | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const row = input as Record<string, unknown>
  const retirementAge = finite(row.retirementAge) ?? current.retirementAge
  const yearsRemaining = finite(row.yearsRemaining) ?? current.yearsRemaining
  const currentYear = finite(row.currentYear) ?? current.currentYear
  const drawdownShare = finite(row.drawdownShare) ?? current.drawdownShare
  if (retirementAge <= 0 || yearsRemaining < 0 || currentYear < 2000 || drawdownShare < 0) return null
  return {
    source: sourceOf(row.source, current.source),
    asOf: typeof row.asOf === 'string' && row.asOf.trim() ? row.asOf.trim().slice(0, 32) : current.asOf,
    investmentsAndAssetsUsd: money(row.investmentsAndAssetsUsd, current.investmentsAndAssetsUsd),
    pensionCapitalEquivalentUsd: money(row.pensionCapitalEquivalentUsd, current.pensionCapitalEquivalentUsd),
    coastFiTargetUsd: money(row.coastFiTargetUsd, current.coastFiTargetUsd),
    fullFiTargetUsd: money(row.fullFiTargetUsd, current.fullFiTargetUsd),
    tenYearTargetUsd: money(row.tenYearTargetUsd, current.tenYearTargetUsd),
    retirementAge,
    yearsRemaining,
    spouseAlreadyRetired: typeof row.spouseAlreadyRetired === 'boolean' ? row.spouseAlreadyRetired : current.spouseAlreadyRetired,
    currentYear,
    yearlyTargetUsd: money(row.yearlyTargetUsd, current.yearlyTargetUsd),
    drawdownShare: Math.min(1, drawdownShare),
    notes: typeof row.notes === 'string' ? row.notes.trim().slice(0, 280) : current.notes,
    updatedAt: current.updatedAt,
    updatedBy: current.updatedBy,
  }
}

export async function ensureFreedom(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS freedom_snapshots (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
  `)
  const existing = await db.queryOne('SELECT id FROM freedom_snapshots WHERE id = ?', ['current'])
  if (!existing) {
    await db.run('INSERT INTO freedom_snapshots (id, payload, updated_at, updated_by) VALUES (?, ?, ?, ?)', [
      'current',
      jsonParam(db, EXAMPLE_FREEDOM_SNAPSHOT),
      EXAMPLE_FREEDOM_SNAPSHOT.updatedAt,
      EXAMPLE_FREEDOM_SNAPSHOT.updatedBy,
    ])
  }
}

export async function readFreedom(db: Db): Promise<FreedomPicture> {
  await ensureFreedom(db)
  const row = await db.queryOne('SELECT payload FROM freedom_snapshots WHERE id = ?', ['current'])
  const snapshot = parseFreedomSnapshot(parseJson(row?.payload, EXAMPLE_FREEDOM_SNAPSHOT), EXAMPLE_FREEDOM_SNAPSHOT) ?? EXAMPLE_FREEDOM_SNAPSHOT
  return freedomPicture(snapshot)
}

export async function saveFreedom(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<FreedomPicture> {
  const current = await readFreedom(db)
  const merged = parseFreedomSnapshot({ ...current, ...input }, current)
  if (!merged) throw new Error('invalid_snapshot')
  const nextSource: FreedomSource =
    actor.kind === 'bot' && actor.botId === 'ramit-bot'
      ? 'ramit_sync'
      : input.source === 'ramit_sync' || input.markLive === true
        ? 'ramit_sync'
        : merged.source
  const saved: FreedomSnapshot = {
    ...merged,
    source: nextSource,
    notes:
      nextSource === 'example'
        ? merged.notes || EXAMPLE_FREEDOM_SNAPSHOT.notes
        : merged.notes === EXAMPLE_FREEDOM_SNAPSHOT.notes
          ? 'Live Ramit Bot sync.'
          : merged.notes,
    updatedAt: nowIso(),
    updatedBy: actorLabel(actor),
  }
  await db.run('UPDATE freedom_snapshots SET payload = ?, updated_at = ?, updated_by = ? WHERE id = ?', [
    jsonParam(db, saved),
    saved.updatedAt,
    saved.updatedBy,
    'current',
  ])
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action: 'update',
    entityType: 'freedom_snapshot',
    entityId: 'current',
    moduleSlot: 'retirement',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    after: { source: saved.source, updatedBy: saved.updatedBy },
    summary: `${actorLabel(actor)} updated the Freedom tile`,
  })
  return freedomPicture(saved)
}

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

export async function handleFreedom(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  await ensureFreedom(db)
  const url = pathOf(req).replace(/^\/api\/v1/, '/api')
  const method = req.method || 'GET'
  const raw = method === 'GET' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS)
  if (!actor) return

  if ((url === '/api/freedom' || url === '/api/retirement') && method === 'GET') {
    json(res, 200, await readFreedom(db))
    return
  }
  if ((url === '/api/freedom/drawdown' || url === '/api/retirement/drawdown') && method === 'GET') {
    const state = await readFreedom(db)
    json(res, 200, {
      aheadOfYearlyTarget: state.aheadOfYearlyTarget,
      surplusUsd: state.surplusUsd,
      drawdownAvailableUsd: state.drawdownAvailableUsd,
      exampleLabel: state.exampleLabel,
      tripsSlot: 'vacation',
    })
    return
  }
  if ((url === '/api/freedom' || url === '/api/retirement') && (method === 'PUT' || method === 'PATCH' || method === 'POST')) {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    try {
      json(res, 200, await saveFreedom(db, actor, body))
    } catch {
      json(res, 400, { error: 'invalid_snapshot' })
    }
    return
  }

  json(res, 404, { error: 'not_found' })
}
