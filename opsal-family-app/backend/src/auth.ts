import type { IncomingMessage, ServerResponse } from 'node:http'
import type { PersonId } from '../../shared/auth-roles.ts'
import { FAMILY_MEMBERS } from '../../shared/auth-roles.ts'
import { getIdentity } from '../../cursor/identity.ts'
import type { Db } from './db.ts'
import { hmacHex, nowIso, safeEqual, sha256, uuid } from './util.ts'

const COOKIE = 'mc_session'
const PERSON_COOKIE = 'opsal_person'
const COOKIE_MAX_AGE = 15552000
const AUTH_TOKEN_DATA = 'opsal-mission-control-auth-v1'
const attempts = new Map<string, { count: number; reset: number }>()

const FAMILY_EMAILS: Record<string, PersonId> = {
  'bopsal3@gmail.com': 'bruce',
  'summer.opsal@gmail.com': 'summer',
}

export function isProd(): boolean {
  return process.env.NODE_ENV === 'production'
}

export function productionAuth(): boolean {
  return isProd() || Boolean(process.env.CURSOR_APP_ID?.trim())
}

export function devIdentitySwitcher(): boolean {
  return !productionAuth()
}

export function familyPassword(): string {
  const configured = process.env.MISSION_CONTROL_PASSWORD
  if (typeof configured === 'string' && configured.length > 0) return configured
  if (!isProd()) return process.env.FAMILY_APP_DEV_PASSWORD || 'family'
  return ''
}

export function passwordConfigured(): boolean {
  return typeof process.env.MISSION_CONTROL_PASSWORD === 'string' && process.env.MISSION_CONTROL_PASSWORD.length > 0
    ? true
    : !isProd() && familyPassword().length > 0
}

function authToken(): string {
  return hmacHex(familyPassword(), AUTH_TOKEN_DATA)
}

function passwordsMatch(input: string): boolean {
  if (!passwordConfigured()) return false
  const given = sha256(input)
  const expected = sha256(familyPassword())
  return safeEqual(given, expected)
}

export async function grokPersonSignedIn(req: IncomingMessage): Promise<boolean> {
  const identity = await getIdentity(req)
  return identity.verified && identity.kind === 'person'
}

export async function verifiedMember(req: IncomingMessage): Promise<PersonId | null> {
  const identity = await getIdentity(req)
  if (!identity.verified || identity.kind !== 'person') return null
  return FAMILY_EMAILS[identity.email.trim().toLowerCase()] ?? null
}

export async function identityStatus(req: IncomingMessage): Promise<{
  signedInEmail: string | null
  identityReason: string | null
  person: PersonId | null
}> {
  const identity = await getIdentity(req)
  if (!identity.verified || identity.kind !== 'person') {
    return {
      signedInEmail: null,
      identityReason: identity.verified ? 'not_a_person' : identity.reason,
      person: null,
    }
  }
  const email = identity.email.trim()
  return {
    signedInEmail: email || null,
    identityReason: null,
    person: FAMILY_EMAILS[email.toLowerCase()] ?? null,
  }
}

export async function boardUnlocked(req: IncomingMessage): Promise<boolean> {
  if (await verifiedMember(req)) return true
  if (productionAuth()) return false
  if (sessionValid(req)) return true
  return grokPersonSignedIn(req)
}

export function readCookie(req: IncomingMessage, name: string): string {
  const raw = req.headers.cookie
  if (!raw) return ''
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    if (key === name) return decodeURIComponent(part.slice(idx + 1).trim())
  }
  return ''
}

export function sessionValid(req: IncomingMessage): boolean {
  if (!passwordConfigured()) return false
  const token = readCookie(req, COOKIE)
  if (!token) return false
  return safeEqual(token, authToken())
}

export function currentPerson(req: IncomingMessage): PersonId | null {
  const person = readCookie(req, PERSON_COOKIE)
  if (person === 'bruce' || person === 'summer') return person
  return null
}

function requestIsHttps(req: IncomingMessage): boolean {
  const forwarded = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
  if (forwarded === 'https') return true
  if (forwarded === 'http') return false
  if (String(req.headers['x-forwarded-ssl'] || '').toLowerCase() === 'on') return true
  const socket = req.socket as { encrypted?: boolean }
  if (socket?.encrypted) return true
  return isProd()
}

export function cookieHeader(req: IncomingMessage, name: string, value: string, clear = false): string {
  const maxAge = clear ? 0 : COOKIE_MAX_AGE
  const expires = clear ? new Date(0).toUTCString() : new Date(Date.now() + COOKIE_MAX_AGE * 1000).toUTCString()
  const parts = [
    `${name}=${clear ? '' : encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
    `Expires=${expires}`,
  ]
  if (requestIsHttps(req)) parts.push('Secure')
  return parts.join('; ')
}

function clientIp(req: IncomingMessage): string {
  return req.socket?.remoteAddress || String(req.headers['x-forwarded-for'] || 'unknown')
}

function tooManyAttempts(ip: string): boolean {
  const now = Date.now()
  const row = attempts.get(ip)
  if (!row || row.reset < now) {
    attempts.set(ip, { count: 0, reset: now + 15 * 60 * 1000 })
    return false
  }
  return row.count >= 12
}

function recordAttempt(ip: string): void {
  const now = Date.now()
  const row = attempts.get(ip)
  if (!row || row.reset < now) {
    attempts.set(ip, { count: 1, reset: now + 15 * 60 * 1000 })
    return
  }
  row.count += 1
}

export function sameSiteOk(req: IncomingMessage): boolean {
  const site = req.headers['sec-fetch-site']
  if (site === 'same-origin' || site === 'none') return true
  if (site) return false
  const origin = req.headers.origin
  return Boolean(origin) && origin !== 'null'
}

export function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string | string[]> = {}): void {
  res.statusCode = status
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate')
  res.setHeader('CDN-Cache-Control', 'no-store')
  res.setHeader('Vary', 'Cookie')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value)
  res.end(JSON.stringify(body))
}

export async function readRaw(req: IncomingMessage, limit = 256_000): Promise<Buffer> {
  const existing = (req as IncomingMessage & { body?: unknown }).body
  if (Buffer.isBuffer(existing)) return existing
  if (typeof existing === 'string') return Buffer.from(existing)
  if (existing && typeof existing === 'object') return Buffer.from(JSON.stringify(existing))
  const chunks: Buffer[] = []
  let size = 0
  await new Promise<void>((resolve, reject) => {
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('too_large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve())
    req.on('error', reject)
  })
  return Buffer.concat(chunks)
}

export async function readJson(req: IncomingMessage, limit = 256_000): Promise<Record<string, unknown>> {
  const parsedBody = (req as IncomingMessage & { body?: unknown }).body
  if (parsedBody && typeof parsedBody === 'object') return parsedBody as Record<string, unknown>
  if (typeof parsedBody === 'string') return JSON.parse(parsedBody || '{}') as Record<string, unknown>
  const raw = await readRaw(req, limit)
  if (!raw.length) return {}
  return JSON.parse(raw.toString('utf8')) as Record<string, unknown>
}

export async function handleSession(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const grokSignedIn = await grokPersonSignedIn(req)
  const verified = await verifiedMember(req)
  if (productionAuth()) {
    const status = await identityStatus(req)
    json(res, 200, {
      unlocked: Boolean(status.person),
      person: status.person,
      needsIdentity: false,
      forbidden: false,
      grokSignedIn,
      allowDevSwitcher: false,
      production: true,
      signedInEmail: status.signedInEmail,
      identityReason: status.identityReason,
      member: status.person ? FAMILY_MEMBERS[status.person] : null,
    })
    return
  }
  const unlocked = Boolean(verified) || grokSignedIn || sessionValid(req)
  const person = verified ?? (unlocked ? currentPerson(req) : null)
  json(res, 200, {
    unlocked,
    person,
    needsIdentity: unlocked && !person,
    forbidden: false,
    grokSignedIn,
    allowDevSwitcher: devIdentitySwitcher(),
    production: false,
    signedInEmail: null,
    identityReason: null,
    member: person ? FAMILY_MEMBERS[person] : null,
  })
}

export async function handleUnlock(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  if (productionAuth()) {
    json(res, 403, { error: 'identity_required' })
    return
  }
  if (!sameSiteOk(req)) {
    json(res, 403, { error: 'forbidden' })
    return
  }
  const ip = clientIp(req)
  if (tooManyAttempts(ip)) {
    json(res, 429, { error: 'try_later' })
    return
  }
  recordAttempt(ip)
  if (!passwordConfigured()) {
    json(res, 503, { error: 'locked' })
    return
  }
  let parsed: Record<string, unknown>
  try {
    parsed = await readJson(req)
  } catch {
    json(res, 400, { error: 'bad_request' })
    return
  }
  const password = typeof parsed.password === 'string' ? parsed.password : ''
  if (password.length > 256 || !passwordsMatch(password)) {
    json(res, 401, { error: 'denied' })
    return
  }
  json(
    res,
    200,
    { unlocked: true, needsIdentity: true },
    { 'Set-Cookie': cookieHeader(req, COOKIE, authToken()) },
  )
  void db
}

export async function handleIdentity(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  if (productionAuth() || !devIdentitySwitcher()) {
    json(res, 403, { error: 'identity_locked' })
    return
  }
  if (!(await boardUnlocked(req))) {
    json(res, 401, { error: 'locked' })
    return
  }
  if (!sameSiteOk(req)) {
    json(res, 403, { error: 'forbidden' })
    return
  }
  let parsed: Record<string, unknown>
  try {
    parsed = await readJson(req)
  } catch {
    json(res, 400, { error: 'bad_request' })
    return
  }
  const person = parsed.person
  if (person !== 'bruce' && person !== 'summer') {
    json(res, 400, { error: 'bad_person' })
    return
  }
  const token = uuid()
  const issued = nowIso()
  const expires = new Date(Date.now() + COOKIE_MAX_AGE * 1000).toISOString()
  await db.run(
    `INSERT INTO sessions (id, user_id, platform, auth_method, token_hash, issued_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), person, 'web_other', 'password', sha256(token), issued, expires],
  )
  json(
    res,
    200,
    { person, role: 'admin', fullAdmin: true, member: FAMILY_MEMBERS[person] },
    {
      'Set-Cookie': [cookieHeader(req, COOKIE, authToken()), cookieHeader(req, PERSON_COOKIE, person)],
    },
  )
}

export function handleLock(req: IncomingMessage, res: ServerResponse): void {
  if (!sameSiteOk(req)) {
    json(res, 403, { error: 'forbidden' })
    return
  }
  json(
    res,
    200,
    { unlocked: false },
    { 'Set-Cookie': [cookieHeader(req, COOKIE, '', true), cookieHeader(req, PERSON_COOKIE, '', true)] },
  )
}

export async function requireMember(req: IncomingMessage, res: ServerResponse): Promise<PersonId | null> {
  const verified = await verifiedMember(req)
  if (verified) return verified
  if (productionAuth()) {
    const signedIn = await grokPersonSignedIn(req)
    json(res, signedIn ? 403 : 401, { error: signedIn ? 'forbidden' : 'locked' })
    return null
  }
  if (!(await boardUnlocked(req))) {
    json(res, 401, { error: 'locked' })
    return null
  }
  const person = currentPerson(req)
  if (!person) {
    json(res, 401, { error: 'identity_required' })
    return null
  }
  return person
}
