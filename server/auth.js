import crypto from 'node:crypto'
import { BOARD } from './board-data.js'

const COOKIE = 'mc_session'
const COOKIE_MAX_AGE = 15552000
const AUTH_TOKEN_DATA = 'opsal-mission-control-auth-v1'
const attempts = new Map()

export function isProd() {
  return process.env.NODE_ENV === 'production'
}

export function passwordConfigured() {
  return typeof process.env.MISSION_CONTROL_PASSWORD === 'string' && process.env.MISSION_CONTROL_PASSWORD.length > 0
}

function authToken() {
  return crypto
    .createHmac('sha256', process.env.MISSION_CONTROL_PASSWORD)
    .update(AUTH_TOKEN_DATA)
    .digest('base64url')
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a))
  const right = Buffer.from(String(b))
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

export function readCookie(req, name) {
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

export function sessionValid(req) {
  if (!passwordConfigured()) return false
  const token = readCookie(req, COOKIE)
  if (!token) return false
  return safeEqual(token, authToken())
}

function requestIsHttps(req) {
  const forwarded = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
  if (forwarded === 'https') return true
  if (forwarded === 'http') return false
  if (String(req.headers['x-forwarded-ssl'] || '').toLowerCase() === 'on') return true
  if (req.socket?.encrypted) return true
  return isProd()
}

export function cookieHeader(req, value, clear = false) {
  const maxAge = clear ? 0 : COOKIE_MAX_AGE
  const expires = clear ? new Date(0).toUTCString() : new Date(Date.now() + COOKIE_MAX_AGE * 1000).toUTCString()
  const parts = [
    `${COOKIE}=${clear ? '' : value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
    `Expires=${expires}`,
  ]
  if (requestIsHttps(req)) parts.push('Secure')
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
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate')
  res.setHeader('CDN-Cache-Control', 'no-store')
  res.setHeader('Vary', 'Cookie')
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
  json(res, 200, { unlocked: true }, { 'Set-Cookie': cookieHeader(req, authToken()) })
}

export function handleLock(req, res) {
  if (!sameSiteOk(req)) {
    json(res, 403, { error: 'forbidden' })
    return
  }
  json(res, 200, { unlocked: false }, { 'Set-Cookie': cookieHeader(req, '', true) })
}
