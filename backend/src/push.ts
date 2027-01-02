import crypto from 'node:crypto'
import type { PersonId } from '../../shared/auth-roles.ts'
import type { NotificationChannelId, PushPayload, QuietHoursPolicy } from '../../shared/notifications.ts'
import { NOTIFICATION_CHANNELS } from '../../shared/notifications.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { asArray, minutesInPt, nowIso, parseHm, parseJson, uuid, weekdayInPt } from './util.ts'

function fcmConfigured(): boolean {
  return Boolean(
    process.env.FCM_PROJECT_ID &&
      (process.env.FCM_SERVICE_ACCOUNT_JSON || (process.env.FCM_CLIENT_EMAIL && process.env.FCM_PRIVATE_KEY)),
  )
}

function loadServiceAccount(): { client_email: string; private_key: string; project_id?: string } | null {
  if (process.env.FCM_SERVICE_ACCOUNT_JSON) {
    try {
      return JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON) as { client_email: string; private_key: string; project_id?: string }
    } catch {
      return null
    }
  }
  if (process.env.FCM_CLIENT_EMAIL && process.env.FCM_PRIVATE_KEY) {
    return {
      client_email: process.env.FCM_CLIENT_EMAIL,
      private_key: process.env.FCM_PRIVATE_KEY.replace(/\\n/g, '\n'),
      project_id: process.env.FCM_PROJECT_ID,
    }
  }
  return null
}

async function googleAccessToken(): Promise<string | null> {
  const account = loadServiceAccount()
  if (!account) return null
  const now = Math.floor(Date.now() / 1000)
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')
  const claim = Buffer.from(
    JSON.stringify({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  ).toString('base64url')
  const signer = crypto.createSign('RSA-SHA256')
  signer.update(`${header}.${claim}`)
  const jwt = `${header}.${claim}.${signer.sign(account.private_key, 'base64url')}`
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  })
  if (!response.ok) return null
  const body = (await response.json()) as { access_token?: string }
  return body.access_token ?? null
}

export function policyFromRow(row: Record<string, unknown>): QuietHoursPolicy {
  return {
    personId: String(row.user_id) as PersonId,
    enabled: row.enabled === true || row.enabled === 1,
    timezone: 'America/Los_Angeles',
    windows: parseJson(row.windows, []),
    behavior: String(row.behavior) as QuietHoursPolicy['behavior'],
    allowChannels: asArray(row.allow_channels) as NotificationChannelId[],
    shiftAware: row.shift_aware === true || row.shift_aware === 1,
  }
}

export function inQuietHours(policy: QuietHoursPolicy, at = new Date()): boolean {
  if (!policy.enabled) return false
  const day = weekdayInPt(at)
  const minutes = minutesInPt(at)
  return policy.windows.some((window) => {
    if (!window.days.includes(day) && !crossesIntoToday(window, day, minutes)) return false
    const start = parseHm(window.start)
    const end = parseHm(window.end)
    if (start === end) return true
    if (start < end) return window.days.includes(day) && minutes >= start && minutes < end
    if (window.days.includes(day) && minutes >= start) return true
    const yesterday = previousDay(day)
    return window.days.includes(yesterday) && minutes < end
  })
}

function previousDay(day: ReturnType<typeof weekdayInPt>): ReturnType<typeof weekdayInPt> {
  const order = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
  const idx = order.indexOf(day)
  return order[(idx + 6) % 7]
}

function crossesIntoToday(window: QuietHoursPolicy['windows'][number], day: ReturnType<typeof weekdayInPt>, minutes: number): boolean {
  const start = parseHm(window.start)
  const end = parseHm(window.end)
  if (start < end) return false
  return window.days.includes(previousDay(day)) && minutes < end
}

export async function dispatchPush(
  db: Db,
  recipients: PersonId[],
  payload: Omit<PushPayload, 'notificationId' | 'createdAt'> & { notificationId?: string },
): Promise<void> {
  const createdAt = nowIso()
  const notificationId = payload.notificationId ?? uuid()
  const full: PushPayload = { ...payload, notificationId, createdAt }

  for (const person of recipients) {
    const policyRow = await db.queryOne('SELECT * FROM quiet_hours_policies WHERE user_id = ?', [person])
    const policy = policyRow ? policyFromRow(policyRow) : null
    const channel = NOTIFICATION_CHANNELS[full.channel]
    const quiet = policy ? inQuietHours(policy) : false
    const allowedThrough = policy?.allowChannels.includes(full.channel) || channel.bypassQuietHours
    let state = 'pending'
    let deliverAfter: string | null = null
    if (quiet && policy && !allowedThrough) {
      if (policy.behavior === 'drop_if_stale') state = 'dropped'
      else if (policy.behavior === 'hold_until_end') {
        state = 'held_quiet_hours'
        deliverAfter = createdAt
      }
    }

    const devices = await db.query('SELECT * FROM devices WHERE owner_id = ? AND invalidated_at IS NULL', [person])
    if (devices.length === 0) {
      await db.run(
        `INSERT INTO notification_deliveries (id, device_id, recipient, channel, payload, correlation_id, state, deliver_after, error, created_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uuid(),
          person,
          full.channel,
          jsonParam(db, full),
          full.correlationId ?? null,
          fcmConfigured() ? state : 'sent',
          deliverAfter,
          fcmConfigured() ? null : 'FCM credentials not configured; delivery stubbed and logged',
          createdAt,
        ],
      )
      console.log(`[push] stub ${full.channel} -> ${person}: ${full.title} (${full.deepLink})`)
      continue
    }

    for (const device of devices) {
      const enabled = asArray(device.enabled_channels)
      if (enabled.length && !enabled.includes(full.channel)) continue
      const deliveryId = uuid()
      if (!fcmConfigured()) {
        await db.run(
          `INSERT INTO notification_deliveries (id, device_id, recipient, channel, payload, correlation_id, state, error, created_at, sent_at)
           VALUES (?, ?, ?, ?, ?, ?, 'sent', ?, ?, ?)`,
          [
            deliveryId,
            String(device.id),
            person,
            full.channel,
            jsonParam(db, full),
            full.correlationId ?? null,
            'FCM credentials not configured; delivery stubbed and logged',
            createdAt,
            createdAt,
          ],
        )
        console.log(`[push] stub ${full.channel} -> ${person}/${device.id}: ${full.title}`)
        continue
      }

      if (state === 'held_quiet_hours' || state === 'dropped') {
        await db.run(
          `INSERT INTO notification_deliveries (id, device_id, recipient, channel, payload, correlation_id, state, deliver_after, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [deliveryId, String(device.id), person, full.channel, jsonParam(db, full), full.correlationId ?? null, state, deliverAfter, createdAt],
        )
        continue
      }

      try {
        const token = await googleAccessToken()
        const projectId = process.env.FCM_PROJECT_ID
        if (!token || !projectId || !device.push_token) throw new Error('fcm_unavailable')
        const response = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              token: String(device.push_token),
              data: Object.fromEntries(Object.entries(full).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])),
              android: {
                priority: full.channel === 'urgent' || full.channel === 'approvals' ? 'HIGH' : 'NORMAL',
                collapse_key: full.collapseKey,
              },
            },
          }),
        })
        const body = (await response.json()) as { name?: string; error?: { status?: string; message?: string } }
        if (!response.ok) {
          if (body.error?.status === 'UNREGISTERED' || body.error?.message?.includes('UNREGISTERED')) {
            await db.run('UPDATE devices SET invalidated_at = ? WHERE id = ?', [nowIso(), String(device.id)])
          }
          throw new Error(body.error?.message || 'fcm_send_failed')
        }
        await db.run(
          `INSERT INTO notification_deliveries (id, device_id, recipient, channel, payload, correlation_id, state, fcm_message_id, created_at, sent_at)
           VALUES (?, ?, ?, ?, ?, ?, 'sent', ?, ?, ?)`,
          [deliveryId, String(device.id), person, full.channel, jsonParam(db, full), full.correlationId ?? null, body.name ?? null, createdAt, nowIso()],
        )
      } catch (error) {
        await db.run(
          `INSERT INTO notification_deliveries (id, device_id, recipient, channel, payload, correlation_id, state, error, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'failed', ?, ?)`,
          [
            deliveryId,
            String(device.id),
            person,
            full.channel,
            jsonParam(db, full),
            full.correlationId ?? null,
            error instanceof Error ? error.message : 'send_failed',
            createdAt,
          ],
        )
      }
    }
  }
}
