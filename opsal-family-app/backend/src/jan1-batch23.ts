import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { ensureWishlist } from './wishlist.ts'
import { nowIso, parseJson } from './util.ts'

const SEED_ID = 'jan1-batch23-reconcile'

type OpenItem = {
  id: string
  title: string
  note: string
  scheduledDate?: string
  match: (title: string) => boolean
}

type DoneItem = {
  id: string
  title: string
  completedAt: string
  match: (title: string) => boolean
}

const OPEN_ITEMS: OpenItem[] = [
  {
    id: 'b2-water-rescue',
    title: 'Find a water rescue expert to run a training drill (Annon, Summer, Bruce)',
    note: "Mar 24 (Bruce's birthday)",
    scheduledDate: '2027-03-24',
    match: (title) => /water rescue/i.test(title) || /bruce's birthday/i.test(title),
  },
  { id: 'b2-bend', title: 'Validate Bend trip in Feb', note: 'Feb–Mar · pending since Dec 1', match: (title) => /bend trip/i.test(title) && !/priscilla/i.test(title) },
  { id: 'b2-newport', title: 'Plan the Newport trip in more detail', note: 'Feb–Mar', match: (title) => /newport trip/i.test(title) },
  { id: 'b2-akle', title: 'Make mushroom linen Nordfjord-style akle couch quilt', note: 'Someday', match: (title) => /nordfjord|akle couch quilt/i.test(title) },
  { id: 'b2-gmail', title: 'Gmail — get every inbox to zero (save photos/videos & paid program PDFs)', note: 'Someday', match: (title) => /gmail/i.test(title) },
  { id: 'b2-photos', title: 'Photos — back up, organize, print new wall photos, and make photo books', note: 'Someday', match: (title) => /^photos\b/i.test(title) },
  { id: 'b2-homeschool', title: 'Homeschool topics (Kathleen Hema free preview first, budgeting, traditions, music/dance)', note: 'Someday', match: (title) => /homeschool topics/i.test(title) },
  { id: 'b2-ipad', title: 'Text the iPad from bad channels', note: 'Someday · pending since Sep 19', match: (title) => /ipad/i.test(title) && /channel/i.test(title) },
  { id: 'b2-journal', title: 'Journal writing summer', note: 'Someday · pending since Jul 2', match: (title) => /journal writing/i.test(title) },
  { id: 'b2-lawn', title: 'Reseed the lawn in spring (including thatching and leveling)', note: 'Spring', match: (title) => /reseed the lawn/i.test(title) },
  { id: 'b2-stain', title: 'Stain the fence and possibly stain the concrete in the spring', note: 'Spring', match: (title) => /stain the fence/i.test(title) },
  { id: 'b2-cubbies', title: 'Find and reorder 3 broken plastic refrigerator cubbies', note: 'Someday', match: (title) => /refrigerator cubbies/i.test(title) },
  { id: 'b2-drywall', title: 'Drywall patching & cleaning', note: 'Someday', match: (title) => /drywall patching/i.test(title) },
  { id: 'b2-irish', title: 'Look into Irish dance', note: 'Someday', match: (title) => /irish dance/i.test(title) },
  { id: 'b2-chairs', title: 'Decide on chair covers', note: 'Someday', match: (title) => /chair covers/i.test(title) },
  { id: 'b2-makeup', title: 'Permanent makeup', note: 'Someday', match: (title) => /permanent makeup/i.test(title) },
  { id: 'b2-hubcap', title: 'Tesla hubcap', note: 'Someday', match: (title) => /tesla hubcap/i.test(title) },
  { id: 'b2-legos', title: 'Sell Legos per pound', note: 'Someday', match: (title) => /legos per pound/i.test(title) },
  { id: 'b2-george', title: 'Get leather couch to George', note: 'Someday', match: (title) => /leather couch to george/i.test(title) },
  { id: 'b2-tax', title: 'Set appointment with tax advisor (look into 4547 & estimate tax hit for selling our place in 2027 or 2028)', note: 'Someday', match: (title) => /tax advisor/i.test(title) },
]

const DONE_ITEMS: DoneItem[] = [
  { id: 'b3-molly', title: 'Get together with neighbor Molly over Christmas break', completedAt: '2026-12-30T20:00:00.000Z', match: (title) => /molly/i.test(title) && /together/i.test(title) },
  { id: 'b3-toyota', title: 'Schedule Toyota maintenance', completedAt: '2026-12-30T20:00:00.000Z', match: (title) => /^schedule toyota maintenance\b/i.test(title) },
  { id: 'b3-allie', title: "Text Allie to confirm they're going tomorrow", completedAt: '2026-12-30T20:00:00.000Z', match: (title) => /^text allie\b/i.test(title) },
  { id: 'b3-fireplace', title: 'Fireplace fixing', completedAt: '2026-12-30T20:00:00.000Z', match: (title) => /fireplace fixing/i.test(title) },
  { id: 'b3-priscilla', title: 'Call Priscilla to plan her March birthday', completedAt: '2026-12-30T20:00:00.000Z', match: (title) => /^call priscilla\b/i.test(title) },
  { id: 'b3-garage', title: 'Garage cleanup day — give away 100 items', completedAt: '2026-12-30T20:00:00.000Z', match: (title) => /garage cleanup/i.test(title) },
  { id: 'b3-rosemary', title: "Rosemary's Circle Round consignment appointment", completedAt: '2026-12-30T20:00:00.000Z', match: (title) => /rosemary/i.test(title) && /circle round/i.test(title) },
  { id: 'b3-blanket', title: 'Plan the blanket with Grandma using the linen sheet', completedAt: '2026-12-30T20:00:00.000Z', match: (title) => /blanket with grandma/i.test(title) },
  { id: 'b3-potty', title: "Potty train Luke during a block of Bruce's time off", completedAt: '2027-01-01T20:00:00.000Z', match: (title) => /potty train luke/i.test(title) },
  { id: 'b3-lantern', title: 'Timberline lantern stroll plan', completedAt: '2027-01-01T20:00:00.000Z', match: (title) => /timberline lantern stroll/i.test(title) },
  { id: 'b3-powells', title: "Pick up Powell's Books order", completedAt: '2027-01-01T20:00:00.000Z', match: (title) => /powell'?s books/i.test(title) },
  { id: 'b3-katie', title: 'Get supplies for frozen cinnamon rolls with Katie', completedAt: '2027-01-01T20:00:00.000Z', match: (title) => /cinnamon rolls with katie/i.test(title) },
]

async function insertTodo(db: Db, id: string, title: string, notes: string, scheduledDate: string | null, status: 'open' | 'done', completedAt: string | null): Promise<void> {
  const at = completedAt ?? nowIso()
  await db.run(
    `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
     VALUES (?, 'todos', 'todo', ?, ?, ?, ?, NULL, 1, 'system', NULL, NULL, 'system', NULL, NULL, ?, ?)`,
    [
      id,
      title,
      status,
      db.dialect === 'sqlite' ? jsonParam(db, []) : '{}',
      jsonParam(db, { priority: 'normal', timeframe: 'soon', notes, scheduledDate, completedAt, sortOrder: 850, seed: SEED_ID }),
      at,
      at,
    ],
  )
}

export async function ensureJan1Batch23(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `)
  const applied = await db.queryOne('SELECT id FROM hub_seeds WHERE id = ?', [SEED_ID])
  if (applied) return

  const rows = await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL")
  for (const item of OPEN_ITEMS) {
    const matches = rows.filter((row) => item.match(String(row.title)))
    if (matches.some((row) => String(row.status) === 'done')) continue
    const open = matches.find((row) => String(row.status) !== 'done')
    if (open) {
      if (!item.scheduledDate) continue
      const data = parseJson<Record<string, unknown>>(open.data, {})
      if (typeof data.scheduledDate === 'string' && data.scheduledDate) continue
      await db.run('UPDATE module_items SET data = ? WHERE id = ?', [
        jsonParam(db, { ...data, scheduledDate: item.scheduledDate }),
        String(open.id),
      ])
      continue
    }
    await insertTodo(db, item.id, item.title, item.note, item.scheduledDate ?? null, 'open', null)
  }

  const latest = await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL")
  for (const item of DONE_ITEMS) {
    const matches = latest.filter((row) => item.match(String(row.title)))
    if (matches.some((row) => String(row.status) === 'done')) continue
    const open = matches.find((row) => String(row.status) !== 'done')
    if (open) {
      const data = parseJson<Record<string, unknown>>(open.data, {})
      const completedAt = typeof data.completedAt === 'string' ? data.completedAt : item.completedAt
      await db.run('UPDATE module_items SET status = ?, data = ?, updated_at = ? WHERE id = ?', [
        'done',
        jsonParam(db, { ...data, completedAt }),
        completedAt,
        String(open.id),
      ])
      continue
    }
    await insertTodo(db, item.id, item.title, '', null, 'done', item.completedAt)
  }

  await ensureWishlist(db)
  const knife = await db.queryOne("SELECT id FROM wish_list_items WHERE deleted_at IS NULL AND title LIKE '%serrated knife%'")
  if (!knife) {
    const at = nowIso()
    await db.run(
      `INSERT INTO wish_list_items (id, title, owner_id, estimated_cost_usd, notes, checked, created_at, updated_at, deleted_at)
       VALUES (?, ?, 'summer', NULL, '', 0, ?, ?, NULL)`,
      ['wish-serrated-knife', 'Flat serrated knife', at, at],
    )
  }

  await db.run('INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)', [SEED_ID, nowIso()])
}
