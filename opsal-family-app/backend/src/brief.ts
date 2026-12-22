import type { BotId } from '../../shared/module-registry.ts'
import { DEFAULT_BRIEF_SCHEDULE } from '../../shared/bot-bridge.ts'
import type { MorningBrief, SpecialistStandupSubmission } from '../../shared/bot-bridge.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { dispatchPush } from './push.ts'
import { asArray, nowIso, parseJson, todayInPt, uuid } from './util.ts'

const SECTION_TITLES: Record<string, string> = {
  today_top_wins: "Today's top wins",
  decisions_waiting: 'Decisions waiting',
  approvals_pending: 'Approvals pending',
  horizon_deadlines: 'Horizon deadlines',
  meals_today: 'Meals today',
  groceries: 'Groceries',
  meals: 'Meals',
  homeschool: 'Homeschool',
  money: 'Money',
  bot_status: 'Bot status',
  calendar: 'Calendar',
}

export async function recordStandup(db: Db, submission: SpecialistStandupSubmission): Promise<void> {
  const existing = await db.queryOne('SELECT id FROM morning_brief_standups WHERE brief_date = ? AND bot_id = ?', [
    submission.briefDate,
    submission.botId,
  ])
  if (existing) {
    await db.run('UPDATE morning_brief_standups SET submission = ?, submitted_at = ? WHERE id = ?', [
      jsonParam(db, submission),
      submission.submittedAt || nowIso(),
      String(existing.id),
    ])
  } else {
    await db.run('INSERT INTO morning_brief_standups (id, brief_date, bot_id, submission, submitted_at) VALUES (?, ?, ?, ?, ?)', [
      uuid(),
      submission.briefDate,
      submission.botId,
      jsonParam(db, submission),
      submission.submittedAt || nowIso(),
    ])
  }
  await assembleBrief(db, submission.briefDate)
}

export async function assembleBrief(db: Db, briefDate: string): Promise<MorningBrief> {
  const standups = await db.query('SELECT * FROM morning_brief_standups WHERE brief_date = ?', [briefDate])
  const received = standups.map((row) => String(row.bot_id))
  const missing = DEFAULT_BRIEF_SCHEDULE.expectedSpecialists.filter((id) => !received.includes(id))
  const buckets = new Map<string, { items: unknown[]; bots: Set<string> }>()
  const shorts: string[] = []

  for (const row of standups) {
    const submission = parseJson<SpecialistStandupSubmission>(row.submission, {
      botId: String(row.bot_id),
      briefDate,
      submittedAt: String(row.submitted_at),
      sections: {},
    })
    if (submission.shortSummary?.length) shorts.push(...submission.shortSummary.slice(0, 2))
    for (const [kind, items] of Object.entries(submission.sections ?? {})) {
      const bucket = buckets.get(kind) ?? { items: [], bots: new Set<string>() }
      bucket.items.push(...(items ?? []))
      bucket.bots.add(submission.botId)
      buckets.set(kind, bucket)
    }
  }

  const pending = await db.query("SELECT id FROM bot_dispatches WHERE status = 'awaiting_approval'")
  if (pending.length) {
    const bucket = buckets.get('approvals_pending') ?? { items: [], bots: new Set<string>() }
    bucket.items.push({ title: `${pending.length} approval${pending.length === 1 ? '' : 's'} waiting`, deepLink: 'opsalfamily://board' })
    buckets.set('approvals_pending', bucket)
  }

  const sections = [...buckets.entries()].map(([kind, bucket]) => ({
    kind,
    title: SECTION_TITLES[kind] ?? kind,
    items: bucket.items,
    contributedBy: [...bucket.bots],
  }))

  const shortText = (shorts.length ? shorts : ['Morning brief is collecting standups.']).slice(0, 5).join('\n')
  const voiceScript = `Good morning. ${shortText.replace(/\n/g, ' ')} That's the 60-second family brief.`
  const existing = await db.queryOne('SELECT * FROM morning_briefs WHERE brief_date = ?', [briefDate])
  const id = existing ? String(existing.id) : uuid()
  const status = existing?.status === 'published' ? 'published' : 'assembled'
  if (existing) {
    await db.run(
      `UPDATE morning_briefs SET status = ?, sections = ?, received_from = ?, missing_from = ?, short_text = ?, voice_script = ?, voice_status = ?, assembled_at = ? WHERE id = ?`,
      [
        status,
        jsonParam(db, sections),
        db.dialect === 'sqlite' ? jsonParam(db, received) : `{${received.join(',')}}`,
        db.dialect === 'sqlite' ? jsonParam(db, missing) : `{${missing.join(',')}}`,
        shortText,
        voiceScript,
        'ready',
        nowIso(),
        id,
      ],
    )
  } else {
    await db.run(
      `INSERT INTO morning_briefs (id, brief_date, status, sections, received_from, missing_from, short_text, voice_script, voice_status, assembled_at, acknowledged_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?)`,
      [
        id,
        briefDate,
        status,
        jsonParam(db, sections),
        db.dialect === 'sqlite' ? jsonParam(db, received) : `{${received.join(',')}}`,
        db.dialect === 'sqlite' ? jsonParam(db, missing) : `{${missing.join(',')}}`,
        shortText,
        voiceScript,
        nowIso(),
        db.dialect === 'sqlite' ? '[]' : '{}',
      ],
    )
  }
  return (await getBrief(db, briefDate))!
}

export async function getBrief(db: Db, briefDate: string): Promise<MorningBrief | null> {
  const row = await db.queryOne('SELECT * FROM morning_briefs WHERE brief_date = ?', [briefDate])
  if (!row) return null
  return {
    id: String(row.id),
    briefDate: String(row.brief_date),
    status: String(row.status) as MorningBrief['status'],
    targetPublishLocalTime: '06:00',
    timezone: 'America/Los_Angeles',
    sections: parseJson(row.sections, []),
    receivedFrom: asArray(row.received_from) as BotId[],
    missingFrom: asArray(row.missing_from) as BotId[],
    shortText: String(row.short_text ?? ''),
    voice: {
      script: String(row.voice_script ?? ''),
      audioUrl: row.voice_audio_url ? String(row.voice_audio_url) : undefined,
      durationSeconds: 60,
      status: (row.voice_status as 'pending' | 'ready' | 'failed') ?? 'pending',
    },
    assembledBy: { kind: 'system', component: 'scheduler' },
    publishedAt: row.published_at ? String(row.published_at) : undefined,
    acknowledgedBy: asArray(row.acknowledged_by) as MorningBrief['acknowledgedBy'],
  }
}

export async function latestBrief(db: Db): Promise<MorningBrief | null> {
  const today = todayInPt()
  const assembled = await assembleBrief(db, today)
  if (assembled) return assembled
  const row = await db.queryOne('SELECT brief_date FROM morning_briefs ORDER BY brief_date DESC LIMIT 1')
  return row ? getBrief(db, String(row.brief_date)) : null
}

export async function publishBrief(db: Db, briefDate: string): Promise<MorningBrief> {
  const brief = (await getBrief(db, briefDate)) ?? (await assembleBrief(db, briefDate))
  await db.run("UPDATE morning_briefs SET status = 'published', published_at = ? WHERE brief_date = ?", [nowIso(), briefDate])
  await dispatchPush(db, ['bruce', 'summer'], {
    channel: 'morning_brief',
    priority: 'normal',
    title: 'Morning Meeting Brief',
    body: brief.shortText.split('\n')[0] || 'Your family brief is ready.',
    deepLink: `opsalfamily://brief/${briefDate}`,
  })
  return (await getBrief(db, briefDate))!
}
