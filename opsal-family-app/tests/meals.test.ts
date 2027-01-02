import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { DEFAULT_MACRO_TARGETS, formatMacroLine } from '../shared/meal-plan.ts'
import { openDatabase } from '../backend/src/db.ts'
import { handleMeals, readMealPlan, readTargets, saveTargets, upsertMeal, upsertRecipe } from '../backend/src/meals.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import { hmacHex, todayInPt } from '../backend/src/util.ts'
import type { Db } from '../backend/src/db.ts'

function response() {
  return {
    statusCode: 200,
    headersSent: false,
    body: '',
    setHeader() {
      return undefined
    },
    end(chunk?: string) {
      this.body = chunk ?? ''
      this.headersSent = true
    },
  }
}

function request(method: string, url: string, raw: string, headers: Record<string, string> = {}) {
  const stream = Readable.from(raw ? [Buffer.from(raw)] : []) as unknown as IncomingMessage
  stream.method = method
  stream.url = url
  stream.headers = headers
  return stream
}

describe('meal planning', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-meals-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds MacroFactor targets and today meals, with a recipe only on the complicated dinner', async () => {
    const targets = await readTargets(db)
    assert.deepEqual(targets, DEFAULT_MACRO_TARGETS)
    assert.equal(formatMacroLine(targets), '2583 kcal · 143g P / 86g F / 308g C')
    const plan = await readMealPlan(db)
    const today = plan.days[0]
    assert.equal(today?.date, todayInPt())
    assert.equal(today?.meals.length, 4)
    assert.equal(today?.meals.find((meal) => meal.slot === 'lunch')?.recipe, null)
    const dinner = today?.meals.find((meal) => meal.slot === 'dinner')
    if (todayInPt() === '2026-12-29') assert.equal(dinner?.title, 'Ham Bone Soup (Melissa Clark / NYT Cooking)')
    else if (todayInPt() === '2026-12-30') assert.equal(dinner?.title, 'Pizza and Salad')
    else if (todayInPt() === '2026-12-31') assert.equal(dinner?.title, 'White chicken chili')
    else if (todayInPt() === '2027-01-01') assert.equal(dinner?.title, 'Spaghetti')
    else if (todayInPt() === '2027-01-02') assert.equal(dinner?.title, "Otto's Brats")
    else if (todayInPt() === '2027-01-03') assert.equal(dinner?.title, 'Hamburgers')
    else if (todayInPt() === '2027-01-04') assert.equal(dinner?.title, 'Tacos')
    else if (todayInPt() === '2027-01-05') assert.equal(dinner?.title, 'Pasta with broccoli')
    else assert.equal(dinner?.recipe?.title, 'Honey garlic chicken thighs')
    assert.match(today?.copyText ?? '', /Copy|MacroFactor/)
    assert.equal(Math.round(today?.totals.kcal ?? 0), 2583)
  })

  it('lets Summer update a meal, attach a recipe, and edit targets', async () => {
    const actor = { kind: 'person' as const, personId: 'summer' as const }
    const recipe = await upsertRecipe(db, actor, {
      title: 'Sheet-pan sausage and peppers',
      prepMinutes: 10,
      cookMinutes: 25,
      servings: 4,
      ingredients: [{ name: "Otto's sausage", quantity: '1 lb' }, 'Peppers'],
      steps: ['Slice the sausage and peppers.', 'Roast until browned.'],
    })
    assert.equal('error' in recipe, false)
    if ('error' in recipe) return
    const meal = await upsertMeal(db, actor, {
      date: todayInPt(),
      slot: 'dinner',
      title: 'Sheet-pan sausage and peppers',
      kcal: 1103,
      protein: 45,
      fat: 40,
      carbs: 144,
      recipeId: recipe.id,
    })
    assert.equal('error' in meal, false)
    if ('error' in meal) return
    assert.equal(meal.recipe?.title, 'Sheet-pan sausage and peppers')
    const saved = await saveTargets(db, actor, { kcal: 2500, protein: 140, fat: 80, carbs: 300 })
    assert.equal('error' in saved, false)
    assert.equal((await readTargets(db)).kcal, 2500)
  })

  it('lets Meal Bot push today meals and refuses an unsigned read', async () => {
    const denied = response()
    await handleMeals(request('GET', '/api/meals', ''), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)

    const cred = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['meal-bot'])
    assert.ok(cred?.secret)
    const raw = JSON.stringify({
      date: todayInPt(),
      meals: [{ slot: 'breakfast', title: 'Protein oats', kcal: 520, protein: 32, fat: 16, carbs: 58 }],
    })
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signed = response()
    await handleMeals(
      request('POST', '/api/meals', raw, {
        'x-opsal-bot-id': 'meal-bot',
        'x-opsal-timestamp': timestamp,
        'x-opsal-signature': hmacHex(cred.secret, `${timestamp}.${raw}`),
        'x-opsal-idempotency-key': 'meal-bot-1',
      }),
      signed as unknown as ServerResponse,
      db,
    )
    assert.equal(signed.statusCode, 200)
    const plan = await readMealPlan(db)
    assert.equal(plan.days[0]?.meals.find((meal) => meal.slot === 'breakfast')?.title, 'Protein oats')
  })
})
