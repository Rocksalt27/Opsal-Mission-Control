import type { Actor, PersonId } from '../../shared/auth-roles.ts'
import type {
  ApprovalPolicy,
  AutonomyTier,
  BotResultReport,
  DispatchStatus,
  EventEnvelope,
  EventSource,
} from '../../shared/event-bus.ts'
import { canTransition, initialDispatchStatus, routeEvent } from '../../shared/event-bus.ts'
import type { ModuleSlotId } from '../../shared/module-registry.ts'
import { writeAudit } from './audit.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { dispatchPush } from './push.ts'
import { dispatchFromRow, eventFromRow, ruleFromRow } from './rows.ts'
import { hmacHex, nowIso, parseJson, safeEqual, uuid } from './util.ts'

export interface IngestInput {
  type: string
  payload: Record<string, unknown>
  moduleSlot?: ModuleSlotId
  tags?: string[]
  autonomyTier?: AutonomyTier
  correlationId?: string
  causationId?: string
  chainDepth?: number
  idempotencyKey?: string
  occurredAt?: string
  source: EventSource
  actor: Actor
  direction?: EventEnvelope['direction']
}

async function loadRules(db: Db) {
  const rows = await db.query('SELECT * FROM routing_rules')
  return rows.map(ruleFromRow)
}

async function transition(
  db: Db,
  dispatchId: string,
  to: DispatchStatus,
  actor: Actor,
  note?: string,
): Promise<void> {
  const row = await db.queryOne('SELECT * FROM bot_dispatches WHERE id = ?', [dispatchId])
  if (!row) throw new Error('dispatch_not_found')
  const from = String(row.status) as DispatchStatus
  if (from !== to && !canTransition(from, to) && !(from === 'queued' && to === 'awaiting_approval')) {
    throw new Error(`illegal_transition:${from}->${to}`)
  }
  const at = nowIso()
  await db.run('UPDATE bot_dispatches SET status = ?, updated_at = ?, dispatched_at = COALESCE(dispatched_at, ?), completed_at = CASE WHEN ? IN (\'completed\', \'failed\', \'rejected\', \'cancelled\', \'expired\') THEN ? ELSE completed_at END WHERE id = ?', [
    to,
    at,
    to === 'dispatched' ? at : null,
    to,
    at,
    dispatchId,
  ])
  await db.run(
    `INSERT INTO dispatch_status_history (dispatch_id, from_status, to_status, actor_kind, actor_person, actor_bot, note, at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      dispatchId,
      from,
      to,
      actor.kind,
      actor.kind === 'person' ? actor.personId : null,
      actor.kind === 'bot' ? actor.botId : null,
      note ?? null,
      at,
    ],
  )
}

export async function getDispatch(db: Db, id: string) {
  const row = await db.queryOne('SELECT * FROM bot_dispatches WHERE id = ?', [id])
  if (!row) return null
  const history = await db.query('SELECT * FROM dispatch_status_history WHERE dispatch_id = ? ORDER BY id ASC', [id])
  const approvals = await db.query('SELECT * FROM dispatch_approvals WHERE dispatch_id = ? ORDER BY decided_at ASC', [id])
  return dispatchFromRow(row, history, approvals)
}

async function applyBoardUpdates(db: Db, botId: string, updates: BotResultReport['boardUpdates'], actor: Actor): Promise<void> {
  if (!updates?.length) return
  const bot = await db.queryOne('SELECT writable_slots FROM bot_sources WHERE id = ?', [botId])
  const writable = bot ? (typeof bot.writable_slots === 'string' ? JSON.parse(String(bot.writable_slots)) : bot.writable_slots) : []
  const allowed = Array.isArray(writable) ? writable.map(String) : []
  for (const update of updates) {
    if (!allowed.includes(update.moduleSlot) && botId !== 'mark' && botId !== 'call-bot') continue
    const at = nowIso()
    if (update.operation === 'create') {
      const id = uuid()
      await db.run(
        `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_bot, updated_by_kind, updated_by_bot, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'bot', ?, 'bot', ?, ?, ?)`,
        [
          id,
          update.moduleSlot,
          String(update.fields.kind ?? 'item'),
          String(update.fields.title ?? 'Bot update'),
          String(update.fields.status ?? 'open'),
          db.dialect === 'sqlite' ? jsonParam(db, update.fields.tags ?? []) : `{${((update.fields.tags as string[]) ?? []).join(',')}}`,
          jsonParam(db, update.fields),
          (update.fields.ownerId as string) ?? null,
          botId,
          botId,
          at,
          at,
        ],
      )
      await writeAudit(db, {
        actor,
        action: 'create',
        entityType: 'module_item',
        entityId: id,
        moduleSlot: update.moduleSlot,
        via: 'bot_hub',
        after: update.fields,
        summary: `${botId} created a board item`,
      })
      continue
    }
    if (!update.itemId) continue
    const item = await db.queryOne('SELECT * FROM module_items WHERE id = ? AND deleted_at IS NULL', [update.itemId])
    if (!item) continue
    const data = { ...parseJson<Record<string, unknown>>(item.data, {}), ...update.fields }
    const status = update.operation === 'complete' ? 'done' : String(update.fields.status ?? item.status)
    const title = String(update.fields.title ?? item.title)
    await db.run(
      'UPDATE module_items SET title = ?, status = ?, data = ?, version = version + 1, updated_by_kind = ?, updated_by_bot = ?, updated_at = ? WHERE id = ?',
      [title, status, jsonParam(db, data), 'bot', botId, at, update.itemId],
    )
    await writeAudit(db, {
      actor,
      action: update.operation === 'complete' ? 'complete' : 'update',
      entityType: 'module_item',
      entityId: update.itemId,
      moduleSlot: update.moduleSlot,
      via: 'bot_hub',
      before: item,
      after: { title, status, data },
      summary: `${botId} updated a board item`,
    })
  }
}

async function simulateBot(db: Db, dispatchId: string): Promise<void> {
  const dispatch = await getDispatch(db, dispatchId)
  if (!dispatch) return
  if (dispatch.targetBot === 'mark' && dispatch.autonomyTier === 'prep_and_show' && dispatch.status === 'dispatched' && !dispatch.preparedResult) {
    const itemName = String(dispatch.instruction.itemName ?? dispatch.instruction.title ?? 'item')
    const price = dispatch.instruction.askingPriceUsd ?? 275
    await reportBotResult(db, 'mark', {
      dispatchId,
      botId: 'mark',
      correlationId: dispatch.correlationId,
      status: 'in_progress',
      awaitingHumanReview: true,
      summary: `Mark drafted the ${itemName} listing`,
      result: {
        listingStatus: 'drafted',
        itemName,
        askingPriceUsd: price,
        draftTitle: `${itemName} — ready for Marketplace`,
        draftBody: `Family listing draft for ${itemName}. Asking $${price}. Posting waits for a yes.`,
      },
      boardUpdates: dispatch.instruction.todoId
        ? [
            {
              moduleSlot: 'todos',
              operation: 'append_status',
              itemId: String(dispatch.instruction.todoId),
              fields: { listingStatus: 'drafted', bot: 'mark', summary: `Mark drafted the ${itemName} listing` },
            },
          ]
        : [],
      reportedAt: nowIso(),
    })
    return
  }
  if (dispatch.targetBot === 'mark' && dispatch.status === 'dispatched' && dispatch.preparedResult) {
    const itemName = String(dispatch.instruction.itemName ?? dispatch.instruction.title ?? 'item')
    await ingestEvent(db, {
      type: 'listing.posted',
      payload: { todoId: dispatch.instruction.todoId, itemName, listingStatus: 'posted' },
      moduleSlot: 'todos',
      tags: ['sell'],
      source: { kind: 'bot', botId: 'mark' },
      actor: { kind: 'bot', botId: 'mark' },
      correlationId: dispatch.correlationId,
      direction: 'bot_result',
    })
    await reportBotResult(db, 'mark', {
      dispatchId,
      botId: 'mark',
      correlationId: dispatch.correlationId,
      status: 'completed',
      summary: `Mark posted the ${itemName} listing`,
      result: { listingStatus: 'posted', itemName },
      boardUpdates: dispatch.instruction.todoId
        ? [
            {
              moduleSlot: 'todos',
              operation: 'update',
              itemId: String(dispatch.instruction.todoId),
              fields: { listingStatus: 'posted', status: 'open', summary: `Posted: ${itemName}` },
            },
          ]
        : [],
      reportedAt: nowIso(),
    })
    return
  }
  if (dispatch.targetBot === 'call-bot' && dispatch.status === 'dispatched') {
    const chosen = (dispatch.instruction.chosenOption ?? {}) as Record<string, unknown>
    const preferred = Array.isArray(dispatch.instruction.preferredDates) ? dispatch.instruction.preferredDates : []
    const date = String(chosen.date ?? chosen.appointmentAt ?? preferred[0] ?? '')
    await reportBotResult(db, 'call-bot', {
      dispatchId,
      botId: 'call-bot',
      correlationId: dispatch.correlationId,
      status: 'in_progress',
      summary: 'Call Bot is calling the office',
      reportedAt: nowIso(),
    })
    await ingestEvent(db, {
      type: 'appointment.booked',
      payload: {
        patient: dispatch.instruction.patient,
        provider: dispatch.instruction.provider,
        appointmentAt: date,
        confirmationNumber: 'FAM-1001',
      },
      moduleSlot: 'todos',
      source: { kind: 'bot', botId: 'call-bot' },
      actor: { kind: 'bot', botId: 'call-bot' },
      correlationId: dispatch.correlationId,
      direction: 'bot_result',
    })
    await reportBotResult(db, 'call-bot', {
      dispatchId,
      botId: 'call-bot',
      correlationId: dispatch.correlationId,
      status: 'completed',
      summary: `Appointment booked for ${date}`,
      result: { appointmentAt: date, confirmationNumber: 'FAM-1001' },
      boardUpdates: [
        {
          moduleSlot: 'todos',
          operation: 'create',
          fields: {
            kind: 'todo',
            title: `Appointment: ${dispatch.instruction.patient ?? 'family'} with ${dispatch.instruction.provider ?? 'provider'}`,
            status: 'done',
            tags: ['appointment'],
            appointmentAt: date,
            confirmationNumber: 'FAM-1001',
          },
        },
      ],
      reportedAt: nowIso(),
    })
  }
}

async function maybeDispatch(db: Db, dispatchId: string): Promise<void> {
  const dispatch = await getDispatch(db, dispatchId)
  if (!dispatch || dispatch.status !== 'queued') return
  await transition(db, dispatchId, 'dispatched', { kind: 'system', component: 'bot-hub' }, 'Dispatched to bot')
  await db.run('UPDATE bot_dispatches SET attempts = attempts + 1 WHERE id = ?', [dispatchId])
  const bot = await db.queryOne('SELECT webhook_url FROM bot_sources WHERE id = ?', [dispatch.targetBot])
  if (bot?.webhook_url) {
    try {
      await fetch(String(bot.webhook_url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dispatchId, instruction: dispatch.instruction, targetBot: dispatch.targetBot }),
      })
    } catch (error) {
      await transition(db, dispatchId, 'failed', { kind: 'system', component: 'bot-hub' }, error instanceof Error ? error.message : 'dispatch_failed')
    }
    return
  }
  await simulateBot(db, dispatchId)
}

export async function ingestEvent(db: Db, input: IngestInput): Promise<EventEnvelope> {
  const at = nowIso()
  const id = uuid()
  const correlationId = input.correlationId ?? uuid()
  const tags = input.tags ?? []
  await db.run(
    `INSERT INTO bus_events (id, type, direction, status, source_kind, source_person, source_bot, source_surface, module_slot, payload, tags, actor_kind, actor_person, actor_bot, autonomy_tier, correlation_id, causation_id, idempotency_key, occurred_at, received_at, schema_version)
     VALUES (?, ?, ?, 'received', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      id,
      input.type,
      input.direction ?? 'inbound_to_hub',
      input.source.kind,
      input.source.kind === 'app' ? input.source.personId : null,
      input.source.kind === 'bot' ? input.source.botId : null,
      input.source.kind === 'app' ? input.source.surface : null,
      input.moduleSlot ?? null,
      jsonParam(db, input.payload),
      db.dialect === 'sqlite' ? jsonParam(db, tags) : `{${tags.join(',')}}`,
      input.actor.kind,
      input.actor.kind === 'person' ? input.actor.personId : null,
      input.actor.kind === 'bot' ? input.actor.botId : null,
      input.autonomyTier ?? 'prep_and_show',
      correlationId,
      input.causationId ?? null,
      input.idempotencyKey ?? null,
      input.occurredAt ?? at,
      at,
    ],
  )

  const event = eventFromRow((await db.queryOne('SELECT * FROM bus_events WHERE id = ?', [id]))!)
  const rules = await loadRules(db)
  const hits = routeEvent(event, rules)
  if (hits.length === 0) {
    await db.run("UPDATE bus_events SET status = 'unrouted' WHERE id = ?", [id])
    event.status = 'unrouted'
    return event
  }

  await db.run("UPDATE bus_events SET status = 'routed' WHERE id = ?", [id])
  event.status = 'routed'

  for (const rule of hits) {
    if (rule.target.kind === 'brief_collector') {
      await db.run("UPDATE bus_events SET status = 'processed' WHERE id = ?", [id])
      continue
    }
    if (rule.target.kind === 'board') {
      const notify = rule.target.notify === 'both' ? (['bruce', 'summer'] as PersonId[]) : rule.target.notify
      await applyBoardUpdates(
        db,
        event.source.kind === 'bot' ? event.source.botId : 'chief-bot',
        [
          {
            moduleSlot: (event.moduleSlot ?? 'todos') as ModuleSlotId,
            operation: 'append_status',
            itemId: typeof event.payload.todoId === 'string' ? event.payload.todoId : undefined,
            fields: { ...event.payload, summary: String(event.payload.summary ?? event.type) },
          },
        ],
        event.actor,
      )
      await dispatchPush(db, notify, {
        channel: 'bot_updates',
        priority: 'normal',
        title: 'Board update',
        body: String(event.payload.summary ?? event.type),
        deepLink: `opsalfamily://module/${event.moduleSlot ?? 'todos'}`,
        moduleSlot: event.moduleSlot,
        correlationId,
        sourceBot: event.source.kind === 'bot' ? event.source.botId : undefined,
      })
      continue
    }

    const chainDepth = input.chainDepth ?? 0
    if (chainDepth > (rule.maxChainDepth ?? 3)) {
      await dispatchPush(db, ['bruce', 'summer'], {
        channel: 'urgent',
        priority: 'urgent',
        title: 'Bot chain stopped',
        body: 'A bot-to-bot handoff hit the chain limit.',
        deepLink: 'opsalfamily://board',
        correlationId,
      })
      continue
    }

    const dispatchId = uuid()
    const status = initialDispatchStatus(rule.autonomyTier)
    await db.run(
      `INSERT INTO bot_dispatches (id, event_id, correlation_id, routing_rule_id, target_bot, chain_depth, autonomy_tier, approval_policy, status, instruction, attempts, created_at, updated_at, approval_expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      [
        dispatchId,
        id,
        correlationId,
        rule.id,
        rule.target.botId,
        chainDepth,
        rule.autonomyTier,
        rule.approvalPolicy ?? 'either_admin',
        status,
        jsonParam(db, { ...event.payload, tags, eventType: event.type, todoId: event.payload.todoId, title: event.payload.title, itemName: event.payload.itemName ?? event.payload.title }),
        at,
        at,
        new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
      ],
    )
    await db.run(
      `INSERT INTO dispatch_status_history (dispatch_id, from_status, to_status, actor_kind, actor_person, actor_bot, note, at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?)`,
      [
        dispatchId,
        status,
        input.actor.kind,
        input.actor.kind === 'person' ? input.actor.personId : null,
        input.actor.kind === 'bot' ? input.actor.botId : null,
        `Routed by ${rule.id}`,
        at,
      ],
    )
    await writeAudit(db, {
      actor: input.actor,
      action: 'dispatch',
      entityType: 'bot_dispatch',
      entityId: dispatchId,
      moduleSlot: input.moduleSlot,
      via: 'bot_hub',
      after: { rule: rule.id, target: rule.target.botId, status },
      summary: `Routed ${event.type} to ${rule.target.botId}`,
    })

    if (status === 'awaiting_approval') {
      await dispatchPush(db, ['bruce', 'summer'], {
        channel: 'approvals',
        priority: 'urgent',
        title: 'Approval needed',
        body: `${rule.target.botId} is waiting for a yes before acting`,
        deepLink: `opsalfamily://approval/${dispatchId}`,
        correlationId,
        sourceBot: rule.target.botId,
      })
    } else {
      await maybeDispatch(db, dispatchId)
    }
  }

  return eventFromRow((await db.queryOne('SELECT * FROM bus_events WHERE id = ?', [id]))!)
}

export async function reportBotResult(db: Db, botId: string, report: BotResultReport): Promise<void> {
  const dispatch = await getDispatch(db, report.dispatchId)
  if (!dispatch) throw new Error('dispatch_not_found')
  if (dispatch.targetBot !== botId) throw new Error('wrong_bot')

  if (report.status === 'in_progress' && dispatch.status === 'dispatched') {
    await transition(db, dispatch.id, 'in_progress', { kind: 'bot', botId }, report.summary)
  } else if (report.status === 'in_progress' && dispatch.status === 'in_progress') {
    await transition(db, dispatch.id, 'in_progress', { kind: 'bot', botId }, report.summary)
  }

  if (report.awaitingHumanReview) {
    if (dispatch.status === 'dispatched') {
      await transition(db, dispatch.id, 'in_progress', { kind: 'bot', botId }, report.summary)
    }
    await db.run('UPDATE bot_dispatches SET prepared_result = ?, result = ?, updated_at = ? WHERE id = ?', [
      jsonParam(db, report.result ?? { summary: report.summary }),
      jsonParam(db, report.result ?? {}),
      nowIso(),
      dispatch.id,
    ])
    const current = await getDispatch(db, dispatch.id)
    if (current && current.status === 'in_progress') {
      await transition(db, dispatch.id, 'awaiting_approval', { kind: 'bot', botId }, 'Prepared result needs review')
    } else if (current && current.status === 'queued') {
      await transition(db, dispatch.id, 'awaiting_approval', { kind: 'bot', botId }, 'Prepared result needs review')
    } else if (current && current.status === 'dispatched') {
      await db.run("UPDATE bot_dispatches SET status = 'awaiting_approval', updated_at = ? WHERE id = ?", [nowIso(), dispatch.id])
    }
    await applyBoardUpdates(db, botId, report.boardUpdates, { kind: 'bot', botId })
    await dispatchPush(db, ['bruce', 'summer'], {
      channel: 'approvals',
      priority: 'urgent',
      title: 'Review a prepared bot result',
      body: report.summary,
      deepLink: `opsalfamily://approval/${dispatch.id}`,
      correlationId: dispatch.correlationId,
      sourceBot: botId,
    })
    return
  }

  if (report.status === 'completed' || report.status === 'failed') {
    const current = await getDispatch(db, dispatch.id)
    if (current && current.status === 'dispatched') {
      await transition(db, dispatch.id, 'in_progress', { kind: 'bot', botId }, report.summary)
    }
    const latest = await getDispatch(db, dispatch.id)
    if (latest && (latest.status === 'in_progress' || latest.status === 'dispatched')) {
      await transition(db, dispatch.id, report.status, { kind: 'bot', botId }, report.summary)
    }
    await db.run('UPDATE bot_dispatches SET result = ?, last_error = ?, updated_at = ? WHERE id = ?', [
      jsonParam(db, report.result ?? {}),
      report.status === 'failed' ? report.summary : null,
      nowIso(),
      dispatch.id,
    ])
    if (report.status === 'completed') {
      await applyBoardUpdates(db, botId, report.boardUpdates, { kind: 'bot', botId })
    }
    await dispatchPush(db, ['bruce', 'summer'], {
      channel: 'bot_updates',
      priority: 'normal',
      title: `${botId} update`,
      body: report.summary,
      deepLink: `opsalfamily://dispatch/${dispatch.id}`,
      correlationId: dispatch.correlationId,
      sourceBot: botId,
    })
  }

  if (report.followUpEvent) {
    await ingestEvent(db, {
      type: report.followUpEvent.type,
      payload: report.followUpEvent.payload,
      moduleSlot: report.followUpEvent.moduleSlot,
      tags: report.followUpEvent.tags,
      source: { kind: 'bot', botId },
      actor: { kind: 'bot', botId },
      correlationId: dispatch.correlationId,
      causationId: dispatch.eventId,
      chainDepth: dispatch.chainDepth + 1,
      direction: 'bot_result',
    })
  }
}

function policyAllows(policy: ApprovalPolicy | undefined, person: PersonId, actorPerson?: PersonId): boolean {
  const rule = policy ?? 'either_admin'
  if (rule === 'either_admin' || rule === 'both_admins') return true
  if (rule === 'bruce_only') return person === 'bruce'
  if (rule === 'summer_only') return person === 'summer'
  if (rule === 'affected_person') return !actorPerson || actorPerson === person
  return true
}

export async function decideDispatch(
  db: Db,
  dispatchId: string,
  person: PersonId,
  decision: 'approve' | 'reject' | 'request_changes',
  opts: { note?: string; decidedVia?: string; chosenOption?: Record<string, unknown> } = {},
) {
  const dispatch = await getDispatch(db, dispatchId)
  if (!dispatch) throw Object.assign(new Error('not_found'), { status: 404 })
  if (dispatch.status !== 'awaiting_approval') throw Object.assign(new Error('not_awaiting'), { status: 409 })
  if (!policyAllows(dispatch.approvalPolicy, person)) throw Object.assign(new Error('forbidden'), { status: 403 })
  if (dispatch.approvals.some((approval) => approval.decidedBy === person)) {
    throw Object.assign(new Error('already_decided'), { status: 409 })
  }

  if (decision === 'approve' && (dispatch.instruction.kind === 'sale_listing' || dispatch.preparedResult?.requiresPricePickup === true)) {
    const { saleApprovalReady } = await import('./buysell.ts')
    const ready = saleApprovalReady(opts.chosenOption, dispatch.preparedResult)
    if (!ready) throw Object.assign(new Error('price_pickup_required'), { status: 400 })
    opts = { ...opts, chosenOption: { ...(opts.chosenOption ?? {}), ...ready } }
  }

  await db.run(
    `INSERT INTO dispatch_approvals (id, dispatch_id, decided_by, decision, note, decided_via, chosen_option, decided_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), dispatchId, person, decision, opts.note ?? null, opts.decidedVia ?? 'web', opts.chosenOption ? jsonParam(db, opts.chosenOption) : null, nowIso()],
  )

  if (decision === 'reject' || decision === 'request_changes') {
    if (dispatch.instruction.kind === 'sale_listing' || dispatch.instruction.kind === 'purchase') {
      const { applySaleDecision } = await import('./buysell.ts')
      await applySaleDecision(db, dispatchId, decision, opts.chosenOption)
    }
    await transition(db, dispatchId, 'rejected', { kind: 'person', personId: person }, opts.note ?? decision)
    await writeAudit(db, {
      actor: { kind: 'person', personId: person },
      action: 'reject',
      entityType: 'bot_dispatch',
      entityId: dispatchId,
      via: 'web',
      summary: `${person} rejected a bot dispatch`,
    })
    return getDispatch(db, dispatchId)
  }

  await writeAudit(db, {
    actor: { kind: 'person', personId: person },
    action: 'approve',
    entityType: 'bot_dispatch',
    entityId: dispatchId,
    via: 'web',
    summary: `${person} approved a bot dispatch`,
  })

  if (dispatch.approvalPolicy === 'both_admins') {
    const approvers = new Set(
      [...dispatch.approvals.filter((approval) => approval.decision === 'approve').map((approval) => approval.decidedBy), person],
    )
    if (!approvers.has('bruce') || !approvers.has('summer')) {
      return getDispatch(db, dispatchId)
    }
  }

  await transition(db, dispatchId, 'approved', { kind: 'person', personId: person }, opts.note ?? 'approved')
  if (opts.chosenOption) {
    const instruction = { ...dispatch.instruction, chosenOption: opts.chosenOption }
    await db.run('UPDATE bot_dispatches SET instruction = ? WHERE id = ?', [jsonParam(db, instruction), dispatchId])
  }

  if (dispatch.instruction.kind === 'sale_listing' || dispatch.instruction.kind === 'purchase') {
    const { applySaleDecision } = await import('./buysell.ts')
    await applySaleDecision(db, dispatchId, 'approve', opts.chosenOption)
    await transition(db, dispatchId, 'dispatched', { kind: 'system', component: 'bot-hub' }, 'Approved Buy & Sell action')
    await transition(db, dispatchId, 'in_progress', { kind: 'bot', botId: 'mark' }, 'MarkBot publishing')
    await transition(db, dispatchId, 'completed', { kind: 'bot', botId: 'mark' }, 'Buy & Sell approval completed')
    return getDispatch(db, dispatchId)
  }

  if (dispatch.autonomyTier === 'prep_and_show' && dispatch.preparedResult) {
    await transition(db, dispatchId, 'dispatched', { kind: 'system', component: 'bot-hub' }, 'Approved prepared result')
    await simulateBot(db, dispatchId)
  } else {
    await transition(db, dispatchId, 'dispatched', { kind: 'system', component: 'bot-hub' }, 'Approved; dispatching')
    await simulateBot(db, dispatchId)
  }
  return getDispatch(db, dispatchId)
}

export async function verifyBotRequest(
  db: Db,
  headers: IncomingHeaders,
  rawBody: string,
): Promise<{ botId: string } | { error: string; status: number }> {
  const botId = headers['x-opsal-bot-id']
  const timestamp = headers['x-opsal-timestamp']
  const signature = headers['x-opsal-signature']
  const idem = headers['x-opsal-idempotency-key']
  if (!botId || !timestamp || !signature || !idem) return { error: 'missing_headers', status: 401 }
  const ts = Number(timestamp)
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return { error: 'stale_timestamp', status: 401 }
  const cred = await db.queryOne('SELECT secret FROM bot_credentials WHERE bot_id = ?', [botId])
  if (!cred) return { error: 'unknown_bot', status: 401 }
  const expected = hmacHex(String(cred.secret), `${timestamp}.${rawBody}`)
  if (!safeEqual(expected, signature)) return { error: 'bad_signature', status: 401 }
  const seen = await db.queryOne('SELECT bot_id FROM bot_webhook_receipts WHERE bot_id = ? AND idempotency_key = ?', [botId, idem])
  if (seen) return { error: 'duplicate', status: 409 }
  await db.run('INSERT INTO bot_webhook_receipts (bot_id, idempotency_key, received_at) VALUES (?, ?, ?)', [botId, idem, nowIso()])
  return { botId }
}

type IncomingHeaders = Record<string, string | undefined>
