import type { Actor, AuditAction, PersonId } from '../../shared/auth-roles.ts'
import type { ModuleSlotId } from '../../shared/module-registry.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { nowIso } from './util.ts'

export async function writeAudit(
  db: Db,
  entry: {
    actor: Actor
    action: AuditAction
    entityType: string
    entityId: string
    moduleSlot?: ModuleSlotId
    via: string
    before?: unknown
    after?: unknown
    summary: string
  },
): Promise<void> {
  await db.run(
    `INSERT INTO audit_log (at, actor_kind, actor_person, actor_bot, actor_system, action, entity_type, entity_id, module_slot, via, before_state, after_state, summary)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      nowIso(),
      entry.actor.kind,
      entry.actor.kind === 'person' ? entry.actor.personId : null,
      entry.actor.kind === 'bot' ? entry.actor.botId : null,
      entry.actor.kind === 'system' ? entry.actor.component : null,
      entry.action,
      entry.entityType,
      entry.entityId,
      entry.moduleSlot ?? null,
      entry.via,
      entry.before == null ? null : jsonParam(db, entry.before),
      entry.after == null ? null : jsonParam(db, entry.after),
      entry.summary,
    ],
  )
}

export function personActor(personId: PersonId): Actor {
  return { kind: 'person', personId }
}
