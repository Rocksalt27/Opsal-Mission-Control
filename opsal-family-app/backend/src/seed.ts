import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BOT_SOURCES } from '../../shared/bot-bridge.ts'
import { DEFAULT_ROUTING_RULES } from '../../shared/event-bus.ts'
import { MODULE_REGISTRY, MODULE_SLOT_IDS } from '../../shared/module-registry.ts'
import { DEFAULT_QUIET_HOURS } from '../../shared/notifications.ts'
import type { Db } from './db.ts'
import { ensureBuySell } from './buysell.ts'
import { ensureFinance } from './finance.ts'
import { ensureFreedom } from './freedom.ts'
import { ensureMaintenance } from './maintenance.ts'
import { ensureGroceries } from './groceries.ts'
import { ensureHealthcare } from './healthcare.ts'
import { ensureHomeschool } from './homeschool.ts'
import { ensureMeals } from './meals.ts'
import { ensureTrips } from './trips.ts'
import { ensureSummerTracker } from './summer-tracker.ts'
import { ensureDec28Seed } from './dec28-seed.ts'
import { ensureDec29Seed } from './dec29-seed.ts'
import { applyLiveSnapshot } from './live-snapshot.ts'
import { ensureDec30Reconcile } from './dec30-reconcile.ts'
import { ensureJan1Todos } from './jan1-todos.ts'
import { ensureJan1Batch1 } from './jan1-batch1.ts'
import { ensureJan1Batch23 } from './jan1-batch23.ts'
import { ensureJan1AnnonTodos } from './jan1-annon.ts'
import { ensureJan1NebulizerTodo } from './jan1-nebulizer.ts'
import { ensureBattleLists } from './battle.ts'
import { ensureWishlist } from './wishlist.ts'
import { ensureFamilyCalendar } from './family-calendar.ts'
import { ensureWeather } from './weather.ts'
import { jsonParam } from './db.ts'
import { asArray, nowIso } from './util.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const DEFAULT_NOTIFICATION_RULES = [
  {
    id: 'notify-approval-needed',
    name: 'Approval needed',
    trigger: 'dispatch.awaiting_approval',
    channel: 'approvals',
    title: 'A bot needs a yes or no',
    body: '{summary}',
    deepLink: 'opsalfamily://approval/{dispatchId}',
  },
  {
    id: 'notify-bot-update',
    name: 'Bot status update',
    trigger: 'dispatch.status_updated',
    channel: 'bot_updates',
    title: '{bot} update',
    body: '{summary}',
    deepLink: 'opsalfamily://dispatch/{dispatchId}',
  },
  {
    id: 'notify-morning-brief',
    name: 'Morning brief ready',
    trigger: 'brief.published',
    channel: 'morning_brief',
    title: 'Morning Meeting Brief',
    body: '{shortText}',
    deepLink: 'opsalfamily://brief/{briefDate}',
  },
]

export async function seedDatabase(db: Db): Promise<void> {
  const at = nowIso()
  const userCount = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM users')
  if (!userCount || Number(userCount.n) === 0) {
    await db.run('INSERT INTO users (id, display_name, role, full_admin, timezone, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
      'bruce',
      'Bruce',
      'admin',
      db.dialect === 'sqlite' ? 1 : true,
      'America/Los_Angeles',
      at,
    ])
    await db.run('INSERT INTO users (id, display_name, role, full_admin, timezone, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
      'summer',
      'Summer',
      'admin',
      db.dialect === 'sqlite' ? 1 : true,
      'America/Los_Angeles',
      at,
    ])
  }

  for (const person of ['bruce', 'summer'] as const) {
    const existing = await db.queryOne('SELECT user_id FROM quiet_hours_policies WHERE user_id = ?', [person])
    if (!existing) {
      const policy = DEFAULT_QUIET_HOURS[person]
      await db.run(
        `INSERT INTO quiet_hours_policies (user_id, enabled, timezone, windows, behavior, allow_channels, shift_aware, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          person,
          db.dialect === 'sqlite' ? 1 : true,
          policy.timezone,
          jsonParam(db, policy.windows),
          policy.behavior,
          db.dialect === 'sqlite' ? jsonParam(db, policy.allowChannels) : `{${policy.allowChannels.join(',')}}`,
          db.dialect === 'sqlite' ? 0 : false,
          at,
        ],
      )
    }
  }

  const occupiedOrders = await db.query<{ id: string; board_order: number }>('SELECT id, board_order FROM module_slots')
  if (occupiedOrders.length) {
    await db.run('UPDATE module_slots SET board_order = board_order + 100')
  }

  for (const id of MODULE_SLOT_IDS) {
    const manifest = MODULE_REGISTRY[id]
    const existing = await db.queryOne('SELECT id FROM module_slots WHERE id = ?', [id])
    if (!existing) {
      await db.run(
        `INSERT INTO module_slots (id, title, description, status, board_order, suggested_fill_phase, visual, permissions, notifications, config, manifest_version, version, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          manifest.id,
          manifest.title,
          manifest.description,
          manifest.status,
          manifest.boardOrder,
          manifest.suggestedFillPhase,
          jsonParam(db, manifest.visual),
          jsonParam(db, manifest.permissions),
          jsonParam(db, manifest.notifications),
          jsonParam(db, {}),
          1,
          1,
          at,
        ],
      )
    } else {
      await db.run(
        'UPDATE module_slots SET status = ?, title = ?, description = ?, board_order = ?, visual = ?, permissions = ?, notifications = ? WHERE id = ?',
        [
          id === 'todos' || id === 'finance' || id === 'groceries' || id === 'meals' || id === 'homeschool' || id === 'purchases' || id === 'vacation' || id === 'retirement' || id === 'healthcare' ? 'live' : manifest.status,
          manifest.title,
          manifest.description,
          manifest.boardOrder,
          jsonParam(db, manifest.visual),
          jsonParam(db, manifest.permissions),
          jsonParam(db, manifest.notifications),
          id,
        ],
      )
    }
  }

  await ensureFinance(db)
  await ensureGroceries(db)
  await ensureMeals(db)
  await ensureHomeschool(db)

  const layout = await db.queryOne('SELECT * FROM board_layout WHERE id = 1')
  if (!layout) {
    await db.run(
      'INSERT INTO board_layout (id, slot_order, hidden_slots, theme, version, updated_at) VALUES (1, ?, ?, ?, 1, ?)',
      [
        db.dialect === 'sqlite' ? jsonParam(db, [...MODULE_SLOT_IDS]) : `{${MODULE_SLOT_IDS.join(',')}}`,
        db.dialect === 'sqlite' ? '[]' : '{}',
        jsonParam(db, {}),
        at,
      ],
    )
  } else {
    const order = asArray(layout.slot_order)
    if (!order.includes('meals') || !order.includes('healthcare')) {
      const next = [...order]
      if (!next.includes('meals')) {
        const groceryAt = next.indexOf('groceries')
        if (groceryAt >= 0) next.splice(groceryAt + 1, 0, 'meals')
        else next.push('meals')
      }
      if (!next.includes('healthcare')) next.push('healthcare')
      await db.run('UPDATE board_layout SET slot_order = ? WHERE id = 1', [
        db.dialect === 'sqlite' ? jsonParam(db, next) : `{${next.join(',')}}`,
      ])
    }
  }

  for (const bot of BOT_SOURCES) {
    const existing = await db.queryOne('SELECT id FROM bot_sources WHERE id = ?', [bot.id])
    if (existing) {
      await db.run('UPDATE bot_sources SET writable_slots = ?, allowed_event_types = ?, updated_at = ? WHERE id = ?', [
        db.dialect === 'sqlite' ? jsonParam(db, bot.writableSlots) : `{${bot.writableSlots.join(',')}}`,
        db.dialect === 'sqlite' ? jsonParam(db, bot.allowedEventTypes) : `{${bot.allowedEventTypes.join(',')}}`,
        at,
        bot.id,
      ])
    }
    if (!existing) {
      await db.run(
        `INSERT INTO bot_sources (id, display_name, owner, status, transport, writable_slots, allowed_event_types, default_autonomy, credential_ref, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          bot.id,
          bot.displayName,
          bot.owner,
          bot.status,
          bot.transport,
          db.dialect === 'sqlite' ? jsonParam(db, bot.writableSlots) : `{${bot.writableSlots.join(',')}}`,
          db.dialect === 'sqlite' ? jsonParam(db, bot.allowedEventTypes) : `{${bot.allowedEventTypes.join(',')}}`,
          bot.defaultAutonomy,
          `BOT_SECRET_${bot.id.replace(/-/g, '_').toUpperCase()}`,
          bot.notes ?? null,
          at,
          at,
        ],
      )
    }
    const cred = await db.queryOne('SELECT bot_id FROM bot_credentials WHERE bot_id = ?', [bot.id])
    if (!cred) {
      const envName = `BOT_SECRET_${bot.id.replace(/-/g, '_').toUpperCase()}`
      const secret = process.env[envName] || randomBytes(24).toString('hex')
      await db.run('INSERT INTO bot_credentials (bot_id, secret) VALUES (?, ?)', [bot.id, secret])
    }
  }

  await ensureBuySell(db)
  await ensureTrips(db)
  await ensureFreedom(db)
  await ensureMaintenance(db)
  await ensureHealthcare(db)
  await ensureSummerTracker(db)
  await ensureDec28Seed(db)
  await ensureBattleLists(db)
  await ensureWishlist(db)
  await ensureFamilyCalendar(db)
  await ensureDec29Seed(db)
  await ensureWeather(db)
  await applyLiveSnapshot(db)
  await ensureDec30Reconcile(db)
  await ensureJan1Todos(db)
  await ensureJan1Batch1(db)
  await ensureJan1Batch23(db)
  await ensureJan1AnnonTodos(db)
  await ensureJan1NebulizerTodo(db)

  for (const rule of DEFAULT_ROUTING_RULES) {
    const existing = await db.queryOne('SELECT id FROM routing_rules WHERE id = ?', [rule.id])
    if (!existing) {
      const notify = rule.target.kind === 'board' ? (rule.target.notify === 'both' ? ['bruce', 'summer'] : rule.target.notify) : []
      await db.run(
        `INSERT INTO routing_rules (id, name, enabled, priority, match, target_kind, target_bot, target_notify, autonomy_tier, approval_policy, continue_matching, max_chain_depth, notes, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rule.id,
          rule.name,
          db.dialect === 'sqlite' ? (rule.enabled ? 1 : 0) : rule.enabled,
          rule.priority,
          jsonParam(db, rule.match),
          rule.target.kind,
          rule.target.kind === 'bot' ? rule.target.botId : null,
          db.dialect === 'sqlite' ? jsonParam(db, notify) : `{${notify.join(',')}}`,
          rule.autonomyTier,
          rule.approvalPolicy ?? null,
          db.dialect === 'sqlite' ? (rule.continueMatching ? 1 : 0) : Boolean(rule.continueMatching),
          rule.maxChainDepth ?? 3,
          rule.notes ?? null,
          at,
        ],
      )
    }
  }

  for (const rule of DEFAULT_NOTIFICATION_RULES) {
    const existing = await db.queryOne('SELECT id FROM notification_rules WHERE id = ?', [rule.id])
    if (!existing) {
      await db.run(
        `INSERT INTO notification_rules (id, name, enabled, trigger_event, channel, recipients, title_template, body_template, deep_link, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rule.id,
          rule.name,
          db.dialect === 'sqlite' ? 1 : true,
          rule.trigger,
          rule.channel,
          'both',
          rule.title,
          rule.body,
          rule.deepLink,
          at,
        ],
      )
    }
  }

  const todoCount = await db.queryOne<{ n: number }>("SELECT COUNT(*) as n FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL")
  if (!todoCount || Number(todoCount.n) === 0) {
    const samples = [
      { title: 'Pack library books', tags: ['errand'], owner: 'summer' },
      { title: 'Fix the garage light', tags: ['home'], owner: 'bruce' },
    ]
    for (const sample of samples) {
      const id = crypto.randomUUID()
      await db.run(
        `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, updated_by_kind, updated_by_person, created_at, updated_at)
         VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, ?, 1, 'system', NULL, 'system', NULL, ?, ?)`,
        [id, sample.title, db.dialect === 'sqlite' ? jsonParam(db, sample.tags) : `{${sample.tags.join(',')}}`, jsonParam(db, {}), sample.owner, at, at],
      )
    }
  }

  void ROOT
  void fs
  void path
}
