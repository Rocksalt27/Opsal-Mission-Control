import type { IncomingMessage, ServerResponse } from 'node:http'
import { addDays, careStatus, type CareStatus, type HealthRole, type VaccineStatus, type VisitKind } from '../../shared/healthcare.ts'
import { writeAudit, personActor } from './audit.ts'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { actorLabel, authorizeModuleActor, parseJsonBody, readModuleBody, type ModuleActor } from './module-auth.ts'
import { nowIso, todayInPt, uuid } from './util.ts'

export type HealthProfile = {
  id: string
  displayName: string
  role: HealthRole
  ageLabel: string
  pcp: string
  clinic: string
  contact: string
  insuranceId: string
  insuranceNotes: string
  allergies: string
  notes: string
  driveDocUrl: string
  template: boolean
}

export type HealthVisit = {
  id: string
  personId: string
  personName: string
  kind: VisitKind
  title: string
  lastVisit: string | null
  nextDueDate: string | null
  status: CareStatus
  notes: string
  template: boolean
}

export type HealthVaccine = {
  id: string
  personId: string
  personName: string
  vaccine: string
  dose: string
  completedDate: string | null
  plannedTargetDate: string | null
  spacingWindow: string
  clinic: string
  notes: string
  status: VaccineStatus
  template: boolean
}

export type InsuranceRow = {
  id: string
  category: string
  regence: string
  kaiser: string
  notes: string
  template: boolean
}

export type HealthcareState = {
  today: string
  driveFolderUrl: string
  driveFolderLabel: string
  profiles: HealthProfile[]
  visits: HealthVisit[]
  vaccines: HealthVaccine[]
  insurance: InsuranceRow[]
  checklist: Array<{ id: string; title: string; done: boolean; template: boolean }>
  templateLabel: string
}

const BOT_WRITERS = new Set(['healthcare', 'chief-bot', 'summer-boss-bot'])
const TEMPLATE_LABEL = 'Template / Awaiting records'

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function dateOf(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}

function roleOf(value: unknown): HealthRole {
  return value === 'parent' ? 'parent' : 'child'
}

function visitKindOf(value: unknown): VisitKind {
  return value === 'well_child' || value === 'physical' || value === 'dental' || value === 'vision' || value === 'follow_up' ? value : 'follow_up'
}

function vaccineStatusOf(value: unknown): VaccineStatus {
  return value === 'completed' || value === 'deferred' || value === 'planned' ? value : 'planned'
}

async function audit(db: Db, actor: ModuleActor, action: 'create' | 'update' | 'complete' | 'configure', entityType: string, entityId: string, summary: string, after?: unknown) {
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: 'healthcare',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    after,
    summary,
  })
}

function profileFromRow(row: Record<string, unknown>): HealthProfile {
  return {
    id: String(row.id),
    displayName: String(row.display_name),
    role: roleOf(row.role),
    ageLabel: String(row.age_label ?? ''),
    pcp: String(row.pcp ?? ''),
    clinic: String(row.clinic ?? ''),
    contact: String(row.contact ?? ''),
    insuranceId: String(row.insurance_id ?? ''),
    insuranceNotes: String(row.insurance_notes ?? ''),
    allergies: String(row.allergies ?? ''),
    notes: String(row.notes ?? ''),
    driveDocUrl: String(row.drive_doc_url ?? ''),
    template: Number(row.template) === 1 || row.template === true,
  }
}

export async function ensureHealthcare(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS health_settings (
      id TEXT PRIMARY KEY,
      drive_folder_url TEXT,
      drive_folder_label TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS health_profiles (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      age_label TEXT,
      pcp TEXT,
      clinic TEXT,
      contact TEXT,
      insurance_id TEXT,
      insurance_notes TEXT,
      allergies TEXT,
      notes TEXT,
      drive_doc_url TEXT,
      template INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS health_visits (
      id TEXT PRIMARY KEY,
      person_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      last_visit TEXT,
      next_due_date TEXT,
      notes TEXT,
      template INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS health_vaccines (
      id TEXT PRIMARY KEY,
      person_id TEXT NOT NULL,
      vaccine TEXT NOT NULL,
      dose TEXT,
      completed_date TEXT,
      planned_target_date TEXT,
      spacing_window TEXT,
      clinic TEXT,
      notes TEXT,
      status TEXT NOT NULL,
      template INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS health_insurance_rows (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      regence TEXT,
      kaiser TEXT,
      notes TEXT,
      template INTEGER NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS health_checklist (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      done INTEGER NOT NULL,
      template INTEGER NOT NULL,
      sort_order INTEGER NOT NULL
    );
  `)

  const settings = await db.queryOne('SELECT id FROM health_settings WHERE id = ?', ['current'])
  const at = nowIso()
  if (!settings) {
    await db.run('INSERT INTO health_settings (id, drive_folder_url, drive_folder_label, updated_at) VALUES (?, ?, ?, ?)', [
      'current',
      '',
      'Family Healthcare folder · awaiting link',
      at,
    ])
  }

  const profileCount = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM health_profiles')
  if (!profileCount || Number(profileCount.n) === 0) {
    const profiles = [
      { id: 'summer', name: 'Summer', role: 'parent', age: 'Parent' },
      { id: 'bruce', name: 'Bruce', role: 'parent', age: 'Parent' },
      { id: 'son', name: 'Son', role: 'child', age: '8' },
      { id: 'child-cameron', name: 'Cameron', role: 'child', age: '4' },
      { id: 'child-luke', name: 'Luke', role: 'child', age: '2.5' },
      { id: 'child-abigail', name: 'Abigail', role: 'child', age: '6 mo' },
    ]
    for (const profile of profiles) {
      await db.run(
        `INSERT INTO health_profiles (id, display_name, role, age_label, pcp, clinic, contact, insurance_id, insurance_notes, allergies, notes, drive_doc_url, template, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          profile.id,
          profile.name,
          profile.role,
          profile.age,
          'Template PCP',
          'Template clinic',
          'Awaiting contact',
          'Awaiting insurance ID',
          TEMPLATE_LABEL,
          'Awaiting allergy notes',
          TEMPLATE_LABEL,
          '',
          at,
        ],
      )
    }
  }

  const visitCount = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM health_visits')
  if (!visitCount || Number(visitCount.n) === 0) {
    const today = todayInPt()
    const people = (await db.query('SELECT id, role FROM health_profiles')).map((row) => ({ id: String(row.id), role: String(row.role) }))
    for (const person of people) {
      const kinds: Array<{ kind: VisitKind; title: string; next: string }> =
        person.role === 'child'
          ? [
              { kind: 'well_child', title: 'Well-child visit', next: addDays(today, 20) },
              { kind: 'dental', title: 'Dental visit', next: addDays(today, 80) },
              { kind: 'vision', title: 'Vision visit', next: addDays(today, -10) },
            ]
          : [
              { kind: 'physical', title: 'Annual physical', next: addDays(today, 45) },
              { kind: 'dental', title: 'Dental visit', next: addDays(today, 12) },
              { kind: 'vision', title: 'Vision visit', next: addDays(today, 120) },
              { kind: 'follow_up', title: 'Preventative PCP follow-up', next: addDays(today, 60) },
            ]
      for (const visit of kinds) {
        await db.run(
          `INSERT INTO health_visits (id, person_id, kind, title, last_visit, next_due_date, notes, template, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
          [uuid(), person.id, visit.kind, visit.title, addDays(today, -300), visit.next, TEMPLATE_LABEL, at],
        )
      }
    }
  }

  const vaccineCount = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM health_vaccines')
  if (!vaccineCount || Number(vaccineCount.n) === 0) {
    const kids = (await db.query("SELECT id FROM health_profiles WHERE role = 'child'")).map((row) => String(row.id))
    const today = todayInPt()
    for (const kid of kids) {
      await db.run(
        `INSERT INTO health_vaccines (id, person_id, vaccine, dose, completed_date, planned_target_date, spacing_window, clinic, notes, status, template, updated_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, 'planned', 1, ?)`,
        [uuid(), kid, 'Custom planned dose', 'Next spaced dose', addDays(today, 40), 'Keep the family spacing window', 'Template clinic', TEMPLATE_LABEL, at],
      )
    }
  }

  const insuranceCount = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM health_insurance_rows')
  if (!insuranceCount || Number(insuranceCount.n) === 0) {
    const rows = [
      ['Monthly premiums', 'Awaiting Regence premium', 'Awaiting Kaiser premium'],
      ['Deductibles / OOP max', 'Awaiting Regence deductible and OOP max', 'Awaiting Kaiser deductible and OOP max'],
      ['PCP / pediatrician continuity', 'Current clinicians stay listed here', 'Check whether current clinicians stay in network'],
      ['Urgent care / ER access', 'Awaiting Regence access notes', 'Awaiting Kaiser access notes'],
      ['Pros', 'Awaiting Regence pros', 'Awaiting Kaiser pros'],
      ['Cons', 'Awaiting Regence cons', 'Awaiting Kaiser cons'],
      ['Open questions', 'Questions for the Healthcare Bot', 'Questions for the Healthcare Bot'],
    ]
    for (const [index, row] of rows.entries()) {
      await db.run('INSERT INTO health_insurance_rows (id, category, regence, kaiser, notes, template, sort_order) VALUES (?, ?, ?, ?, ?, 1, ?)', [
        uuid(),
        row[0],
        row[1],
        row[2],
        TEMPLATE_LABEL,
        index,
      ])
    }
  }

  const checklistCount = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM health_checklist')
  if (!checklistCount || Number(checklistCount.n) === 0) {
    const items = [
      'Confirm current PCP and pediatrician continuity',
      'Compare monthly premiums and OOP max',
      'Map urgent care and ER access',
      'List open questions for the Healthcare Bot',
      'Decide a transition window over the next year',
    ]
    for (const [index, title] of items.entries()) {
      await db.run('INSERT INTO health_checklist (id, title, done, template, sort_order) VALUES (?, ?, 0, 1, ?)', [uuid(), title, index])
    }
  }
}

export async function readHealthcare(db: Db): Promise<HealthcareState> {
  await ensureHealthcare(db)
  const today = todayInPt()
  const settings = await db.queryOne('SELECT * FROM health_settings WHERE id = ?', ['current'])
  const profiles = (await db.query('SELECT * FROM health_profiles')).map(profileFromRow).sort((a, b) => {
    const order = ['summer', 'bruce', 'son', 'child-cameron', 'child-luke', 'child-abigail']
    return order.indexOf(a.id) - order.indexOf(b.id)
  })
  const names = new Map(profiles.map((profile) => [profile.id, profile.displayName]))
  const visits = (await db.query('SELECT * FROM health_visits ORDER BY next_due_date ASC')).map((row) => ({
    id: String(row.id),
    personId: String(row.person_id),
    personName: names.get(String(row.person_id)) ?? String(row.person_id),
    kind: visitKindOf(row.kind),
    title: String(row.title),
    lastVisit: row.last_visit == null ? null : String(row.last_visit),
    nextDueDate: row.next_due_date == null ? null : String(row.next_due_date),
    status: careStatus(row.next_due_date == null ? null : String(row.next_due_date), today),
    notes: String(row.notes ?? ''),
    template: Number(row.template) === 1 || row.template === true,
  }))
  const vaccines = (await db.query('SELECT * FROM health_vaccines ORDER BY person_id ASC, planned_target_date ASC')).map((row) => ({
    id: String(row.id),
    personId: String(row.person_id),
    personName: names.get(String(row.person_id)) ?? String(row.person_id),
    vaccine: String(row.vaccine),
    dose: String(row.dose ?? ''),
    completedDate: row.completed_date == null ? null : String(row.completed_date),
    plannedTargetDate: row.planned_target_date == null ? null : String(row.planned_target_date),
    spacingWindow: String(row.spacing_window ?? ''),
    clinic: String(row.clinic ?? ''),
    notes: String(row.notes ?? ''),
    status: vaccineStatusOf(row.status),
    template: Number(row.template) === 1 || row.template === true,
  }))
  const insurance = (await db.query('SELECT * FROM health_insurance_rows ORDER BY sort_order ASC')).map((row) => ({
    id: String(row.id),
    category: String(row.category),
    regence: String(row.regence ?? ''),
    kaiser: String(row.kaiser ?? ''),
    notes: String(row.notes ?? ''),
    template: Number(row.template) === 1 || row.template === true,
  }))
  const checklist = (await db.query('SELECT * FROM health_checklist ORDER BY sort_order ASC')).map((row) => ({
    id: String(row.id),
    title: String(row.title),
    done: Number(row.done) === 1 || row.done === true,
    template: Number(row.template) === 1 || row.template === true,
  }))
  return {
    today,
    driveFolderUrl: String(settings?.drive_folder_url ?? ''),
    driveFolderLabel: String(settings?.drive_folder_label ?? 'Family Healthcare folder'),
    profiles,
    visits,
    vaccines,
    insurance,
    checklist,
    templateLabel: TEMPLATE_LABEL,
  }
}

export async function saveDrive(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<HealthcareState> {
  await ensureHealthcare(db)
  await db.run('UPDATE health_settings SET drive_folder_url = ?, drive_folder_label = ?, updated_at = ? WHERE id = ?', [
    cleanText(input.driveFolderUrl, 300),
    cleanText(input.driveFolderLabel, 80) || 'Family Healthcare folder',
    nowIso(),
    'current',
  ])
  await audit(db, actor, 'configure', 'health_settings', 'current', `${actorLabel(actor)} updated the Family Healthcare Drive folder`)
  return readHealthcare(db)
}

export async function patchProfile(db: Db, actor: ModuleActor, id: string, input: Record<string, unknown>): Promise<HealthProfile | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM health_profiles WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const profile = profileFromRow(current)
  await db.run(
    `UPDATE health_profiles SET display_name = ?, age_label = ?, pcp = ?, clinic = ?, contact = ?, insurance_id = ?, insurance_notes = ?, allergies = ?, notes = ?, drive_doc_url = ?, template = ?, updated_at = ? WHERE id = ?`,
    [
      cleanText(input.displayName, 40) || profile.displayName,
      cleanText(input.ageLabel, 20) || profile.ageLabel,
      input.pcp != null ? cleanText(input.pcp, 80) : profile.pcp,
      input.clinic != null ? cleanText(input.clinic, 80) : profile.clinic,
      input.contact != null ? cleanText(input.contact, 80) : profile.contact,
      input.insuranceId != null ? cleanText(input.insuranceId, 40) : profile.insuranceId,
      input.insuranceNotes != null ? cleanText(input.insuranceNotes, 160) : profile.insuranceNotes,
      input.allergies != null ? cleanText(input.allergies, 160) : profile.allergies,
      input.notes != null ? cleanText(input.notes, 240) : profile.notes,
      input.driveDocUrl != null ? cleanText(input.driveDocUrl, 300) : profile.driveDocUrl,
      input.template === false ? 0 : profile.template ? 1 : 0,
      nowIso(),
      id,
    ],
  )
  const updated = profileFromRow((await db.queryOne('SELECT * FROM health_profiles WHERE id = ?', [id]))!)
  await audit(db, actor, 'update', 'health_profile', id, `${actorLabel(actor)} updated a health profile`, { id })
  return updated
}

export async function logVisit(db: Db, actor: ModuleActor, id: string, input: Record<string, unknown>): Promise<HealthVisit | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM health_visits WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const today = todayInPt()
  const lastVisit = dateOf(input.lastVisit) ?? today
  const nextDue = dateOf(input.nextDueDate) ?? addDays(lastVisit, 365)
  await db.run('UPDATE health_visits SET last_visit = ?, next_due_date = ?, notes = ?, template = 0, updated_at = ? WHERE id = ?', [
    lastVisit,
    nextDue,
    cleanText(input.notes, 240) || String(current.notes ?? ''),
    nowIso(),
    id,
  ])
  await audit(db, actor, 'complete', 'health_visit', id, `${actorLabel(actor)} logged a preventative visit`)
  const state = await readHealthcare(db)
  return state.visits.find((visit) => visit.id === id)!
}

export async function createVaccine(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<HealthVaccine | { error: string }> {
  const personId = cleanText(input.personId, 40)
  const vaccine = cleanText(input.vaccine, 80)
  if (!personId || !vaccine) return { error: 'person_and_vaccine_required' }
  const id = uuid()
  await db.run(
    `INSERT INTO health_vaccines (id, person_id, vaccine, dose, completed_date, planned_target_date, spacing_window, clinic, notes, status, template, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      id,
      personId,
      vaccine,
      cleanText(input.dose, 40),
      dateOf(input.completedDate),
      dateOf(input.plannedTargetDate),
      cleanText(input.spacingWindow, 80),
      cleanText(input.clinic, 80),
      cleanText(input.notes, 240),
      vaccineStatusOf(input.status),
      nowIso(),
    ],
  )
  await audit(db, actor, 'create', 'health_vaccine', id, `${actorLabel(actor)} added a custom vaccine plan item`)
  return (await readHealthcare(db)).vaccines.find((item) => item.id === id)!
}

export async function patchVaccine(db: Db, actor: ModuleActor, id: string, input: Record<string, unknown>): Promise<HealthVaccine | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM health_vaccines WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  await db.run(
    `UPDATE health_vaccines SET vaccine = ?, dose = ?, completed_date = ?, planned_target_date = ?, spacing_window = ?, clinic = ?, notes = ?, status = ?, template = 0, updated_at = ? WHERE id = ?`,
    [
      cleanText(input.vaccine, 80) || String(current.vaccine),
      input.dose != null ? cleanText(input.dose, 40) : String(current.dose ?? ''),
      input.completedDate !== undefined ? dateOf(input.completedDate) : current.completed_date == null ? null : String(current.completed_date),
      input.plannedTargetDate !== undefined ? dateOf(input.plannedTargetDate) : current.planned_target_date == null ? null : String(current.planned_target_date),
      input.spacingWindow != null ? cleanText(input.spacingWindow, 80) : String(current.spacing_window ?? ''),
      input.clinic != null ? cleanText(input.clinic, 80) : String(current.clinic ?? ''),
      input.notes != null ? cleanText(input.notes, 240) : String(current.notes ?? ''),
      input.status != null ? vaccineStatusOf(input.status) : vaccineStatusOf(current.status),
      nowIso(),
      id,
    ],
  )
  await audit(db, actor, 'update', 'health_vaccine', id, `${actorLabel(actor)} updated a custom vaccine plan item`)
  return (await readHealthcare(db)).vaccines.find((item) => item.id === id)!
}

export async function patchInsurance(db: Db, actor: ModuleActor, id: string, input: Record<string, unknown>): Promise<InsuranceRow | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM health_insurance_rows WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  await db.run('UPDATE health_insurance_rows SET regence = ?, kaiser = ?, notes = ?, template = 0 WHERE id = ?', [
    input.regence != null ? cleanText(input.regence, 200) : String(current.regence ?? ''),
    input.kaiser != null ? cleanText(input.kaiser, 200) : String(current.kaiser ?? ''),
    input.notes != null ? cleanText(input.notes, 200) : String(current.notes ?? ''),
    id,
  ])
  await audit(db, actor, 'update', 'health_insurance', id, `${actorLabel(actor)} updated an insurance comparison row`)
  return (await readHealthcare(db)).insurance.find((item) => item.id === id)!
}

export async function toggleChecklist(db: Db, actor: ModuleActor, id: string): Promise<{ id: string; done: boolean } | { error: string; status: number }> {
  const current = await db.queryOne('SELECT * FROM health_checklist WHERE id = ?', [id])
  if (!current) return { error: 'not_found', status: 404 }
  const done = !(Number(current.done) === 1 || current.done === true)
  await db.run('UPDATE health_checklist SET done = ?, template = 0 WHERE id = ?', [done ? 1 : 0, id])
  await audit(db, actor, 'update', 'health_checklist', id, `${actorLabel(actor)} updated the insurance transition checklist`)
  return { id, done }
}

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

export async function handleHealthcare(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  await ensureHealthcare(db)
  const url = pathOf(req).replace(/^\/api\/v1/, '/api')
  const method = req.method || 'GET'
  const raw = method === 'GET' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS)
  if (!actor) return

  if (url === '/api/healthcare' && method === 'GET') {
    json(res, 200, await readHealthcare(db))
    return
  }
  if ((url === '/api/healthcare/drive' || url === '/api/healthcare/folder') && (method === 'PUT' || method === 'PATCH' || method === 'POST')) {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    json(res, 200, await saveDrive(db, actor, body))
    return
  }
  const profileMatch = url.match(/^\/api\/healthcare\/profiles\/([^/]+)$/)
  if (profileMatch && (method === 'PATCH' || method === 'PUT')) {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const updated = await patchProfile(db, actor, profileMatch[1], body)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  if (url === '/api/healthcare/visits' && method === 'GET') {
    json(res, 200, (await readHealthcare(db)).visits)
    return
  }
  const visitMatch = url.match(/^\/api\/healthcare\/visits\/([^/]+)\/log$/)
  if (visitMatch && method === 'POST') {
    const body = parseJsonBody(raw) ?? {}
    const updated = await logVisit(db, actor, visitMatch[1], body)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  if (url === '/api/healthcare/vaccines' && method === 'GET') {
    json(res, 200, (await readHealthcare(db)).vaccines)
    return
  }
  if (url === '/api/healthcare/vaccines' && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const created = await createVaccine(db, actor, body)
    if ('error' in created) return json(res, 400, created)
    json(res, 201, created)
    return
  }
  const vaccineMatch = url.match(/^\/api\/healthcare\/vaccines\/([^/]+)$/)
  if (vaccineMatch && (method === 'PATCH' || method === 'PUT')) {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const updated = await patchVaccine(db, actor, vaccineMatch[1], body)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  if (url === '/api/healthcare/insurance' && method === 'GET') {
    const state = await readHealthcare(db)
    json(res, 200, { insurance: state.insurance, checklist: state.checklist })
    return
  }
  const insuranceMatch = url.match(/^\/api\/healthcare\/insurance\/([^/]+)$/)
  if (insuranceMatch && (method === 'PATCH' || method === 'PUT')) {
    const body = parseJsonBody(raw)
    if (!body) return json(res, 400, { error: 'invalid_json' })
    const updated = await patchInsurance(db, actor, insuranceMatch[1], body)
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }
  const checkMatch = url.match(/^\/api\/healthcare\/checklist\/([^/]+)$/)
  if (checkMatch && method === 'POST') {
    const updated = await toggleChecklist(db, actor, checkMatch[1])
    if ('error' in updated) return json(res, updated.status, { error: updated.error })
    json(res, 200, updated)
    return
  }

  json(res, 404, { error: 'not_found' })
}
