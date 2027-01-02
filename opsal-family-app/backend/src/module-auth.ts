import type { IncomingMessage, ServerResponse } from 'node:http'
import type { PersonId } from '../../shared/auth-roles.ts'
import { json, readRaw, requireMember, verifiedMember } from './auth.ts'
import type { Db } from './db.ts'
import { verifyBotRequest } from './hub.ts'

export type ModuleActor =
  | { kind: 'person'; personId: PersonId }
  | { kind: 'bot'; botId: string }

export function headerMap(req: IncomingMessage): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(req.headers)) {
    out[key.toLowerCase()] = Array.isArray(value) ? value[0] : value
  }
  return out
}

export function actorLabel(actor: ModuleActor): string {
  return actor.kind === 'person' ? actor.personId : actor.botId
}

export async function readModuleBody(req: IncomingMessage): Promise<string> {
  return (await readRaw(req)).toString('utf8')
}

export async function authorizeModuleActor(
  req: IncomingMessage,
  res: ServerResponse,
  db: Db,
  rawBody: string,
  botWriters: Set<string>,
): Promise<ModuleActor | null> {
  const headers = headerMap(req)
  if (headers['x-opsal-bot-id']) {
    const verified = await verifyBotRequest(db, headers, rawBody)
    if ('error' in verified) {
      json(res, verified.status, { error: verified.error })
      return null
    }
    if (!botWriters.has(verified.botId)) {
      json(res, 403, { error: 'forbidden' })
      return null
    }
    return { kind: 'bot', botId: verified.botId }
  }
  const person = (await verifiedMember(req)) ?? (await requireMember(req, res))
  if (!person) return null
  return { kind: 'person', personId: person }
}

export function parseJsonBody(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}
