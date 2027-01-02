import type { IncomingMessage, ServerResponse } from 'node:http'
import snapshotJson from '../../src/data/live-snapshot.json'
import { json, requireMember } from './auth.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { ensureFamilyCalendar } from './family-calendar.ts'
import { ensureFinance, parseFinanceSnapshot, type FinanceSnapshot } from './finance.ts'
import { ensureMeals } from './meals.ts'
import { nowIso, parseJson } from './util.ts'

export type LiveGoal = {
  id: string
  title: string
  saved: number
  target: number
  note: string
}

export type LiveSnapshotFile = {
  updatedAt: string
  calendar: {
    events: Array<{ id: string; title: string; date: string; endDate?: string; startTime: string | null; endTime: string | null; notes?: string }>
    shifts: Array<{ id: string; date: string; label: string; startTime: string | null; endTime: string | null }>
  }
  meals: {
    recipes: Array<{
      id: string
      title: string
      prepMinutes: number | null
      cookMinutes: number | null
      servings: number | null
      ingredients: Array<{ name: string; quantity?: string | null }>
      steps: string[]
      sourceUrl: string | null
    }>
    entries: Array<{ id: string; date: string; slot: string; title: string; notes: string; recipeId: string | null }>
  }
  money: FinanceSnapshot & { goals?: LiveGoal[] }
}

export type LiveStatus = {
  updatedAt: string
  goals: LiveGoal[]
}

const SNAPSHOT = snapshotJson as LiveSnapshotFile

export function readLiveSnapshotFile(): LiveSnapshotFile {
  return SNAPSHOT
}

export async function ensureLiveSnapshot(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS live_snapshot_state (
      id TEXT PRIMARY KEY,
      file_updated_at TEXT NOT NULL,
      display_updated_at TEXT NOT NULL,
      goals TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `)
}

async function writeState(db: Db, fileUpdatedAt: string, displayUpdatedAt: string, goals: LiveGoal[]): Promise<void> {
  const existing = await db.queryOne('SELECT id FROM live_snapshot_state WHERE id = ?', ['current'])
  const at = nowIso()
  if (existing) {
    await db.run(
      'UPDATE live_snapshot_state SET file_updated_at = ?, display_updated_at = ?, goals = ?, applied_at = ? WHERE id = ?',
      [fileUpdatedAt, displayUpdatedAt, jsonParam(db, goals), at, 'current'],
    )
    return
  }
  await db.run(
    'INSERT INTO live_snapshot_state (id, file_updated_at, display_updated_at, goals, applied_at) VALUES (?, ?, ?, ?, ?)',
    ['current', fileUpdatedAt, displayUpdatedAt, jsonParam(db, goals), at],
  )
}

async function applyCalendar(db: Db, snapshot: LiveSnapshotFile): Promise<void> {
  await ensureFamilyCalendar(db)
  const at = nowIso()
  const windowStart = snapshot.updatedAt.slice(0, 10)
  const windowDates = snapshot.calendar.events.filter((event) => event.date >= windowStart).map((event) => event.date)
  if (windowDates.length) {
    const start = windowDates.reduce((min, date) => (date < min ? date : min))
    const end = snapshot.calendar.events
      .filter((event) => event.date >= windowStart)
      .map((event) => event.endDate ?? event.date)
      .reduce((max, date) => (date > max ? date : max))
    await db.run(
      "DELETE FROM calendar_events WHERE source IN ('seed', 'snapshot') AND start_date >= ? AND start_date <= ?",
      [start, end],
    )
  }
  for (const event of snapshot.calendar.events) {
    const existing = await db.queryOne('SELECT id FROM calendar_events WHERE id = ?', [event.id])
    const values = [event.title, event.date, event.endDate ?? event.date, event.startTime, event.endTime, event.notes ?? '', 'snapshot', at, event.id]
    if (existing) {
      await db.run(
        'UPDATE calendar_events SET title = ?, start_date = ?, end_date = ?, start_time = ?, end_time = ?, notes = ?, source = ?, updated_at = ? WHERE id = ?',
        values,
      )
    } else {
      await db.run(
        'INSERT INTO calendar_events (title, start_date, end_date, start_time, end_time, notes, source, updated_at, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        values,
      )
    }
  }
  for (const shift of snapshot.calendar.shifts) {
    const existing = await db.queryOne('SELECT id FROM calendar_shifts WHERE id = ?', [shift.id])
    const values = [shift.date, shift.label, shift.startTime, shift.endTime, at, shift.id]
    if (existing) {
      await db.run('UPDATE calendar_shifts SET shift_date = ?, label = ?, start_time = ?, end_time = ?, updated_at = ? WHERE id = ?', values)
    } else {
      await db.run('INSERT INTO calendar_shifts (shift_date, label, start_time, end_time, updated_at, id) VALUES (?, ?, ?, ?, ?, ?)', values)
    }
  }
}

async function applyMeals(db: Db, snapshot: LiveSnapshotFile): Promise<void> {
  await ensureMeals(db)
  const at = nowIso()
  for (const recipe of snapshot.meals.recipes) {
    const existing = await db.queryOne('SELECT id FROM meal_recipes WHERE id = ?', [recipe.id])
    const values = [
      recipe.title,
      recipe.prepMinutes,
      recipe.cookMinutes,
      recipe.servings,
      jsonParam(db, recipe.ingredients),
      jsonParam(db, recipe.steps),
      recipe.sourceUrl,
      at,
      recipe.id,
    ]
    if (existing) {
      await db.run(
        'UPDATE meal_recipes SET title = ?, prep_minutes = ?, cook_minutes = ?, servings = ?, ingredients = ?, steps = ?, source_url = ?, updated_at = ? WHERE id = ?',
        values,
      )
    } else {
      await db.run(
        `INSERT INTO meal_recipes (title, prep_minutes, cook_minutes, servings, ingredients, steps, source_url, created_at, updated_at, id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [recipe.title, recipe.prepMinutes, recipe.cookMinutes, recipe.servings, jsonParam(db, recipe.ingredients), jsonParam(db, recipe.steps), recipe.sourceUrl, at, at, recipe.id],
      )
    }
  }
  for (const meal of snapshot.meals.entries) {
    const existing = await db.queryOne('SELECT id FROM meal_plan_entries WHERE id = ?', [meal.id])
    if (existing) {
      await db.run(
        'UPDATE meal_plan_entries SET plan_date = ?, slot = ?, title = ?, notes = ?, recipe_id = ?, updated_at = ?, deleted_at = NULL WHERE id = ?',
        [meal.date, meal.slot, meal.title, meal.notes, meal.recipeId, at, meal.id],
      )
      continue
    }
    const dinner = await db.queryOne<{ id: string }>(
      'SELECT id FROM meal_plan_entries WHERE plan_date = ? AND slot = ? AND deleted_at IS NULL',
      [meal.date, meal.slot],
    )
    if (dinner) {
      await db.run('UPDATE meal_plan_entries SET title = ?, notes = ?, recipe_id = ?, updated_at = ? WHERE id = ?', [
        meal.title,
        meal.notes,
        meal.recipeId,
        at,
        dinner.id,
      ])
      continue
    }
    await db.run(
      `INSERT INTO meal_plan_entries (id, plan_date, slot, title, notes, kcal, protein, fat, carbs, recipe_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, ?)`,
      [meal.id, meal.date, meal.slot, meal.title, meal.notes, meal.recipeId, at, at],
    )
  }
}

async function applyMoney(db: Db, snapshot: LiveSnapshotFile): Promise<void> {
  await ensureFinance(db)
  const parsed = parseFinanceSnapshot(snapshot.money)
  if (!parsed) return
  const next = {
    ...parsed,
    accounts: snapshot.money.accounts,
    updatedAt: snapshot.updatedAt,
    updatedBy: 'snapshot',
  }
  await db.run('UPDATE finance_snapshots SET month = ?, payload = ?, updated_at = ?, updated_by = ? WHERE id = ?', [
    next.month,
    jsonParam(db, next),
    next.updatedAt,
    next.updatedBy,
    'current',
  ])
}

export async function applyLiveSnapshot(db: Db, snapshot: LiveSnapshotFile = SNAPSHOT): Promise<boolean> {
  await ensureLiveSnapshot(db)
  const current = await db.queryOne<{ file_updated_at: string }>('SELECT file_updated_at FROM live_snapshot_state WHERE id = ?', ['current'])
  if (current && current.file_updated_at >= snapshot.updatedAt) return false
  await applyCalendar(db, snapshot)
  await applyMeals(db, snapshot)
  await applyMoney(db, snapshot)
  await writeState(db, snapshot.updatedAt, snapshot.updatedAt, snapshot.money.goals ?? [])
  return true
}

export async function bumpLiveUpdated(db: Db): Promise<void> {
  await ensureLiveSnapshot(db)
  const current = await db.queryOne<{ file_updated_at: string; goals: string }>('SELECT file_updated_at, goals FROM live_snapshot_state WHERE id = ?', ['current'])
  const at = nowIso()
  if (!current) {
    await writeState(db, SNAPSHOT.updatedAt, at, SNAPSHOT.money.goals ?? [])
    return
  }
  await db.run('UPDATE live_snapshot_state SET display_updated_at = ?, applied_at = ? WHERE id = ?', [at, at, 'current'])
}

export async function readLiveStatus(db: Db): Promise<LiveStatus> {
  await applyLiveSnapshot(db)
  const row = await db.queryOne<{ display_updated_at: string; goals: string }>('SELECT display_updated_at, goals FROM live_snapshot_state WHERE id = ?', ['current'])
  return {
    updatedAt: row?.display_updated_at ?? SNAPSHOT.updatedAt,
    goals: parseJson<LiveGoal[]>(row?.goals, SNAPSHOT.money.goals ?? []),
  }
}

export async function handleLiveStatus(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  const person = await requireMember(req, res)
  if (!person) return
  json(res, 200, await readLiveStatus(db))
}
