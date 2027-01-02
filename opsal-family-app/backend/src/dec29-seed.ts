import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { nowIso } from './util.ts'

const EVENTS = [
  { id: 'cal-2026-12-29-debit', title: 'Debit Day · Bruce off', date: '2026-12-29', start: null, end: null },
  { id: 'cal-2026-12-29-lessons', title: 'Annon: Morning Lessons – Print Day 8 (j)', date: '2026-12-29', start: '08:00', end: '08:20' },
  { id: 'cal-2026-12-29-tire', title: 'Discount Tire Rotation', date: '2026-12-29', start: '09:30', end: '10:30' },
  { id: 'cal-2026-12-29-bike', title: 'Clean and pack up the bike', date: '2026-12-29', start: '10:30', end: '11:30' },
  { id: 'cal-2026-12-29-fireplace', title: 'Milwaukie Heating & Cooling – Fireplace Inspection', date: '2026-12-29', start: '13:00', end: '15:00' },
  { id: 'cal-2026-12-29-library', title: 'Library Board Games and Chess (La Center Library)', date: '2026-12-29', start: '13:00', end: '16:00' },
  { id: 'cal-2026-12-29-ember', title: 'Green Ember read-aloud: ch. 22–23', date: '2026-12-29', start: '19:30', end: '19:50' },
  { id: 'cal-2026-12-30-circle', title: 'Circle Round Day with Rosemary @ 12:30?', date: '2026-12-30', start: null, end: null },
  { id: 'cal-2026-12-30-lessons', title: 'Annon: Morning Lessons – Print Day 9 (f)', date: '2026-12-30', start: '08:00', end: '08:20' },
  { id: 'cal-2026-12-30-hike', title: 'Salmon Morgan Creek Hike (Brush Prairie, WA)', date: '2026-12-30', start: '10:30', end: '12:00' },
  { id: 'cal-2026-12-30-rosemary', title: 'Summer Opsal and Circle Round (3808 N Williams Ave #120)', date: '2026-12-30', start: '12:30', end: '13:00' },
  { id: 'cal-2026-12-30-ember', title: 'Green Ember read-aloud: ch. 24', date: '2026-12-30', start: '19:30', end: '19:50' },
  { id: 'cal-2026-12-31-lessons', title: 'Annon: Morning Lessons – Print Day 10 (k)', date: '2026-12-31', start: '08:00', end: '08:20' },
  { id: 'cal-2026-12-31-ember', title: 'Green Ember read-aloud: ch. 25', date: '2026-12-31', start: '19:30', end: '19:50' },
  { id: 'cal-2027-01-01-shift', title: 'Bruce Work Station 20', date: '2027-01-01', start: null, end: null, notes: '7:00 AM 24-hour shift · TVF&R Station 20, Newberg' },
  { id: 'cal-2027-01-01-ember', title: 'Green Ember read-aloud: day off (optional catch-up)', date: '2027-01-01', start: '19:30', end: '19:50' },
] as const

const TODOS = [
  { id: 'dec29-fireplace', title: 'Fireplace fixing' },
  { id: 'dec29-drywall', title: 'Drywall patching & cleaning' },
  { id: 'dec29-irish-dance', title: 'Irish dance' },
  { id: 'dec29-chair-covers', title: 'Chair covers' },
  { id: 'dec29-snow-socks', title: 'Buy snow socks' },
  { id: 'dec29-toyota', title: 'Schedule Toyota maintenance' },
] as const

export async function ensureDec29Seed(db: Db): Promise<void> {
  const at = nowIso()
  for (const event of EVENTS) {
    const existing = await db.queryOne('SELECT id FROM calendar_events WHERE id = ?', [event.id])
    if (existing) continue
    await db.run(
      'INSERT INTO calendar_events (id, title, start_date, end_date, start_time, end_time, notes, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [event.id, event.title, event.date, event.date, event.start, event.end, 'notes' in event ? event.notes : '', 'seed', at],
    )
  }
  const shift = await db.queryOne('SELECT id FROM calendar_shifts WHERE id = ?', ['shift-2027-01-01'])
  if (!shift) {
    await db.run('INSERT INTO calendar_shifts (id, shift_date, label, start_time, end_time, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [
      'shift-2027-01-01',
      '2027-01-01',
      'Bruce Work Station 20',
      '07:00',
      null,
      at,
    ])
  }
  for (const [index, todo] of TODOS.entries()) {
    const existing = await db.queryOne('SELECT id FROM module_items WHERE id = ?', [todo.id])
    if (existing) continue
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, 'summer', 1, 'person', 'summer', NULL, 'person', 'summer', NULL, ?, ?)`,
      [todo.id, todo.title, db.dialect === 'sqlite' ? jsonParam(db, []) : '{}', jsonParam(db, { priority: 'normal', timeframe: 'soon', sortOrder: index + 1, seed: 'dec29' }), at, at],
    )
  }
}
