import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { ensureBuySell } from './buysell.ts'
import { ensureHealthcare } from './healthcare.ts'
import { ensureHomeschool, listSheets } from './homeschool.ts'
import { ensureMaintenance, surfaceDueMaintenance } from './maintenance.ts'
import { ensureTrips } from './trips.ts'
import { nowIso, todayInPt } from './util.ts'

type Owner = 'bruce' | 'summer' | 'shared'
type Timeframe = 'today' | 'this_week' | 'before_dec_31' | 'january' | 'feb_march' | 'someday'

type SeedTodo = {
  id: string
  title: string
  owner: Owner
  dueDate: string | null
  timeframe: Timeframe
  tags: string[]
  notes?: string
  priority?: 'high' | 'normal' | 'low'
  module?: string
  moduleId?: string
}

const SEED_ID = 'summer-todo-tracker-v1'

const TODOS: SeedTodo[] = [
  { id: 'st-peloton', title: 'Post Peloton ($275) on FB Marketplace', owner: 'shared', dueDate: '2026-12-21', timeframe: 'today', tags: ['sell', 'buysell'], priority: 'high', module: 'buysell', moduleId: 'st-listing-peloton' },
  { id: 'st-thule', title: 'Post Thule Chariot Cheetah Double ($200) on FB Marketplace', owner: 'shared', dueDate: '2026-12-21', timeframe: 'today', tags: ['sell', 'buysell'], priority: 'high', module: 'buysell', moduleId: 'st-listing-thule' },
  { id: 'st-fossil', title: 'Finish the Fossil math test (~50% done)', owner: 'summer', dueDate: '2026-12-21', timeframe: 'today', tags: ['homeschool'], priority: 'high', module: 'homeschool', moduleId: 'st-homeschool-fossil' },
  { id: 'st-xmas-traditions', title: 'Plan intentional Christmas Eve & Christmas Day traditions (wet-felted ornaments, Christmas lights night walk with hot cocoa)', owner: 'summer', dueDate: '2026-12-25', timeframe: 'this_week', tags: ['home'], module: 'trips', moduleId: 'st-trip-xmas-walk' },
  { id: 'st-wrap', title: 'Wrap presents & buy Christmas candy', owner: 'summer', dueDate: '2026-12-25', timeframe: 'before_dec_31', tags: ['errand'], priority: 'high' },
  { id: 'st-parents', title: "Stop by Bruce's parents' house for kids' gifts", owner: 'shared', dueDate: '2026-12-31', timeframe: 'before_dec_31', tags: ['errand'] },
  { id: 'st-potato', title: 'Make potato salad for Sun Dec 27 Tazdale family dinner in Detroit, OR', owner: 'summer', dueDate: '2026-12-27', timeframe: 'before_dec_31', tags: ['home'] },
  { id: 'st-powells', title: "Pick up Powell's Books order #100015563375 on Hawthorne (held until Jan 2)", owner: 'summer', dueDate: '2027-01-02', timeframe: 'before_dec_31', tags: ['errand'] },
  { id: 'st-library', title: 'Return Sandy library book & check fees', owner: 'summer', dueDate: '2026-12-31', timeframe: 'before_dec_31', tags: ['errand'] },
  { id: 'st-quilt', title: 'Finish the quilt', owner: 'summer', dueDate: '2026-12-31', timeframe: 'before_dec_31', tags: ['home'] },
  { id: 'st-molly', title: 'Get together with neighbor Molly over Christmas break', owner: 'summer', dueDate: '2026-12-31', timeframe: 'before_dec_31', tags: ['home'] },
  { id: 'st-rosemary', title: 'Rosemary\'s Circle Round consignment appt Wed Dec 30 12:30–1 PM (3808 N Williams Ave #120, ~20 items size 2–3y)', owner: 'summer', dueDate: '2026-12-30', timeframe: 'before_dec_31', tags: ['sell', 'buysell', 'appointment'], module: 'buysell', moduleId: 'st-consign-rosemary' },
  { id: 'st-allie', title: 'Text Allie to schedule bike drop-off', owner: 'summer', dueDate: '2026-12-31', timeframe: 'before_dec_31', tags: ['errand'] },
  { id: 'st-katie', title: 'Supplies for frozen cinnamon rolls with Katie', owner: 'summer', dueDate: '2026-12-31', timeframe: 'before_dec_31', tags: ['errand'] },
  { id: 'st-annon-compound', title: 'Compounded $ for Annon', owner: 'summer', dueDate: '2026-12-31', timeframe: 'before_dec_31', tags: ['home'] },
  { id: 'st-reunion', title: 'Reunion step-away coaching / hand off class reunion duties', owner: 'summer', dueDate: '2027-01-04', timeframe: 'january', tags: ['home'] },
  { id: 'st-timberline-plan', title: 'Confirm Timberline plan (Jan 24–27) & roof rack rental', owner: 'shared', dueDate: '2027-01-24', timeframe: 'january', tags: ['trips'], priority: 'high', module: 'trips', moduleId: 'st-trip-timberline' },
  { id: 'st-lantern', title: 'Timberline lantern stroll', owner: 'shared', dueDate: '2027-01-25', timeframe: 'january', tags: ['trips'], module: 'trips', moduleId: 'st-trip-lantern' },
  { id: 'st-chains', title: 'Snow chains / snow socks for 2026 Toyota Sienna (needed before Dec 24 Detroit OR drive & Jan 24 Timberline)', owner: 'bruce', dueDate: '2026-12-24', timeframe: 'before_dec_31', tags: ['buysell', 'maintenance'], priority: 'high', module: 'maintenance', moduleId: 'st-maint-chains' },
  { id: 'st-boots', title: 'Boots & skins for Annon', owner: 'summer', dueDate: '2027-01-24', timeframe: 'january', tags: ['buysell'], module: 'buysell', moduleId: 'st-search-boots' },
  { id: 'st-ato', title: 'Ato shoes/socks/lifejacket', owner: 'summer', dueDate: '2027-01-24', timeframe: 'january', tags: ['errand'] },
  { id: 'st-bruce-shoes', title: 'Two pairs of shoes for Bruce', owner: 'bruce', dueDate: '2027-01-24', timeframe: 'january', tags: ['errand'] },
  { id: 'st-toyota', title: 'Toyota maintenance before snow trip', owner: 'bruce', dueDate: '2027-01-20', timeframe: 'january', tags: ['maintenance'], priority: 'high', module: 'maintenance', moduleId: 'st-maint-toyota' },
  { id: 'st-potty', title: "Potty train Luke during Bruce's time off (leaning before Timberline)", owner: 'shared', dueDate: '2027-01-24', timeframe: 'january', tags: ['home'] },
  { id: 'st-blanket', title: 'Plan blanket with Grandma using linen sheet', owner: 'summer', dueDate: '2027-01-31', timeframe: 'january', tags: ['home'] },
  { id: 'st-insurance', title: 'Talk with Bruce about future insurance changes (Regence vs. Kaiser) + PCP/dentist/medical catch-up', owner: 'shared', dueDate: '2027-01-31', timeframe: 'january', tags: ['healthcare'], priority: 'high', module: 'healthcare', moduleId: 'st-health-insurance' },
  { id: 'st-hsa', title: 'Move HSA from Ameriflex to a more usable system', owner: 'summer', dueDate: '2027-01-31', timeframe: 'january', tags: ['healthcare'] },
  { id: 'st-trust', title: 'Finish funding the trust', owner: 'shared', dueDate: '2027-01-31', timeframe: 'january', tags: ['home'] },
  { id: 'st-yubi', title: 'Finish setting up YubiKeys for password security', owner: 'shared', dueDate: '2027-01-31', timeframe: 'january', tags: ['home'] },
  { id: 'st-soap', title: 'Make laundry soap', owner: 'summer', dueDate: '2027-01-15', timeframe: 'january', tags: ['home'] },
  { id: 'st-sinking', title: 'Create home maintenance sinking fund (1% of home value)', owner: 'shared', dueDate: '2027-01-31', timeframe: 'january', tags: ['home', 'maintenance'] },
  { id: 'st-friend-40', title: "Best friend's 40th (Feb 9 — Corvallis riverfront lantern walk vs. two-family walk)", owner: 'summer', dueDate: '2027-02-09', timeframe: 'feb_march', tags: ['trips'], module: 'trips', moduleId: 'st-trip-friend-40' },
  { id: 'st-anne', title: "Anne Marie's 40th idea (Timberline XC outing w/ drinks & croissants)", owner: 'summer', dueDate: '2027-02-28', timeframe: 'feb_march', tags: ['trips'], module: 'trips', moduleId: 'st-trip-anne' },
  { id: 'st-bruce-bday', title: "Bruce's birthday (Mar 24 — water rescue expert training drill for Annon, Summer, Bruce)", owner: 'shared', dueDate: '2027-03-24', timeframe: 'feb_march', tags: ['trips'], module: 'trips', moduleId: 'st-trip-bruce-bday' },
  { id: 'st-priscilla', title: 'Call Priscilla to plan March birthday (Bend trip or silent disco)', owner: 'summer', dueDate: '2027-03-15', timeframe: 'feb_march', tags: ['trips'], module: 'trips', moduleId: 'st-trip-priscilla' },
  { id: 'st-bend', title: 'Plan Bend trip in more detail & validate Bend trip in Feb', owner: 'summer', dueDate: '2027-02-15', timeframe: 'feb_march', tags: ['trips'], module: 'trips', moduleId: 'st-trip-bend' },
  { id: 'st-newport', title: 'Plan Newport trip in more detail', owner: 'summer', dueDate: '2027-03-31', timeframe: 'feb_march', tags: ['trips'], module: 'trips', moduleId: 'st-trip-newport' },
  { id: 'st-gmail', title: 'Gmail inbox zero + gather paid/followed program PDFs (Swim Babies, Mary Sherry art week, Minimalist Mom)', owner: 'summer', dueDate: null, timeframe: 'someday', tags: ['home'] },
  { id: 'st-photos', title: 'Photos backup -> organize -> wall prints -> photo books', owner: 'summer', dueDate: null, timeframe: 'someday', tags: ['home'] },
  { id: 'st-homeschool-topics', title: 'Homeschool topics (Kathleen Hema sex ed, budgeting specifics, traditions like national anthem, music & dance curriculum)', owner: 'summer', dueDate: null, timeframe: 'someday', tags: ['homeschool'], module: 'homeschool', moduleId: 'st-homeschool-topics' },
  { id: 'st-wishlist', title: 'Prioritized buy wish list', owner: 'summer', dueDate: null, timeframe: 'someday', tags: ['buysell'] },
  { id: 'st-ipad', title: 'Lock down iPad apps & bad channels (Screen Time / Content & Privacy Restrictions)', owner: 'summer', dueDate: null, timeframe: 'someday', tags: ['home'] },
  { id: 'st-journal', title: 'Summer journal writing', owner: 'summer', dueDate: null, timeframe: 'someday', tags: ['home'] },
  { id: 'st-garage', title: 'Garage cleanup day (give away 100 items)', owner: 'shared', dueDate: null, timeframe: 'someday', tags: ['sell', 'home'] },
]

function tagsParam(db: Db, tags: string[]) {
  return db.dialect === 'sqlite' ? jsonParam(db, tags) : `{${tags.join(',')}}`
}

function ownerDb(owner: Owner): string | null {
  return owner === 'shared' ? null : owner
}

async function insertTodo(db: Db, todo: SeedTodo, at: string): Promise<void> {
  const existing = await db.queryOne('SELECT id FROM module_items WHERE id = ?', [todo.id])
  if (existing) return
  await db.run(
    `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, updated_by_kind, updated_by_person, created_at, updated_at)
     VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, ?, 1, 'system', NULL, 'system', NULL, ?, ?)`,
    [
      todo.id,
      todo.title,
      tagsParam(db, todo.tags),
      jsonParam(db, {
        priority: todo.priority ?? 'normal',
        dueDate: todo.dueDate,
        timeframe: todo.timeframe,
        notes: todo.notes ?? '',
        module: todo.module ?? null,
        moduleId: todo.moduleId ?? null,
        seed: SEED_ID,
      }),
      ownerDb(todo.owner),
      at,
      at,
    ],
  )
}

async function seedBuySell(db: Db, at: string): Promise<void> {
  await ensureBuySell(db)
  const listings = [
    { id: 'st-listing-peloton', title: 'Peloton', price: 275, description: 'Active listing from Summer tracker. Post on FB Marketplace.' },
    { id: 'st-listing-thule', title: 'Thule Chariot Cheetah Double', price: 200, description: 'Active listing from Summer tracker. Post on FB Marketplace.' },
  ]
  for (const listing of listings) {
    const existing = await db.queryOne('SELECT id FROM sale_listings WHERE id = ?', [listing.id])
    if (existing) continue
    await db.run(
      `INSERT INTO sale_listings (id, title, description, sale_price_usd, pickup_location, status, dispatch_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'drafted', NULL, ?, ?)`,
      [listing.id, listing.title, listing.description, listing.price, 'Address-protected pickup', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
    )
  }
  const searches = [
    { id: 'st-search-chains', title: 'Snow chains / snow socks for 2026 Toyota Sienna', budget: 180 },
    { id: 'st-search-boots', title: 'Boots & skins for Annon', budget: 250 },
  ]
  for (const search of searches) {
    const existing = await db.queryOne('SELECT id FROM buy_searches WHERE id = ?', [search.id])
    if (existing) continue
    await db.run(
      `INSERT INTO buy_searches (id, title, sources, budget_usd, urgency, timing, outreach_status, outreach_notes, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'hunting', ?, ?)`,
      [search.id, search.title, jsonParam(db, ['facebook', 'craigslist', 'local']), search.budget, 'soon', 'Needed before snow travel', 'none', 'Seeded from Summer tracker.', at, at],
    )
  }
}

async function seedTrips(db: Db, at: string): Promise<void> {
  await ensureTrips(db)
  const trips = [
    { id: 'st-trip-timberline', title: 'Timberline trip', start: '2027-01-24', end: '2027-01-27', notes: 'Confirm plan and roof rack rental.' },
    { id: 'st-trip-lantern', title: 'Timberline lantern stroll', start: '2027-01-25', end: '2027-01-25', notes: 'During the Timberline stay.' },
    { id: 'st-trip-xmas-walk', title: 'Christmas lights night walk with hot cocoa', start: '2026-12-24', end: '2026-12-25', notes: 'Part of Christmas Eve and Christmas Day traditions.' },
    { id: 'st-trip-friend-40', title: "Best friend's 40th lantern walk", start: '2027-02-09', end: '2027-02-09', notes: 'Corvallis riverfront lantern walk vs. two-family walk.' },
    { id: 'st-trip-anne', title: "Anne Marie's 40th Timberline XC outing", start: '2027-02-20', end: '2027-02-20', notes: 'Timberline XC outing with drinks and croissants.' },
    { id: 'st-trip-bend', title: 'Bend trip', start: '2027-02-16', end: '2027-02-18', notes: 'Validate and plan the February Bend trip in more detail.' },
    { id: 'st-trip-priscilla', title: "Priscilla's March birthday", start: '2027-03-15', end: '2027-03-15', notes: 'Bend trip or silent disco.' },
    { id: 'st-trip-bruce-bday', title: "Bruce's birthday water rescue drill", start: '2027-03-24', end: '2027-03-24', notes: 'Water rescue expert training drill.' },
    { id: 'st-trip-newport', title: 'Newport trip', start: '2027-03-20', end: '2027-03-22', notes: 'Plan the Newport trip in more detail.' },
  ]
  for (const trip of trips) {
    const existing = await db.queryOne('SELECT id FROM trip_items WHERE id = ?', [trip.id])
    if (existing) continue
    await db.run(
      `INSERT INTO trip_items (id, title, status, start_date, end_date, cost_usd, ambition_id, calendar_sync_status, notes, created_at, updated_at)
       VALUES (?, ?, 'in_works', ?, ?, 0, NULL, 'queued_for_calendar', ?, ?, ?)`,
      [trip.id, trip.title, trip.start, trip.end, trip.notes, at, at],
    )
  }
}

async function seedHomeschool(db: Db): Promise<void> {
  await ensureHomeschool(db)
  await db.exec(`
    CREATE TABLE IF NOT EXISTS homeschool_topics (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `)
  const topics = [
    { id: 'st-homeschool-fossil', title: 'Finish the Fossil math test', notes: 'About 50% done.' },
    { id: 'st-topic-hema', title: 'Kathleen Hema sex ed', notes: 'Upcoming curriculum topic.' },
    { id: 'st-topic-budget', title: 'Budgeting specifics', notes: 'Upcoming curriculum topic.' },
    { id: 'st-topic-anthem', title: 'Traditions like national anthem', notes: 'Upcoming curriculum topic.' },
    { id: 'st-topic-music', title: 'Music & dance curriculum', notes: 'Upcoming curriculum topic.' },
  ]
  const at = nowIso()
  for (const topic of topics) {
    const existing = await db.queryOne('SELECT id FROM homeschool_topics WHERE id = ?', [topic.id])
    if (!existing) {
      await db.run('INSERT INTO homeschool_topics (id, title, notes, status, updated_at) VALUES (?, ?, ?, ?, ?)', [topic.id, topic.title, topic.notes, 'open', at])
    }
  }
  const sheets = await listSheets(db, todayInPt())
  const son = sheets.find((sheet) => sheet.kidId === 'son')
  if (son && !son.checklist.some((task) => task.label.includes('Fossil math test'))) {
    const next = {
      ...son,
      checklist: [...son.checklist, { id: 'st-homeschool-fossil', label: 'Finish the Fossil math test (~50% done)' }],
    }
    await db.run('UPDATE homeschool_sheets SET payload = ?, updated_at = ? WHERE id = ?', [jsonParam(db, next), at, son.id])
  }
}

async function seedHealthcare(db: Db, at: string): Promise<void> {
  await ensureHealthcare(db)
  await db.run(
    `UPDATE health_insurance_rows SET notes = ?, template = 0 WHERE category = 'Open questions'`,
    ['Talk with Bruce about future insurance changes (Regence vs. Kaiser) and PCP/dentist/medical catch-up for the whole family.'],
  )
  const existing = await db.queryOne('SELECT id FROM health_visits WHERE id = ?', ['st-health-insurance'])
  if (!existing) {
    await db.run(
      `INSERT INTO health_visits (id, person_id, kind, title, last_visit, next_due_date, notes, template, updated_at)
       VALUES (?, 'summer', 'follow_up', ?, NULL, '2027-01-31', ?, 0, ?)`,
      ['st-health-insurance', 'Family PCP / dentist / medical catch-up', 'Tied to the Regence vs Kaiser discussion.', at],
    )
  }
}

async function seedMaintenance(db: Db, at: string): Promise<void> {
  await ensureMaintenance(db)
  const items = [
    { id: 'st-maint-toyota', asset: '2026 Toyota Sienna', task: 'Pre-snow-trip maintenance', due: '2027-01-20', todo: 'st-toyota' },
    { id: 'st-maint-chains', asset: '2026 Toyota Sienna', task: 'Snow chains / snow socks check', due: '2026-12-24', todo: 'st-chains' },
  ]
  for (const item of items) {
    const existing = await db.queryOne('SELECT id FROM maintenance_items WHERE id = ?', [item.id])
    if (existing) continue
    await db.run(
      `INSERT INTO maintenance_items (id, asset_name, task, category, interval_days, last_completed_date, next_due_date, lead_window_days, assigned_to, notes, status, calendar_sync_status, snoozed_until, todo_id, created_at, updated_at)
       VALUES (?, ?, ?, 'vehicles', 365, NULL, ?, 21, 'bruce', ?, 'active', 'queued_for_calendar', NULL, ?, ?, ?)`,
      [item.id, item.asset, item.task, item.due, 'Seeded from Summer tracker.', item.todo, at, at],
    )
  }
  await surfaceDueMaintenance(db)
}

export async function readHomeschoolTopics(db: Db): Promise<Array<{ id: string; title: string; notes: string; status: string }>> {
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

export async function ensureSummerTracker(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `)
  const applied = await db.queryOne('SELECT id FROM hub_seeds WHERE id = ?', [SEED_ID])
  const at = nowIso()
  if (!applied) {
    for (const todo of TODOS) await insertTodo(db, todo, at)
    await seedBuySell(db, at)
    await seedTrips(db, at)
    await seedHomeschool(db)
    await seedHealthcare(db, at)
    await seedMaintenance(db, at)
    await db.run('INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)', [SEED_ID, at])
  } else {
    await seedBuySell(db, at)
    await seedTrips(db, at)
    await seedHomeschool(db)
    await seedHealthcare(db, at)
    await seedMaintenance(db, at)
  }
  for (const todo of TODOS.filter((item) => item.id === 'st-toyota' || item.id === 'st-chains')) {
    const maintenance = todo.moduleId ? await db.queryOne('SELECT last_completed_date FROM maintenance_items WHERE id = ?', [todo.moduleId]) : null
    if (maintenance?.last_completed_date) continue
    await db.run('UPDATE module_items SET status = ?, data = ?, updated_at = ? WHERE id = ?', [
      'open',
      jsonParam(db, {
        priority: todo.priority ?? 'normal',
        dueDate: todo.dueDate,
        timeframe: todo.timeframe,
        notes: todo.notes ?? '',
        module: todo.module ?? null,
        moduleId: todo.moduleId ?? null,
        seed: SEED_ID,
      }),
      at,
      todo.id,
    ])
  }
}
