import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  DEFAULT_INTEREST_THEME,
  HOMESCHOOL_KID_PROFILES,
  defaultSheet,
  isHomeschoolKidId,
  kidProfile,
  projectsForStars,
  type HomeschoolKidId,
  type HomeschoolSheetContent,
  type RewardProject,
  type SheetTask,
} from '../../shared/homeschool.ts'
import { writeAudit, personActor } from './audit.ts'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { actorLabel, authorizeModuleActor, parseJsonBody, readModuleBody, type ModuleActor } from './module-auth.ts'
import { buildCombinedPdf } from './pdf.ts'
import { nowIso, parseJson, todayInPt, uuid } from './util.ts'

export type HomeschoolSheet = HomeschoolSheetContent & {
  id: string
  source: string
  createdAt: string
  updatedAt: string
}

export type HomeschoolRewards = {
  kidId: 'son'
  stars: number
  points: number
  lessonsCompleted: number
  interestTheme: string
  projects: RewardProject[]
}

export type HomeschoolSettings = {
  curriculumFolderUrl: string
  rewardsSheetUrl: string
  printerName: string
  printerNotes: string
  printBridgeUrl: string
}

export type HomeschoolStudioState = {
  today: string
  kids: typeof HOMESCHOOL_KID_PROFILES
  sheets: HomeschoolSheet[]
  rewards: HomeschoolRewards
  topics: Array<{ id: string; title: string; notes: string; status: string }>
  settings: HomeschoolSettings
}

const BOT_WRITERS = new Set(['homeschool-bot', 'summer-boss-bot', 'chief-bot'])

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

function parseTasks(value: unknown, fallback: SheetTask[]): SheetTask[] {
  if (!Array.isArray(value)) return fallback
  const tasks: SheetTask[] = []
  for (const item of value.slice(0, 20)) {
    if (typeof item === 'string' && item.trim()) {
      tasks.push({ id: uuid(), label: item.trim().slice(0, 120) })
      continue
    }
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const label = cleanText(row.label ?? row.title, 120)
    if (!label) continue
    const minutes = typeof row.minutes === 'number' && Number.isFinite(row.minutes) ? row.minutes : undefined
    tasks.push({ id: cleanText(row.id, 40) || uuid(), label, minutes })
  }
  return tasks.length ? tasks : fallback
}

function sheetFromRow(row: Record<string, unknown>): HomeschoolSheet {
  const payload = parseJson<HomeschoolSheetContent>(row.payload, defaultSheet(String(row.kid_id) as HomeschoolKidId, String(row.sheet_date)))
  return {
    ...payload,
    id: String(row.id),
    kidId: String(row.kid_id) as HomeschoolKidId,
    date: String(row.sheet_date),
    title: String(row.title),
    source: String(row.source ?? 'generated'),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

export function sheetPdfLines(sheet: HomeschoolSheetContent): string[] {
  const kid = kidProfile(sheet.kidId)
  const lines = [
    `${kid.name} · age ${kid.age} · ${sheet.date}`,
    `${sheet.durationMinutes}-minute morning work`,
    '',
    'Checklist',
    ...sheet.checklist.map((task, index) => `[ ] ${index + 1}. ${task.label}${task.minutes ? ` (${task.minutes} min)` : ''}`),
    '',
    'Workspace',
    sheet.workspacePrompt,
    '________________________________',
    '________________________________',
    '________________________________',
    '________________________________',
  ]
  if (sheet.letterOfTheDay) lines.splice(3, 0, `Letter of the day: ${sheet.letterOfTheDay}`)
  if (sheet.bonusExercises.length) {
    lines.push('', 'Bonus exercises', ...sheet.bonusExercises.map((task, index) => `[ ] Bonus ${index + 1}. ${task.label}`))
  }
  if (sheet.sourceNote) lines.push('', sheet.sourceNote)
  return lines
}

export function sheetPrintHtml(sheets: HomeschoolSheet[], autoPrint: boolean): string {
  const pages = sheets
    .map((sheet) => {
      const kid = kidProfile(sheet.kidId)
      const bonus = sheet.bonusExercises.length
        ? `<h2>Bonus exercises</h2><ul>${sheet.bonusExercises.map((task) => `<li>☐ ${escapeHtml(task.label)}</li>`).join('')}</ul>`
        : ''
      return `<article class="sheet-page">
        <p class="kicker">Opsal Homeschool · ${escapeHtml(sheet.date)}</p>
        <h1>${escapeHtml(sheet.title)}</h1>
        <p>${escapeHtml(kid.name)} · age ${kid.age} · ${sheet.durationMinutes} minutes</p>
        ${sheet.letterOfTheDay ? `<p class="letter">Letter of the day: <strong>${escapeHtml(sheet.letterOfTheDay)}</strong></p>` : ''}
        <h2>Checklist</h2>
        <ul>${sheet.checklist.map((task) => `<li>☐ ${escapeHtml(task.label)}${task.minutes ? ` (${task.minutes} min)` : ''}</li>`).join('')}</ul>
        <h2>Workspace</h2>
        <p>${escapeHtml(sheet.workspacePrompt)}</p>
        <div class="lines"><span></span><span></span><span></span><span></span><span></span></div>
        ${bonus}
      </article>`
    })
    .join('')
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Morning sheets</title>
  <style>
    body { font-family: Georgia, serif; color: #111; margin: 0; background: #fff; }
    .sheet-page { page-break-after: always; padding: 36px 42px; }
    .sheet-page:last-child { page-break-after: auto; }
    h1 { font-size: 28px; margin: 0 0 8px; }
    h2 { font-size: 18px; margin: 22px 0 8px; }
    .kicker { text-transform: uppercase; letter-spacing: 0.08em; font-size: 12px; }
    .letter { font-size: 22px; }
    li { font-size: 18px; margin: 8px 0; }
    .lines span { display: block; border-bottom: 1px solid #333; height: 28px; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  ${pages}
  ${autoPrint ? '<script>window.addEventListener("load", () => window.print())</script>' : ''}
</body>
</html>`
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

async function seedTodaySheets(db: Db): Promise<void> {
  const today = todayInPt()
  const at = nowIso()
  for (const kid of HOMESCHOOL_KID_PROFILES) {
    const existing = await db.queryOne('SELECT id FROM homeschool_sheets WHERE sheet_date = ? AND kid_id = ?', [today, kid.id])
    if (existing) continue
    const sheet = defaultSheet(kid.id, today)
    await db.run(
      `INSERT INTO homeschool_sheets (id, sheet_date, kid_id, title, payload, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuid(), today, kid.id, sheet.title, jsonParam(db, sheet), 'generated', at, at],
    )
  }
}

export async function ensureHomeschool(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS homeschool_settings (
      id TEXT PRIMARY KEY,
      curriculum_folder_url TEXT,
      rewards_sheet_url TEXT,
      printer_name TEXT,
      printer_notes TEXT,
      print_bridge_url TEXT,
      interest_theme TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS homeschool_sheets (
      id TEXT PRIMARY KEY,
      sheet_date TEXT NOT NULL,
      kid_id TEXT NOT NULL,
      title TEXT NOT NULL,
      payload TEXT NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (sheet_date, kid_id)
    );
    CREATE TABLE IF NOT EXISTS homeschool_rewards (
      kid_id TEXT PRIMARY KEY,
      stars INTEGER NOT NULL DEFAULT 0,
      points INTEGER NOT NULL DEFAULT 0,
      lessons_completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `)
  const settings = await db.queryOne('SELECT id FROM homeschool_settings WHERE id = ?', ['current'])
  if (!settings) {
    await db.run(
      `INSERT INTO homeschool_settings (id, curriculum_folder_url, rewards_sheet_url, printer_name, printer_notes, print_bridge_url, interest_theme, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['current', '', '', 'Home printer', '', '', DEFAULT_INTEREST_THEME, nowIso(), 'system'],
    )
  }
  const rewards = await db.queryOne('SELECT kid_id FROM homeschool_rewards WHERE kid_id = ?', ['son'])
  if (!rewards) {
    await db.run('INSERT INTO homeschool_rewards (kid_id, stars, points, lessons_completed, updated_at) VALUES (?, ?, ?, ?, ?)', [
      'son',
      0,
      0,
      0,
      nowIso(),
    ])
  }
  await seedTodaySheets(db)
}

export async function readSettings(db: Db): Promise<HomeschoolSettings & { interestTheme: string }> {
  await ensureHomeschool(db)
  const row = await db.queryOne('SELECT * FROM homeschool_settings WHERE id = ?', ['current'])
  return {
    curriculumFolderUrl: String(row?.curriculum_folder_url ?? ''),
    rewardsSheetUrl: String(row?.rewards_sheet_url ?? ''),
    printerName: String(row?.printer_name ?? 'Home printer'),
    printerNotes: String(row?.printer_notes ?? ''),
    printBridgeUrl: String(row?.print_bridge_url ?? ''),
    interestTheme: String(row?.interest_theme ?? DEFAULT_INTEREST_THEME),
  }
}

export async function readRewards(db: Db): Promise<HomeschoolRewards> {
  await ensureHomeschool(db)
  const settings = await readSettings(db)
  const row = await db.queryOne('SELECT * FROM homeschool_rewards WHERE kid_id = ?', ['son'])
  const stars = Number(row?.stars ?? 0)
  return {
    kidId: 'son',
    stars,
    points: Number(row?.points ?? 0),
    lessonsCompleted: Number(row?.lessons_completed ?? 0),
    interestTheme: settings.interestTheme,
    projects: projectsForStars(stars),
  }
}

export async function listSheets(db: Db, date = todayInPt()): Promise<HomeschoolSheet[]> {
  await ensureHomeschool(db)
  if (date === todayInPt()) await seedTodaySheets(db)
  const rows = await db.query('SELECT * FROM homeschool_sheets WHERE sheet_date = ? ORDER BY kid_id ASC', [date])
  return rows.map(sheetFromRow)
}

async function readTopics(db: Db): Promise<Array<{ id: string; title: string; notes: string; status: string }>> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS homeschool_topics (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `)
  return (await db.query('SELECT * FROM homeschool_topics ORDER BY title ASC')).map((row) => ({
    id: String(row.id),
    title: String(row.title),
    notes: String(row.notes ?? ''),
    status: String(row.status),
  }))
}

export async function readStudio(db: Db, date = todayInPt()): Promise<HomeschoolStudioState> {
  const settings = await readSettings(db)
  return {
    today: date,
    kids: HOMESCHOOL_KID_PROFILES,
    sheets: await listSheets(db, date),
    rewards: await readRewards(db),
    topics: await readTopics(db),
    settings: {
      curriculumFolderUrl: settings.curriculumFolderUrl,
      rewardsSheetUrl: settings.rewardsSheetUrl,
      printerName: settings.printerName,
      printerNotes: settings.printerNotes,
      printBridgeUrl: settings.printBridgeUrl,
    },
  }
}

async function audit(db: Db, actor: ModuleActor, action: 'create' | 'update' | 'complete' | 'configure', entityType: string, entityId: string, summary: string, after?: unknown) {
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: 'homeschool',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    after,
    summary,
  })
}

export async function upsertSheet(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<HomeschoolSheet | { error: string; status: number }> {
  await ensureHomeschool(db)
  const kidRaw = String(input.kidId ?? input.kid ?? '')
  if (!isHomeschoolKidId(kidRaw)) return { error: 'invalid_kid', status: 400 }
  const date = typeof input.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : todayInPt()
  const fallback = defaultSheet(kidRaw, date)
  const content: HomeschoolSheetContent = {
    kidId: kidRaw,
    date,
    title: cleanText(input.title, 80) || fallback.title,
    durationMinutes: typeof input.durationMinutes === 'number' ? input.durationMinutes : fallback.durationMinutes,
    letterOfTheDay: cleanText(input.letterOfTheDay, 2) || fallback.letterOfTheDay,
    checklist: parseTasks(input.checklist, fallback.checklist),
    workspacePrompt: cleanText(input.workspacePrompt, 240) || fallback.workspacePrompt,
    bonusExercises: kidRaw === 'cameron' ? parseTasks(input.bonusExercises, fallback.bonusExercises) : parseTasks(input.bonusExercises, []),
    sourceNote: cleanText(input.sourceNote ?? input.sourceUrl, 240) || fallback.sourceNote,
  }
  if (kidRaw === 'cameron' && content.bonusExercises.length === 0) content.bonusExercises = fallback.bonusExercises
  const existing = await db.queryOne('SELECT * FROM homeschool_sheets WHERE sheet_date = ? AND kid_id = ?', [date, kidRaw])
  const at = nowIso()
  const source = actor.kind === 'bot' ? actor.botId : 'family'
  if (existing) {
    await db.run('UPDATE homeschool_sheets SET title = ?, payload = ?, source = ?, updated_at = ? WHERE id = ?', [
      content.title,
      jsonParam(db, content),
      source,
      at,
      String(existing.id),
    ])
    await audit(db, actor, 'update', 'homeschool_sheet', String(existing.id), `${actorLabel(actor)} updated ${kidProfile(kidRaw).name}'s sheet for ${date}`)
    return sheetFromRow((await db.queryOne('SELECT * FROM homeschool_sheets WHERE id = ?', [String(existing.id)]))!)
  }
  const id = uuid()
  await db.run(
    `INSERT INTO homeschool_sheets (id, sheet_date, kid_id, title, payload, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, date, kidRaw, content.title, jsonParam(db, content), source, at, at],
  )
  await audit(db, actor, 'create', 'homeschool_sheet', id, `${actorLabel(actor)} stored ${kidProfile(kidRaw).name}'s sheet for ${date}`)
  return sheetFromRow((await db.queryOne('SELECT * FROM homeschool_sheets WHERE id = ?', [id]))!)
}

export async function saveSettings(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<HomeschoolSettings & { interestTheme: string }> {
  await ensureHomeschool(db)
  const current = await readSettings(db)
  const next = {
    curriculumFolderUrl: input.curriculumFolderUrl === undefined ? current.curriculumFolderUrl : cleanText(input.curriculumFolderUrl, 400),
    rewardsSheetUrl: input.rewardsSheetUrl === undefined ? current.rewardsSheetUrl : cleanText(input.rewardsSheetUrl, 400),
    printerName: input.printerName === undefined ? current.printerName : cleanText(input.printerName, 80) || 'Home printer',
    printerNotes: input.printerNotes === undefined ? current.printerNotes : cleanText(input.printerNotes, 240),
    printBridgeUrl: input.printBridgeUrl === undefined ? current.printBridgeUrl : cleanText(input.printBridgeUrl, 400),
    interestTheme: input.interestTheme === undefined ? current.interestTheme : cleanText(input.interestTheme, 80) || DEFAULT_INTEREST_THEME,
  }
  await db.run(
    `UPDATE homeschool_settings SET curriculum_folder_url = ?, rewards_sheet_url = ?, printer_name = ?, printer_notes = ?, print_bridge_url = ?, interest_theme = ?, updated_at = ?, updated_by = ? WHERE id = ?`,
    [next.curriculumFolderUrl, next.rewardsSheetUrl, next.printerName, next.printerNotes, next.printBridgeUrl, next.interestTheme, nowIso(), actorLabel(actor), 'current'],
  )
  await audit(db, actor, 'configure', 'homeschool_settings', 'current', `${actorLabel(actor)} updated Homeschool Studio settings`, next)
  return next
}

export async function completeLesson(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<HomeschoolRewards | { error: string; status: number }> {
  await ensureHomeschool(db)
  const kidRaw = String(input.kidId ?? 'son')
  if (kidRaw !== 'son') return { error: 'rewards_are_for_son', status: 400 }
  const stars = typeof input.stars === 'number' && input.stars > 0 ? Math.min(5, Math.round(input.stars)) : 1
  const current = await readRewards(db)
  const nextStars = current.stars + stars
  const nextPoints = current.points + stars * 10
  const nextLessons = current.lessonsCompleted + 1
  await db.run('UPDATE homeschool_rewards SET stars = ?, points = ?, lessons_completed = ?, updated_at = ? WHERE kid_id = ?', [
    nextStars,
    nextPoints,
    nextLessons,
    nowIso(),
    'son',
  ])
  await audit(db, actor, 'complete', 'homeschool_rewards', 'son', `${actorLabel(actor)} marked a 20-minute lesson complete`, {
    stars: nextStars,
    points: nextPoints,
  })
  return readRewards(db)
}

export async function sheetsPdf(db: Db, date: string, kid?: string): Promise<{ filename: string; bytes: Buffer } | { error: string; status: number }> {
  const sheets = await listSheets(db, date)
  const selected = kid && kid !== 'both' ? sheets.filter((sheet) => sheet.kidId === kid) : sheets
  if (!selected.length) return { error: 'not_found', status: 404 }
  return {
    filename: `morning-sheets-${date}${kid && kid !== 'both' ? `-${kid}` : ''}.pdf`,
    bytes: buildCombinedPdf(selected.map((sheet) => ({ title: sheet.title, lines: sheetPdfLines(sheet) }))),
  }
}

function sendBytes(res: ServerResponse, status: number, contentType: string, body: Buffer | string, filename?: string) {
  res.statusCode = status
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', contentType)
  if (filename) res.setHeader('Content-Disposition', `inline; filename="${filename}"`)
  res.end(body)
}

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

function queryOf(req: IncomingMessage): URLSearchParams {
  return new URL(req.url || '/', 'http://local').searchParams
}

export async function handleHomeschool(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  await ensureHomeschool(db)
  const url = pathOf(req).replace(/^\/api\/v1/, '/api')
  const method = req.method || 'GET'
  const raw = method === 'GET' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS)
  if (!actor) return
  const date = queryOf(req).get('date') || todayInPt()
  const kid = queryOf(req).get('kid') || undefined

  if (url === '/api/homeschool' && method === 'GET') {
    json(res, 200, await readStudio(db, date))
    return
  }

  if (url === '/api/homeschool/sheets' && method === 'GET') {
    json(res, 200, await listSheets(db, date))
    return
  }
  if (url === '/api/homeschool/sheets' && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) {
      json(res, 400, { error: 'invalid_json' })
      return
    }
    const saved = await upsertSheet(db, actor, body)
    if ('error' in saved) {
      json(res, saved.status, { error: saved.error })
      return
    }
    json(res, 201, saved)
    return
  }

  if ((url === '/api/homeschool/pdf' || url === '/api/homeschool/sheets/pdf') && method === 'GET') {
    const pdf = await sheetsPdf(db, date, kid)
    if ('error' in pdf) {
      json(res, pdf.status, { error: pdf.error })
      return
    }
    sendBytes(res, 200, 'application/pdf', pdf.bytes, pdf.filename)
    return
  }

  if (url === '/api/homeschool/print' && method === 'GET') {
    const sheets = await listSheets(db, date)
    const selected = kid && kid !== 'both' ? sheets.filter((sheet) => sheet.kidId === kid) : sheets
    if (!selected.length) {
      json(res, 404, { error: 'not_found' })
      return
    }
    sendBytes(res, 200, 'text/html; charset=utf-8', sheetPrintHtml(selected, queryOf(req).get('autoprint') !== '0'))
    return
  }

  const sheetMatch = url.match(/^\/api\/homeschool\/sheets\/([^/]+)(\/pdf)?$/)
  if (sheetMatch && method === 'GET') {
    const row = await db.queryOne('SELECT * FROM homeschool_sheets WHERE id = ?', [sheetMatch[1]])
    if (!row) {
      json(res, 404, { error: 'not_found' })
      return
    }
    const sheet = sheetFromRow(row)
    if (sheetMatch[2]) {
      sendBytes(res, 200, 'application/pdf', buildCombinedPdf([{ title: sheet.title, lines: sheetPdfLines(sheet) }]), `${sheet.kidId}-${sheet.date}.pdf`)
      return
    }
    json(res, 200, sheet)
    return
  }

  if ((url === '/api/homeschool/rewards' || url === '/api/homeschool/rewards/complete') && method === 'GET') {
    json(res, 200, await readRewards(db))
    return
  }
  if (url === '/api/homeschool/rewards/complete' && method === 'POST') {
    const body = parseJsonBody(raw) ?? {}
    const saved = await completeLesson(db, actor, body)
    if ('error' in saved) {
      json(res, saved.status, { error: saved.error })
      return
    }
    json(res, 200, saved)
    return
  }
  if (url === '/api/homeschool/rewards' && (method === 'PUT' || method === 'PATCH' || method === 'POST')) {
    const body = parseJsonBody(raw)
    if (!body) {
      json(res, 400, { error: 'invalid_json' })
      return
    }
    if (typeof body.stars === 'number' || typeof body.points === 'number' || typeof body.lessonsCompleted === 'number') {
      const current = await readRewards(db)
      await db.run('UPDATE homeschool_rewards SET stars = ?, points = ?, lessons_completed = ?, updated_at = ? WHERE kid_id = ?', [
        typeof body.stars === 'number' ? body.stars : current.stars,
        typeof body.points === 'number' ? body.points : current.points,
        typeof body.lessonsCompleted === 'number' ? body.lessonsCompleted : current.lessonsCompleted,
        nowIso(),
        'son',
      ])
    }
    if (typeof body.interestTheme === 'string') await saveSettings(db, actor, { interestTheme: body.interestTheme })
    json(res, 200, await readRewards(db))
    return
  }

  if ((url === '/api/homeschool/settings' || url === '/api/homeschool/printer' || url === '/api/homeschool/drive') && method === 'GET') {
    json(res, 200, await readSettings(db))
    return
  }
  if ((url === '/api/homeschool/settings' || url === '/api/homeschool/printer' || url === '/api/homeschool/drive') && (method === 'PUT' || method === 'PATCH' || method === 'POST')) {
    const body = parseJsonBody(raw)
    if (!body) {
      json(res, 400, { error: 'invalid_json' })
      return
    }
    json(res, 200, await saveSettings(db, actor, body))
    return
  }

  json(res, 404, { error: 'not_found' })
}
