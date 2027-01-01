import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { nowIso, parseJson } from './util.ts'

const SEED_ID = 'jan1-batch1-reconcile'

type BatchItem = {
  id: string
  title: string
  note: string
  scheduledDate?: string
  match: (title: string) => boolean
}

const ITEMS: BatchItem[] = [
  { id: 'b1-govee-phone', title: "Add Govee lights to Summer's phone", note: 'Carried over from Dec 31', match: (title) => /govee/i.test(title) && /phone/i.test(title) },
  { id: 'b1-library', title: 'Return the Sandy library book and check for library fees', note: 'Carried over from Dec 30', match: (title) => /sandy library/i.test(title) },
  { id: 'b1-thank-you', title: 'Thank-you card for Teresa and Judy Opsal', note: 'Carried over from Dec 30', match: (title) => /thank-you card/i.test(title) && /teresa/i.test(title) },
  { id: 'b1-quilt', title: 'Finish the quilt', note: 'Carried over from Dec 31', match: (title) => /^finish the quilt$/i.test(title) },
  { id: 'b1-peloton', title: 'Post Peloton ($275) on FB Marketplace', note: 'Today', match: (title) => /peloton/i.test(title) && /marketplace|facebook|fb/i.test(title) },
  { id: 'b1-thule', title: 'Post Thule Chariot Cheetah Double ($200) on FB Marketplace', note: 'Today', match: (title) => /thule/i.test(title) && /marketplace|facebook|fb/i.test(title) },
  { id: 'b1-snow-socks', title: 'Buy snow socks', note: 'Soon', match: (title) => /^buy snow socks$/i.test(title) },
  {
    id: 'b1-anne',
    title: "Plan Anne Marie's 40th birthday",
    note: 'Soon · Tue Feb 9 — Jess from Bend coming; Corvallis/Albany restaurant + Misogi sauna gift card',
    match: (title) => /anne marie/i.test(title),
  },
  { id: 'b1-compound', title: 'Compounded $ for Annon', note: 'Soon · pending since Dec 5', match: (title) => /compounded \$ for annon/i.test(title) },
  {
    id: 'b1-fence',
    title: 'Repair temporary fence',
    note: 'Sat Jan 2',
    scheduledDate: '2027-01-02',
    match: (title) => /repair temporary fence/i.test(title) || /^fix broken fence$/i.test(title),
  },
  { id: 'b1-1password', title: 'Troubleshoot 1Password', note: 'Sat Jan 2', scheduledDate: '2027-01-02', match: (title) => /1password/i.test(title) },
  {
    id: 'b1-reunion',
    title: 'Reunion step-away coaching — hand off class reunion duties',
    note: 'Mon Jan 4',
    scheduledDate: '2027-01-04',
    match: (title) => /reunion step-away/i.test(title) || /class reunion/i.test(title),
  },
  { id: 'b1-timberline', title: 'Confirm Timberline plan (Jan 24–27) and roof rack rental', note: 'January', match: (title) => /timberline plan/i.test(title) },
  { id: 'b1-boots', title: 'Boots and skins for Annon', note: 'January', match: (title) => /boots/i.test(title) && /annon/i.test(title) },
  { id: 'b1-ato', title: 'Ato — shoes, socks, lifejacket', note: 'January', match: (title) => /^ato\b/i.test(title) },
  { id: 'b1-bruce-shoes', title: 'Two pairs of shoes for Bruce', note: 'January', match: (title) => /shoes for bruce/i.test(title) },
  {
    id: 'b1-insurance',
    title: 'Talk with Bruce about future insurance changes, primary care doctors, dentist & medical catch-up',
    note: 'January',
    match: (title) => /future insurance changes/i.test(title),
  },
  { id: 'b1-hsa', title: 'Move HSA from Ameriflex to a more usable system', note: 'January', match: (title) => /hsa from ameriflex/i.test(title) },
  { id: 'b1-trust', title: 'Finish funding the trust', note: 'January', match: (title) => /funding the trust/i.test(title) },
  { id: 'b1-yubi', title: 'Finish setting up YubiKeys for password security', note: 'January', match: (title) => /yubikey/i.test(title) },
  { id: 'b1-soap', title: 'Make laundry soap', note: 'Mid-January', match: (title) => /^make laundry soap$/i.test(title) },
  { id: 'b1-sinking', title: 'Create home maintenance sinking fund (1% of home value)', note: 'January', match: (title) => /sinking fund/i.test(title) },
  {
    id: 'b1-govee-left',
    title: 'Troubleshoot or replace Govee lights on left-hand side',
    note: 'January',
    match: (title) => /govee/i.test(title) && /left-hand/i.test(title),
  },
  { id: 'b1-dump', title: 'Dump run', note: 'January', match: (title) => /^dump run$/i.test(title) },
]

function enrichNote(current: string, addition: string): string {
  const note = current.trim()
  if (!note) return addition
  if (note.includes(addition)) return note
  return `${note} · ${addition}`.slice(0, 500)
}

export async function ensureJan1Batch1(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `)
  const applied = await db.queryOne('SELECT id FROM hub_seeds WHERE id = ?', [SEED_ID])
  if (applied) return

  const rows = await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL")
  const at = nowIso()
  for (const item of ITEMS) {
    const matches = rows.filter((row) => item.match(String(row.title)))
    const done = matches.find((row) => String(row.status) === 'done')
    if (done) continue
    const open = matches.find((row) => String(row.status) !== 'done')
    if (open) {
      const data = parseJson<Record<string, unknown>>(open.data, {})
      const next = {
        ...data,
        notes: enrichNote(typeof data.notes === 'string' ? data.notes : '', item.note),
        scheduledDate: item.scheduledDate ?? (typeof data.scheduledDate === 'string' ? data.scheduledDate : null),
      }
      await db.run('UPDATE module_items SET data = ?, updated_at = ? WHERE id = ?', [jsonParam(db, next), at, String(open.id)])
      continue
    }
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, NULL, 1, 'system', NULL, NULL, 'system', NULL, NULL, ?, ?)`,
      [
        item.id,
        item.title,
        db.dialect === 'sqlite' ? jsonParam(db, []) : '{}',
        jsonParam(db, {
          priority: 'normal',
          timeframe: 'soon',
          notes: item.note,
          scheduledDate: item.scheduledDate ?? null,
          sortOrder: 800,
          seed: SEED_ID,
        }),
        at,
        at,
      ],
    )
  }

  await db.run('INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)', [SEED_ID, at])
}
