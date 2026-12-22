import type { Actor, PersonId } from '../../shared/auth-roles.ts'
import type { BotDispatch, DispatchStatus, EventEnvelope, RoutingRule } from '../../shared/event-bus.ts'
import type { ModuleSlotId } from '../../shared/module-registry.ts'
import { asArray, parseJson } from './util.ts'

export function actorFromRow(row: Record<string, unknown>, prefix = 'actor'): Actor {
  const kind = String(row[`${prefix}_kind`] ?? row.updated_by_kind ?? 'system')
  if (kind === 'person') {
    return { kind: 'person', personId: String(row[`${prefix}_person`] ?? row.updated_by_person) as PersonId }
  }
  if (kind === 'bot') {
    return { kind: 'bot', botId: String(row[`${prefix}_bot`] ?? row.updated_by_bot ?? 'unknown') }
  }
  return { kind: 'system', component: 'bot-hub' }
}

export function eventFromRow(row: Record<string, unknown>): EventEnvelope {
  const sourceKind = String(row.source_kind)
  const source =
    sourceKind === 'bot'
      ? { kind: 'bot' as const, botId: String(row.source_bot) }
      : sourceKind === 'app'
        ? { kind: 'app' as const, personId: String(row.source_person) as PersonId, surface: (row.source_surface === 'android' ? 'android' : 'web') as 'android' | 'web' }
        : { kind: 'system' as const, component: 'bot-hub' as const }

  return {
    id: String(row.id),
    type: String(row.type),
    source,
    moduleSlot: row.module_slot ? (String(row.module_slot) as ModuleSlotId) : undefined,
    payload: parseJson<Record<string, unknown>>(row.payload, {}),
    actor: actorFromRow(row),
    autonomyTier: String(row.autonomy_tier) as EventEnvelope['autonomyTier'],
    correlationId: String(row.correlation_id),
    causationId: row.causation_id ? String(row.causation_id) : undefined,
    direction: String(row.direction) as EventEnvelope['direction'],
    status: String(row.status) as EventEnvelope['status'],
    tags: asArray(row.tags),
    idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : undefined,
    occurredAt: String(row.occurred_at),
    receivedAt: String(row.received_at),
    schemaVersion: 1,
  }
}

export function ruleFromRow(row: Record<string, unknown>): RoutingRule {
  const targetKind = String(row.target_kind)
  const notify = asArray(row.target_notify)
  return {
    id: String(row.id),
    name: String(row.name),
    enabled: row.enabled === true || row.enabled === 1,
    priority: Number(row.priority),
    match: parseJson(row.match, { eventTypes: [] }),
    target:
      targetKind === 'bot'
        ? { kind: 'bot', botId: String(row.target_bot) }
        : targetKind === 'brief_collector'
          ? { kind: 'brief_collector' }
          : { kind: 'board', notify: notify.length === 2 ? 'both' : (notify as PersonId[]) },
    autonomyTier: String(row.autonomy_tier) as RoutingRule['autonomyTier'],
    approvalPolicy: row.approval_policy ? (String(row.approval_policy) as RoutingRule['approvalPolicy']) : undefined,
    continueMatching: row.continue_matching === true || row.continue_matching === 1,
    maxChainDepth: Number(row.max_chain_depth ?? 3),
    notes: row.notes ? String(row.notes) : undefined,
    updatedBy: row.updated_by ? (String(row.updated_by) as PersonId) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  }
}

export function dispatchFromRow(
  row: Record<string, unknown>,
  history: Record<string, unknown>[] = [],
  approvals: Record<string, unknown>[] = [],
): BotDispatch {
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    correlationId: String(row.correlation_id),
    routingRuleId: String(row.routing_rule_id ?? ''),
    targetBot: String(row.target_bot),
    chainDepth: Number(row.chain_depth ?? 0),
    parentDispatchId: row.parent_dispatch_id ? String(row.parent_dispatch_id) : undefined,
    autonomyTier: String(row.autonomy_tier) as BotDispatch['autonomyTier'],
    approvalPolicy: row.approval_policy ? (String(row.approval_policy) as BotDispatch['approvalPolicy']) : undefined,
    status: String(row.status) as DispatchStatus,
    instruction: parseJson(row.instruction, {}),
    preparedResult: row.prepared_result ? parseJson(row.prepared_result, {}) : undefined,
    approvals: approvals.map((a) => ({
      dispatchId: String(row.id),
      decidedBy: String(a.decided_by) as PersonId,
      decision: String(a.decision) as 'approve' | 'reject' | 'request_changes',
      note: a.note ? String(a.note) : undefined,
      decidedAt: String(a.decided_at),
      decidedVia: String(a.decided_via) as 'android' | 'web' | 'voice' | 'slack',
    })),
    attempts: Number(row.attempts ?? 0),
    history: history.map((h) => ({
      from: (h.from_status ? String(h.from_status) : 'queued') as DispatchStatus,
      to: String(h.to_status) as DispatchStatus,
      at: String(h.at),
      by: actorFromRow(h),
      note: h.note ? String(h.note) : undefined,
    })),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    completedAt: row.completed_at ? String(row.completed_at) : undefined,
    error: row.last_error ? String(row.last_error) : undefined,
  }
}

export function itemFromRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    slotId: String(row.slot_id),
    kind: String(row.kind),
    title: String(row.title),
    status: String(row.status),
    tags: asArray(row.tags),
    data: parseJson<Record<string, unknown>>(row.data, {}),
    ownerId: row.owner_id ? String(row.owner_id) : null,
    version: Number(row.version),
    updatedBy: actorFromRow(row, 'updated_by'),
    updatedAt: String(row.updated_at),
    createdAt: String(row.created_at),
  }
}
