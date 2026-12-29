import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  DEFAULT_MACRO_TARGETS,
  MEAL_SLOTS,
  addMacros,
  emptyMacros,
  formatMacroFactorCopy,
  isMealSlot,
  type MacroTargets,
  type MacroTotals,
  type MealSlot,
} from '../../shared/meal-plan.ts'
import { writeAudit, personActor } from './audit.ts'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { jsonParam } from './db.ts'
import { actorLabel, authorizeModuleActor, parseJsonBody, readModuleBody, type ModuleActor } from './module-auth.ts'
import { nowIso, parseJson, todayInPt, uuid } from './util.ts'

export type RecipeIngredient = { name: string; quantity?: string | null }

export type MealRecipe = {
  id: string
  title: string
  prepMinutes: number | null
  cookMinutes: number | null
  servings: number | null
  ingredients: RecipeIngredient[]
  steps: string[]
  sourceUrl: string | null
  createdAt: string
  updatedAt: string
}

export type MealEntry = {
  id: string
  date: string
  slot: MealSlot
  title: string
  notes: string | null
  macros: MacroTotals
  recipeId: string | null
  recipe: MealRecipe | null
  createdAt: string
  updatedAt: string
}

export type MealDayPlan = {
  date: string
  meals: MealEntry[]
  totals: MacroTotals
  targets: MacroTargets
  copyText: string
}

export type MealPlanState = {
  today: string
  targets: MacroTargets
  days: MealDayPlan[]
  recipes: MealRecipe[]
}

const BOT_WRITERS = new Set(['meal-bot', 'summer-boss-bot', 'chief-bot', 'cal'])

function finite(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return null
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return trimmed.slice(0, max)
}

function macrosFrom(input: Record<string, unknown> | null | undefined, fallback?: MacroTotals): MacroTotals {
  const source = input ?? {}
  const nested = source.macros && typeof source.macros === 'object' ? (source.macros as Record<string, unknown>) : source
  return {
    kcal: finite(nested.kcal) ?? fallback?.kcal ?? 0,
    protein: finite(nested.protein ?? nested.p) ?? fallback?.protein ?? 0,
    fat: finite(nested.fat ?? nested.f) ?? fallback?.fat ?? 0,
    carbs: finite(nested.carbs ?? nested.c) ?? fallback?.carbs ?? 0,
  }
}

function parseTargets(value: unknown): MacroTargets | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const kcal = finite(row.kcal)
  const protein = finite(row.protein ?? row.p)
  const fat = finite(row.fat ?? row.f)
  const carbs = finite(row.carbs ?? row.c)
  if (kcal == null || protein == null || fat == null || carbs == null) return null
  if (kcal < 800 || kcal > 6000 || protein < 0 || fat < 0 || carbs < 0) return null
  return { kcal, protein, fat, carbs }
}

function recipeFromRow(row: Record<string, unknown>): MealRecipe {
  return {
    id: String(row.id),
    title: String(row.title),
    prepMinutes: row.prep_minutes == null ? null : Number(row.prep_minutes),
    cookMinutes: row.cook_minutes == null ? null : Number(row.cook_minutes),
    servings: row.servings == null ? null : Number(row.servings),
    ingredients: parseJson<RecipeIngredient[]>(row.ingredients, []),
    steps: parseJson<string[]>(row.steps, []),
    sourceUrl: row.source_url == null || row.source_url === '' ? null : String(row.source_url),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function parseIngredients(value: unknown): RecipeIngredient[] | null {
  if (value == null) return []
  if (!Array.isArray(value) || value.length > 40) return null
  const out: RecipeIngredient[] = []
  for (const item of value) {
    if (typeof item === 'string') {
      const name = cleanText(item, 80)
      if (!name) return null
      out.push({ name })
      continue
    }
    if (!item || typeof item !== 'object') return null
    const row = item as Record<string, unknown>
    const name = cleanText(row.name, 80)
    if (!name) return null
    out.push({ name, quantity: cleanText(row.quantity, 40) })
  }
  return out
}

function parseSteps(value: unknown): string[] | null {
  if (value == null) return []
  if (!Array.isArray(value) || value.length > 30) return null
  const steps = value.map((step) => cleanText(step, 400))
  if (steps.some((step) => !step)) return null
  return steps as string[]
}

function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, day + days))
  return next.toISOString().slice(0, 10)
}

const HONEY_GARLIC_RECIPE_ID = 'recipe-honey-garlic-chicken'

async function seedStarterPlan(db: Db): Promise<void> {
  const recipeCount = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM meal_recipes WHERE deleted_at IS NULL')
  const at = nowIso()
  if (!recipeCount || Number(recipeCount.n) === 0) {
    await db.run(
      `INSERT INTO meal_recipes (id, title, prep_minutes, cook_minutes, servings, ingredients, steps, source_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        HONEY_GARLIC_RECIPE_ID,
        'Honey garlic chicken thighs',
        10,
        25,
        4,
        jsonParam(db, [
          { name: 'Chicken thighs', quantity: '1.5 lb' },
          { name: 'Honey', quantity: '3 tbsp' },
          { name: 'Soy sauce', quantity: '2 tbsp' },
          { name: 'Garlic', quantity: '4 cloves' },
          { name: 'Rice', quantity: '2 cups cooked' },
          { name: 'Broccoli', quantity: '1 head' },
        ]),
        jsonParam(db, [
          'Pat the chicken dry and season with salt.',
          'Whisk honey, soy sauce, and minced garlic.',
          'Sear the thighs, then simmer in the sauce until cooked through.',
          'Steam the broccoli and serve with rice.',
        ]),
        null,
        at,
        at,
      ],
    )
  }

  const mealCount = await db.queryOne<{ n: number }>('SELECT COUNT(*) as n FROM meal_plan_entries WHERE deleted_at IS NULL')
  if (mealCount && Number(mealCount.n) > 0) return

  const today = todayInPt()
  const tomorrow = addDays(today, 1)
  const starter: Array<{
    date: string
    slot: MealSlot
    title: string
    notes: string
    macros: MacroTotals
    recipeId: string | null
  }> = [
    {
      date: today,
      slot: 'breakfast',
      title: 'Greek yogurt bowl',
      notes: 'Yogurt, berries, and granola already in the fridge.',
      macros: { kcal: 520, protein: 32, fat: 16, carbs: 58 },
      recipeId: null,
    },
    {
      date: today,
      slot: 'lunch',
      title: 'Chicken, rice, and broccoli',
      notes: 'Use the cooked chicken and rice on hand.',
      macros: { kcal: 680, protein: 48, fat: 18, carbs: 78 },
      recipeId: null,
    },
    {
      date: today,
      slot: 'snack',
      title: 'Apple and cheddar',
      notes: 'Grab-and-go while the kids are busy.',
      macros: { kcal: 280, protein: 18, fat: 12, carbs: 28 },
      recipeId: null,
    },
    {
      date: today,
      slot: 'dinner',
      title: 'Honey garlic chicken thighs',
      notes: 'Uses chicken, rice, and broccoli already at home.',
      macros: { kcal: 1103, protein: 45, fat: 40, carbs: 144 },
      recipeId: HONEY_GARLIC_RECIPE_ID,
    },
    {
      date: tomorrow,
      slot: 'breakfast',
      title: 'Eggs and toast',
      notes: 'Simple breakfast from the fridge.',
      macros: { kcal: 480, protein: 28, fat: 22, carbs: 40 },
      recipeId: null,
    },
    {
      date: tomorrow,
      slot: 'lunch',
      title: 'Turkey rice bowl',
      notes: 'Leftover rice plus turkey.',
      macros: { kcal: 640, protein: 46, fat: 16, carbs: 74 },
      recipeId: null,
    },
    {
      date: tomorrow,
      slot: 'snack',
      title: 'Cottage cheese and berries',
      notes: '',
      macros: { kcal: 260, protein: 24, fat: 8, carbs: 22 },
      recipeId: null,
    },
    {
      date: tomorrow,
      slot: 'dinner',
      title: 'Chicken, rice, and broccoli',
      notes: 'Keep dinner simple.',
      macros: { kcal: 1203, protein: 45, fat: 40, carbs: 172 },
      recipeId: null,
    },
  ]

  for (const meal of starter) {
    await db.run(
      `INSERT INTO meal_plan_entries (id, plan_date, slot, title, notes, kcal, protein, fat, carbs, recipe_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uuid(),
        meal.date,
        meal.slot,
        meal.title,
        meal.notes || null,
        meal.macros.kcal,
        meal.macros.protein,
        meal.macros.fat,
        meal.macros.carbs,
        meal.recipeId,
        at,
        at,
      ],
    )
  }
}

export async function ensureMeals(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS meal_settings (
      id TEXT PRIMARY KEY,
      kcal REAL NOT NULL,
      protein REAL NOT NULL,
      fat REAL NOT NULL,
      carbs REAL NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS meal_recipes (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      prep_minutes INTEGER,
      cook_minutes INTEGER,
      servings INTEGER,
      ingredients TEXT NOT NULL,
      steps TEXT NOT NULL,
      source_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE IF NOT EXISTS meal_plan_entries (
      id TEXT PRIMARY KEY,
      plan_date TEXT NOT NULL,
      slot TEXT NOT NULL,
      title TEXT NOT NULL,
      notes TEXT,
      kcal REAL NOT NULL DEFAULT 0,
      protein REAL NOT NULL DEFAULT 0,
      fat REAL NOT NULL DEFAULT 0,
      carbs REAL NOT NULL DEFAULT 0,
      recipe_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
  `)
  const settings = await db.queryOne('SELECT id FROM meal_settings WHERE id = ?', ['current'])
  if (!settings) {
    await db.run('INSERT INTO meal_settings (id, kcal, protein, fat, carbs, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      'current',
      DEFAULT_MACRO_TARGETS.kcal,
      DEFAULT_MACRO_TARGETS.protein,
      DEFAULT_MACRO_TARGETS.fat,
      DEFAULT_MACRO_TARGETS.carbs,
      nowIso(),
      'system',
    ])
  }
  await seedStarterPlan(db)
  await seedHolidayMeals(db)
}

async function seedHolidayMeals(db: Db): Promise<void> {
  const at = nowIso()
  const recipe = await db.queryOne('SELECT id FROM meal_recipes WHERE id = ?', ['recipe-ham-bone-soup'])
  if (!recipe) {
    await db.run(
      `INSERT INTO meal_recipes (id, title, prep_minutes, cook_minutes, servings, ingredients, steps, source_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'recipe-ham-bone-soup',
        'Ham Bone Soup (Melissa Clark / NYT Cooking)',
        20,
        85,
        8,
        jsonParam(db, [
          { name: 'Meaty ham bone' },
          { name: 'Bacon' },
          { name: 'Carrots' },
          { name: 'Celery' },
          { name: 'Yellow onion' },
          { name: 'Garlic' },
          { name: 'Green cabbage' },
          { name: 'Cooked white beans' },
          { name: 'Kale' },
          { name: 'Bay leaf and thyme' },
          { name: 'Black pepper' },
          { name: 'Olive oil' },
          { name: 'Water or broth' },
          { name: 'Crusty sourdough bread, to serve' },
        ]),
        jsonParam(db, [
          'Render the bacon until crisp.',
          'Sauté the onion, carrots, celery, and garlic.',
          'Add the ham bone, liquid, and herbs and simmer about 1 hour, until the meat is tender.',
          'Shred the meat off the bone.',
          'Stir in the cabbage, cooked beans, and kale and simmer until tender.',
          'Season to taste and serve with crusty sourdough.',
        ]),
        null,
        at,
        at,
      ],
    )
  }
  const meals = [
    { id: 'meal-2026-12-29', date: '2026-12-29', title: 'Ham Bone Soup (Melissa Clark / NYT Cooking)', recipeId: 'recipe-ham-bone-soup' },
    { id: 'meal-2026-12-30', date: '2026-12-30', title: 'Pizza and Salad', recipeId: null },
    { id: 'meal-2026-12-31', date: '2026-12-31', title: 'White Chicken Chili', recipeId: null },
    { id: 'meal-2027-01-01', date: '2027-01-01', title: 'Spaghetti', recipeId: null },
  ]
  for (const meal of meals) {
    const dinner = await db.queryOne<{ id: string }>('SELECT id FROM meal_plan_entries WHERE plan_date = ? AND slot = ? AND deleted_at IS NULL', [meal.date, 'dinner'])
    if (dinner) {
      await db.run('UPDATE meal_plan_entries SET title = ?, notes = ?, recipe_id = ?, updated_at = ? WHERE id = ?', [
        meal.title,
        'Meal Plan Automation',
        meal.recipeId,
        at,
        dinner.id,
      ])
      continue
    }
    const existing = await db.queryOne('SELECT id FROM meal_plan_entries WHERE id = ?', [meal.id])
    if (existing) continue
    await db.run(
      `INSERT INTO meal_plan_entries (id, plan_date, slot, title, notes, kcal, protein, fat, carbs, recipe_id, created_at, updated_at)
       VALUES (?, ?, 'dinner', ?, ?, 0, 0, 0, 0, ?, ?, ?)`,
      [meal.id, meal.date, meal.title, 'Meal Plan Automation', meal.recipeId, at, at],
    )
  }
}

export async function readTargets(db: Db): Promise<MacroTargets> {
  await ensureMeals(db)
  const row = await db.queryOne('SELECT * FROM meal_settings WHERE id = ?', ['current'])
  if (!row) return DEFAULT_MACRO_TARGETS
  return {
    kcal: Number(row.kcal),
    protein: Number(row.protein),
    fat: Number(row.fat),
    carbs: Number(row.carbs),
  }
}

export async function listRecipes(db: Db): Promise<MealRecipe[]> {
  await ensureMeals(db)
  const rows = await db.query('SELECT * FROM meal_recipes WHERE deleted_at IS NULL ORDER BY title ASC')
  return rows.map(recipeFromRow)
}

async function recipeById(db: Db, id: string | null): Promise<MealRecipe | null> {
  if (!id) return null
  const row = await db.queryOne('SELECT * FROM meal_recipes WHERE id = ? AND deleted_at IS NULL', [id])
  return row ? recipeFromRow(row) : null
}

async function mealFromRow(db: Db, row: Record<string, unknown>): Promise<MealEntry> {
  const recipeId = row.recipe_id == null || row.recipe_id === '' ? null : String(row.recipe_id)
  return {
    id: String(row.id),
    date: String(row.plan_date),
    slot: String(row.slot) as MealSlot,
    title: String(row.title),
    notes: row.notes == null || row.notes === '' ? null : String(row.notes),
    macros: {
      kcal: Number(row.kcal),
      protein: Number(row.protein),
      fat: Number(row.fat),
      carbs: Number(row.carbs),
    },
    recipeId,
    recipe: await recipeById(db, recipeId),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

export async function readDayPlan(db: Db, date: string): Promise<MealDayPlan> {
  await ensureMeals(db)
  const rows = await db.query('SELECT * FROM meal_plan_entries WHERE plan_date = ? AND deleted_at IS NULL', [date])
  const meals: MealEntry[] = []
  for (const slot of MEAL_SLOTS) {
    const row = rows.find((item) => String(item.slot) === slot)
    if (row) meals.push(await mealFromRow(db, row))
  }
  const extras = rows.filter((row) => !isMealSlot(String(row.slot)))
  for (const row of extras) meals.push(await mealFromRow(db, row))
  const totals = meals.reduce((sum, meal) => addMacros(sum, meal.macros), emptyMacros())
  const targets = await readTargets(db)
  return {
    date,
    meals,
    totals,
    targets,
    copyText: formatMacroFactorCopy({
      date,
      targets,
      meals: meals.map((meal) => ({ slot: meal.slot, title: meal.title, macros: meal.macros })),
      totals,
    }),
  }
}

export async function readMealPlan(db: Db, date = todayInPt(), upcomingDays = 2): Promise<MealPlanState> {
  await ensureMeals(db)
  const days: MealDayPlan[] = []
  for (let i = 0; i <= upcomingDays; i += 1) days.push(await readDayPlan(db, addDays(date, i)))
  return {
    today: date,
    targets: await readTargets(db),
    days,
    recipes: await listRecipes(db),
  }
}

async function auditMeal(db: Db, actor: ModuleActor, action: 'create' | 'update' | 'delete' | 'configure', entityType: string, entityId: string, summary: string, after?: unknown) {
  await writeAudit(db, {
    actor: actor.kind === 'person' ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: 'meals',
    via: actor.kind === 'bot' ? 'bot' : 'web',
    after,
    summary,
  })
}

export async function saveTargets(db: Db, actor: ModuleActor, input: unknown): Promise<MacroTargets | { error: string }> {
  const targets = parseTargets(input)
  if (!targets) return { error: 'invalid_targets' }
  await ensureMeals(db)
  await db.run('UPDATE meal_settings SET kcal = ?, protein = ?, fat = ?, carbs = ?, updated_at = ?, updated_by = ? WHERE id = ?', [
    targets.kcal,
    targets.protein,
    targets.fat,
    targets.carbs,
    nowIso(),
    actorLabel(actor),
    'current',
  ])
  await auditMeal(db, actor, 'configure', 'meal_targets', 'current', `${actorLabel(actor)} updated MacroFactor targets`, targets)
  return targets
}

export async function upsertRecipe(db: Db, actor: ModuleActor, input: Record<string, unknown>, id?: string): Promise<MealRecipe | { error: string; status: number }> {
  await ensureMeals(db)
  const title = cleanText(input.title, 80)
  const ingredients = parseIngredients(input.ingredients)
  const steps = parseSteps(input.steps)
  if (!title) return { error: 'title_required', status: 400 }
  if (!ingredients) return { error: 'invalid_ingredients', status: 400 }
  if (!steps) return { error: 'invalid_steps', status: 400 }
  const recipeId = id ?? (typeof input.id === 'string' && input.id.trim() ? input.id.trim() : uuid())
  const existing = await db.queryOne('SELECT * FROM meal_recipes WHERE id = ? AND deleted_at IS NULL', [recipeId])
  const at = nowIso()
  const prep = finite(input.prepMinutes ?? input.prep_minutes)
  const cook = finite(input.cookMinutes ?? input.cook_minutes)
  const servings = finite(input.servings)
  const sourceUrl = cleanText(input.sourceUrl ?? input.source_url, 240)
  if (existing) {
    await db.run(
      'UPDATE meal_recipes SET title = ?, prep_minutes = ?, cook_minutes = ?, servings = ?, ingredients = ?, steps = ?, source_url = ?, updated_at = ? WHERE id = ?',
      [title, prep, cook, servings, jsonParam(db, ingredients), jsonParam(db, steps), sourceUrl, at, recipeId],
    )
    await auditMeal(db, actor, 'update', 'meal_recipe', recipeId, `${actorLabel(actor)} updated recipe ${title}`)
  } else {
    await db.run(
      `INSERT INTO meal_recipes (id, title, prep_minutes, cook_minutes, servings, ingredients, steps, source_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [recipeId, title, prep, cook, servings, jsonParam(db, ingredients), jsonParam(db, steps), sourceUrl, at, at],
    )
    await auditMeal(db, actor, 'create', 'meal_recipe', recipeId, `${actorLabel(actor)} saved recipe ${title}`)
  }
  return recipeFromRow((await db.queryOne('SELECT * FROM meal_recipes WHERE id = ?', [recipeId]))!)
}

export async function upsertMeal(db: Db, actor: ModuleActor, input: Record<string, unknown>, id?: string): Promise<MealEntry | { error: string; status: number }> {
  await ensureMeals(db)
  const date = typeof input.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : todayInPt()
  const slotValue = String(input.slot ?? '')
  if (!isMealSlot(slotValue)) return { error: 'invalid_slot', status: 400 }
  const title = cleanText(input.title, 80)
  if (!title) return { error: 'title_required', status: 400 }
  let recipeId = typeof input.recipeId === 'string' && input.recipeId.trim() ? input.recipeId.trim() : null
  if (input.recipe && typeof input.recipe === 'object') {
    const saved = await upsertRecipe(db, actor, input.recipe as Record<string, unknown>, recipeId ?? undefined)
    if ('error' in saved) return saved
    recipeId = saved.id
  }
  if (recipeId) {
    const recipe = await recipeById(db, recipeId)
    if (!recipe) return { error: 'unknown_recipe', status: 400 }
  }
  const macros = macrosFrom(input)
  const notes = cleanText(input.notes, 200)
  const at = nowIso()
  const existingById = id ? await db.queryOne('SELECT * FROM meal_plan_entries WHERE id = ? AND deleted_at IS NULL', [id]) : undefined
  const existingBySlot = await db.queryOne('SELECT * FROM meal_plan_entries WHERE plan_date = ? AND slot = ? AND deleted_at IS NULL', [date, slotValue])
  const current = existingById ?? existingBySlot
  if (current) {
    await db.run(
      'UPDATE meal_plan_entries SET plan_date = ?, slot = ?, title = ?, notes = ?, kcal = ?, protein = ?, fat = ?, carbs = ?, recipe_id = ?, updated_at = ? WHERE id = ?',
      [date, slotValue, title, notes, macros.kcal, macros.protein, macros.fat, macros.carbs, recipeId, at, String(current.id)],
    )
    await auditMeal(db, actor, 'update', 'meal_entry', String(current.id), `${actorLabel(actor)} updated ${slotValue} on ${date}`)
    return mealFromRow(db, (await db.queryOne('SELECT * FROM meal_plan_entries WHERE id = ?', [String(current.id)]))!)
  }
  const mealId = uuid()
  await db.run(
    `INSERT INTO meal_plan_entries (id, plan_date, slot, title, notes, kcal, protein, fat, carbs, recipe_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [mealId, date, slotValue, title, notes, macros.kcal, macros.protein, macros.fat, macros.carbs, recipeId, at, at],
  )
  await auditMeal(db, actor, 'create', 'meal_entry', mealId, `${actorLabel(actor)} added ${slotValue} on ${date}`)
  return mealFromRow(db, (await db.queryOne('SELECT * FROM meal_plan_entries WHERE id = ?', [mealId]))!)
}

export async function replaceDayMeals(db: Db, actor: ModuleActor, input: Record<string, unknown>): Promise<MealDayPlan | { error: string; status: number }> {
  const date = typeof input.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : todayInPt()
  if (!Array.isArray(input.meals)) return { error: 'meals_required', status: 400 }
  for (const meal of input.meals) {
    if (!meal || typeof meal !== 'object') return { error: 'invalid_meal', status: 400 }
    const saved = await upsertMeal(db, actor, { ...(meal as Record<string, unknown>), date })
    if ('error' in saved) return saved
  }
  return readDayPlan(db, date)
}

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

function queryOf(req: IncomingMessage): URLSearchParams {
  return new URL(req.url || '/', 'http://local').searchParams
}

export async function handleMeals(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  await ensureMeals(db)
  const url = pathOf(req).replace(/^\/api\/v1/, '/api')
  const method = req.method || 'GET'
  const raw = method === 'GET' || method === 'DELETE' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS)
  if (!actor) return

  if (url === '/api/meals' && method === 'GET') {
    const date = queryOf(req).get('date') || todayInPt()
    json(res, 200, await readMealPlan(db, date, 6))
    return
  }

  if (url === '/api/meals' && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) {
      json(res, 400, { error: 'invalid_json' })
      return
    }
    if (Array.isArray(body.meals)) {
      const day = await replaceDayMeals(db, actor, body)
      if ('error' in day) {
        json(res, day.status, { error: day.error })
        return
      }
      json(res, 200, day)
      return
    }
    const meal = await upsertMeal(db, actor, body)
    if ('error' in meal) {
      json(res, meal.status, { error: meal.error })
      return
    }
    json(res, 201, meal)
    return
  }

  if (url === '/api/meals/targets' && method === 'GET') {
    json(res, 200, await readTargets(db))
    return
  }
  if (url === '/api/meals/targets' && (method === 'PUT' || method === 'PATCH' || method === 'POST')) {
    const body = parseJsonBody(raw)
    if (!body) {
      json(res, 400, { error: 'invalid_json' })
      return
    }
    const saved = await saveTargets(db, actor, body.targets ?? body)
    if ('error' in saved) {
      json(res, 400, saved)
      return
    }
    json(res, 200, saved)
    return
  }

  if (url === '/api/meals/recipes' && method === 'GET') {
    json(res, 200, await listRecipes(db))
    return
  }
  if (url === '/api/meals/recipes' && method === 'POST') {
    const body = parseJsonBody(raw)
    if (!body) {
      json(res, 400, { error: 'invalid_json' })
      return
    }
    const saved = await upsertRecipe(db, actor, body)
    if ('error' in saved) {
      json(res, saved.status, { error: saved.error })
      return
    }
    json(res, 201, saved)
    return
  }

  const recipeMatch = url.match(/^\/api\/meals\/recipes\/([^/]+)$/)
  if (recipeMatch && method === 'GET') {
    const recipe = await recipeById(db, recipeMatch[1])
    if (!recipe) json(res, 404, { error: 'not_found' })
    else json(res, 200, recipe)
    return
  }
  if (recipeMatch && (method === 'PATCH' || method === 'PUT')) {
    const body = parseJsonBody(raw)
    if (!body) {
      json(res, 400, { error: 'invalid_json' })
      return
    }
    const saved = await upsertRecipe(db, actor, body, recipeMatch[1])
    if ('error' in saved) {
      json(res, saved.status, { error: saved.error })
      return
    }
    json(res, 200, saved)
    return
  }

  const mealMatch = url.match(/^\/api\/meals\/([^/]+)$/)
  if (mealMatch && (method === 'PATCH' || method === 'PUT')) {
    const body = parseJsonBody(raw)
    if (!body) {
      json(res, 400, { error: 'invalid_json' })
      return
    }
    const saved = await upsertMeal(db, actor, body, mealMatch[1])
    if ('error' in saved) {
      json(res, saved.status, { error: saved.error })
      return
    }
    json(res, 200, saved)
    return
  }

  json(res, 404, { error: 'not_found' })
}
