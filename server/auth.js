import crypto from 'node:crypto'
import { BOARD } from './board-data.js'

const COOKIE = 'mc_session'
const SESSION_MS = 1000 * 60 * 60 * 24 * 30
const attempts = new Map()

export function isProd() {
  return process.env.NODE_ENV === 'production'
}

export function passwordConfigured() {
  return typeof process.env.MISSION_CONTROL_PASSWORD === 'string' && process.env.MISSION_CONTROL_PASSWORD.length > 0
}

function signingKey() {
  return crypto.createHash('sha256').update(`mission-control-session:${process.env.MISSION_CONTROL_PASSWORD}`).digest()
}

function sign(payload) {
  return crypto.createHmac('sha256', signingKey()).update(payload).digest('base64url')
}

function safeEqual(a, b) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  if (left.length !== right.length) {
    crypto.timingSafeEqual(left, left)
    return false
  }
  return crypto.timingSafeEqual(left, right)
}

function passwordsMatch(input) {
  if (!passwordConfigured()) return false
  const given = crypto.createHash('sha256').update(String(input ?? '')).digest()
  const expected = crypto.createHash('sha256').update(process.env.MISSION_CONTROL_PASSWORD).digest()
  return crypto.timingSafeEqual(given, expected)
}

function makeSession() {
  const exp = String(Date.now() + SESSION_MS)
  const nonce = crypto.randomBytes(16).toString('base64url')
  const payload = `${exp}.${nonce}`
  return `${payload}.${sign(payload)}`
}

export function readCookie(req, name) {
  const raw = req.headers.cookie
  if (!raw) return ''
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    if (key === name) return part.slice(idx + 1).trim()
  }
  return ''
}

export function sessionValid(req) {
  if (!passwordConfigured()) return false
  const token = readCookie(req, COOKIE)
  const parts = token.split('.')
  if (parts.length !== 3) return false
  const [exp, nonce, mac] = parts
  if (!/^\d+$/.test(exp) || !nonce || !mac) return false
  if (!safeEqual(mac, sign(`${exp}.${nonce}`))) return false
  return Number(exp) > Date.now()
}

export function cookieHeader(value, clear = false) {
  const parts = [
    `${COOKIE}=${clear ? '' : value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    clear ? 'Max-Age=0' : `Max-Age=${Math.floor(SESSION_MS / 1000)}`,
  ]
  if (isProd()) parts.push('Secure')
  return parts.join('; ')
}

function clientIp(req) {
  return req.socket?.remoteAddress || req.headers['x-forwarded-for'] || 'unknown'
}

function tooManyAttempts(ip) {
  const now = Date.now()
  const row = attempts.get(ip)
  if (!row || row.reset < now) {
    attempts.set(ip, { count: 0, reset: now + 15 * 60 * 1000 })
    return false
  }
  return row.count >= 12
}

function recordAttempt(ip) {
  const now = Date.now()
  const row = attempts.get(ip)
  if (!row || row.reset < now) {
    attempts.set(ip, { count: 1, reset: now + 15 * 60 * 1000 })
    return
  }
  row.count += 1
}

export function sameSiteOk(req) {
  const site = req.headers['sec-fetch-site']
  if (site === 'same-origin' || site === 'none') return true
  if (site) return false
  const origin = req.headers.origin
  return Boolean(origin) && origin !== 'null'
}

export function json(res, status, body, headers = {}) {
  res.statusCode = status
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value)
  res.end(JSON.stringify(body))
}

export async function readJson(req, limit = 4096) {
  if (req.body && typeof req.body === 'object') return req.body
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}')
  const raw = await new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('too_large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
  return JSON.parse(raw || '{}')
}

export function handleSession(req, res) {
  json(res, 200, { unlocked: sessionValid(req) })
}

export function handleBoard(req, res) {
  if (!sessionValid(req)) {
    json(res, 401, { error: 'locked' })
    return
  }
  json(res, 200, BOARD)
}

export async function handleUnlock(req, res) {
  if (!sameSiteOk(req)) {
    json(res, 403, { error: 'forbidden' })
    return
  }
  const ip = String(clientIp(req))
  if (tooManyAttempts(ip)) {
    json(res, 429, { error: 'try_later' })
    return
  }
  recordAttempt(ip)
  if (!passwordConfigured()) {
    json(res, 503, { error: 'locked' })
    return
  }
  let parsed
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
  json(res, 200, { unlocked: true }, { 'Set-Cookie': cookieHeader(makeSession()) })
}

export function handleLock(req, res) {
  if (!sameSiteOk(req)) {
    json(res, 403, { error: 'forbidden' })
    return
  }
  json(res, 200, { unlocked: false }, { 'Set-Cookie': cookieHeader('', true) })
}
