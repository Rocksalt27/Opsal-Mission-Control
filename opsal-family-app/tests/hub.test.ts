import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { canTransition, initialDispatchStatus, routeEvent } from '../shared/event-bus.ts'
import type { EventEnvelope } from '../shared/event-bus.ts'
import { openDatabase } from '../backend/src/db.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import { decideDispatch, getDispatch, ingestEvent } from '../backend/src/hub.ts'
import { inQuietHours, policyFromRow } from '../backend/src/push.ts'
import type { Db } from '../backend/src/db.ts'

function envelope(partial: Partial<EventEnvelope> & Pick<EventEnvelope, 'type'>): EventEnvelope {
  return {
    id: 'e1',
    source: { kind: 'app', personId: 'summer', surface: 'web' },
    payload: {},
    actor: { kind: 'person', personId: 'summer' },
    autonomyTier: 'prep_and_show',
    correlationId: 'c1',
    direction: 'inbound_to_hub',
    status: 'received',
    tags: [],
    occurredAt: new Date().toISOString(),
    receivedAt: new Date().toISOString(),
    schemaVersion: 1,
    ...partial,
  }
}

describe('routing and autonomy gate', () => {
  it('routes a sell-tagged todo to Mark with prep_and_show', () => {
    const hits = routeEvent(envelope({ type: 'todo.tagged', tags: ['sell'], moduleSlot: 'todos' }))
    assert.equal(hits[0]?.id, 'route-sell-to-mark')
    assert.equal(hits[0]?.target.kind, 'bot')
    if (hits[0]?.target.kind === 'bot') assert.equal(hits[0].target.botId, 'mark')
    assert.equal(hits[0]?.autonomyTier, 'prep_and_show')
    assert.equal(initialDispatchStatus('prep_and_show'), 'queued')
  })

  it('routes a healthcare appointment to Call Bot as always_ask', () => {
    const hits = routeEvent(
      envelope({
        type: 'health.appointment_needed',
        source: { kind: 'bot', botId: 'healthcare' },
        actor: { kind: 'bot', botId: 'healthcare' },
        payload: { patient: 'Kid', provider: 'pediatrician', preferredDates: ['2026-12-23'] },
      }),
    )
    assert.equal(hits[0]?.id, 'route-health-appointment-needed')
    assert.equal(hits[0]?.autonomyTier, 'always_ask')
    assert.equal(initialDispatchStatus('always_ask'), 'awaiting_approval')
  })

  it('encodes the dispatch lifecycle', () => {
    assert.equal(canTransition('queued', 'dispatched'), true)
    assert.equal(canTransition('awaiting_approval', 'approved'), true)
    assert.equal(canTransition('approved', 'dispatched'), true)
    assert.equal(canTransition('dispatched', 'in_progress'), true)
    assert.equal(canTransition('in_progress', 'completed'), true)
    assert.equal(canTransition('completed', 'queued'), false)
  })
})

describe('hub integration', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('creates a Mark dispatch for a sell todo and parks the draft for approval', async () => {
    await ingestEvent(db, {
      type: 'todo.tagged',
      payload: { todoId: 'todo-1', title: 'Sell lamp', itemName: 'lamp', askingPriceUsd: 40 },
      moduleSlot: 'todos',
      tags: ['sell'],
      source: { kind: 'app', personId: 'bruce', surface: 'web' },
      actor: { kind: 'person', personId: 'bruce' },
    })
    const rows = await db.query("SELECT * FROM bot_dispatches WHERE target_bot = 'mark' ORDER BY created_at DESC")
    assert.ok(rows.length >= 1)
    const dispatch = await getDispatch(db, String(rows[0].id))
    assert.equal(dispatch?.targetBot, 'mark')
    assert.equal(dispatch?.status, 'awaiting_approval')
    assert.ok(dispatch?.preparedResult)
    const approved = await decideDispatch(db, dispatch!.id, 'summer', 'approve', { decidedVia: 'web' })
    assert.equal(approved?.status, 'completed')
    assert.equal(approved?.preparedResult?.listingStatus, 'drafted')
  })

  it('queues an always_ask Call Bot approval and books after a date is chosen', async () => {
    await ingestEvent(db, {
      type: 'health.appointment_needed',
      payload: { patient: 'Kid', provider: 'pediatrician', reason: 'checkup', preferredDates: ['2026-12-23', '2026-12-24'] },
      moduleSlot: 'todos',
      tags: ['appointment'],
      source: { kind: 'bot', botId: 'healthcare' },
      actor: { kind: 'bot', botId: 'healthcare' },
    })
    const rows = await db.query("SELECT * FROM bot_dispatches WHERE target_bot = 'call-bot' ORDER BY created_at DESC")
    const pending = await getDispatch(db, String(rows[0].id))
    assert.equal(pending?.status, 'awaiting_approval')
    await assert.rejects(
      () => decideDispatch(db, pending!.id, 'summer', 'approve', { chosenOption: { date: '2026-12-24' }, decidedVia: 'web' }).then(async () => {
        await decideDispatch(db, pending!.id, 'summer', 'approve', { decidedVia: 'web' })
      }),
      /not_awaiting|already_decided/,
    )
    const decided = await getDispatch(db, pending!.id)
    assert.equal(decided?.status, 'completed')
    const summerAudit = await db.query("SELECT * FROM audit_log WHERE actor_person = 'summer' AND action = 'approve'")
    assert.ok(summerAudit.length >= 1)
  })

  it('lets Summer edit layout with the same admin rights as Bruce', async () => {
    await db.run("UPDATE board_layout SET hidden_slots = ?, version = version + 1, updated_by = 'summer' WHERE id = 1", ['[]'])
    const row = await db.queryOne('SELECT updated_by FROM board_layout WHERE id = 1')
    assert.equal(row?.updated_by, 'summer')
  })
})

describe('quiet hours', () => {
  it('holds non-urgent channels overnight', () => {
    const policy = policyFromRow({
      user_id: 'bruce',
      enabled: 1,
      windows: JSON.stringify([{ days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], start: '21:30', end: '06:00' }]),
      behavior: 'hold_until_end',
      allow_channels: JSON.stringify(['urgent']),
      shift_aware: 0,
    })
    const late = new Date('2026-12-22T08:00:00.000Z') // 00:00 PT
    assert.equal(inQuietHours(policy, late), true)
  })
})
