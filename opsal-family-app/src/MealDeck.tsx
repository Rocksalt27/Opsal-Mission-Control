import { useEffect, useMemo, useState } from 'react'
import { MEAL_SLOTS, formatMacroLine, mealSlotLabel, type MacroTargets, type MealSlot } from '../shared/meal-plan'
import { api, type MealDayPlan, type MealEntry, type MealPlanState, type MealRecipe, type SlotManifest } from './api'

type DraftMeal = {
  date: string
  slot: MealSlot
  title: string
  notes: string
  kcal: string
  protein: string
  fat: string
  carbs: string
  recipeId: string
}

function emptyDraft(date: string, slot: MealSlot, meal?: MealEntry): DraftMeal {
  return {
    date,
    slot,
    title: meal?.title ?? '',
    notes: meal?.notes ?? '',
    kcal: meal ? String(meal.macros.kcal) : '',
    protein: meal ? String(meal.macros.protein) : '',
    fat: meal ? String(meal.macros.fat) : '',
    carbs: meal ? String(meal.macros.carbs) : '',
    recipeId: meal?.recipeId ?? '',
  }
}

export function MealDeck({ slot }: { slot: SlotManifest }) {
  const [plan, setPlan] = useState<MealPlanState | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [recipesOpen, setRecipesOpen] = useState(false)
  const [cooking, setCooking] = useState<MealRecipe | null>(null)
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const [draft, setDraft] = useState<DraftMeal | null>(null)
  const [targets, setTargets] = useState<MacroTargets | null>(null)
  const [showTargets, setShowTargets] = useState(false)

  async function refresh() {
    const next = await api.meals()
    setPlan(next)
    setTargets(next.targets)
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load meals'))
  }, [])

  const today = plan?.days[0]
  const upcoming = plan?.days.slice(1) ?? []

  const todayBySlot = useMemo(() => {
    const map = new Map<MealSlot, MealEntry>()
    for (const meal of today?.meals ?? []) map.set(meal.slot, meal)
    return map
  }, [today])

  async function copyMacros() {
    if (!today) return
    await navigator.clipboard.writeText(today.copyText)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  async function saveDraft() {
    if (!draft?.title.trim()) return
    await api.saveMeal({
      date: draft.date,
      slot: draft.slot,
      title: draft.title.trim(),
      notes: draft.notes.trim() || undefined,
      kcal: Number(draft.kcal || 0),
      protein: Number(draft.protein || 0),
      fat: Number(draft.fat || 0),
      carbs: Number(draft.carbs || 0),
      recipeId: draft.recipeId || null,
    })
    setDraft(null)
    await refresh()
  }

  return (
    <section className={`deck ${slot.visual.theme}`} data-deck={slot.id} id={`deck-${slot.id}`}>
      <div className="deck-hero">
        <div className="slot-icon" aria-hidden="true">
          {slot.visual.icon}
        </div>
        <div>
          <h2>Meal Planning</h2>
          <p>Today’s meals from what’s already at home</p>
        </div>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}

      {plan && today ? (
        <>
          <article className="macro-hero">
            <p className="kicker">MacroFactor targets</p>
            <strong>{Math.round(plan.targets.kcal)} kcal</strong>
            <p className="macro-split">
              {Math.round(plan.targets.protein)}g P / {Math.round(plan.targets.fat)}g F / {Math.round(plan.targets.carbs)}g C
            </p>
            <p>Today {formatMacroLine(today.totals)}</p>
            <div className="macros">
              <span className="macro p">{Math.round(today.totals.protein)}g P</span>
              <span className="macro f">{Math.round(today.totals.fat)}g F</span>
              <span className="macro c">{Math.round(today.totals.carbs)}g C</span>
            </div>
            <div className="meal-actions">
              <button type="button" className="solid-btn" onClick={() => void copyMacros()}>
                {copied ? 'Copied' : 'Copy for MacroFactor'}
              </button>
              <button type="button" className="ghost-btn" onClick={() => setShowTargets((value) => !value)}>
                Edit targets
              </button>
              <button type="button" className="ghost-btn" onClick={() => setRecipesOpen(true)}>
                Recipes
              </button>
            </div>
          </article>

          {showTargets && targets ? (
            <form
              className="target-form"
              onSubmit={(event) => {
                event.preventDefault()
                void api.saveMealTargets(targets).then(() => refresh())
              }}
            >
              <label>
                kcal
                <input value={targets.kcal} onChange={(event) => setTargets({ ...targets, kcal: Number(event.target.value) })} />
              </label>
              <label>
                Protein
                <input value={targets.protein} onChange={(event) => setTargets({ ...targets, protein: Number(event.target.value) })} />
              </label>
              <label>
                Fat
                <input value={targets.fat} onChange={(event) => setTargets({ ...targets, fat: Number(event.target.value) })} />
              </label>
              <label>
                Carbs
                <input value={targets.carbs} onChange={(event) => setTargets({ ...targets, carbs: Number(event.target.value) })} />
              </label>
              <button type="submit" className="solid-btn">
                Save targets
              </button>
            </form>
          ) : null}

          <div className="meal-grid">
            {MEAL_SLOTS.map((mealSlot) => {
              const meal = todayBySlot.get(mealSlot)
              return (
                <article className="meal-card" key={mealSlot}>
                  <p className="kicker">{mealSlotLabel(mealSlot)}</p>
                  <h3>{meal?.title ?? 'Add this meal'}</h3>
                  {meal?.notes ? <p>{meal.notes}</p> : null}
                  {meal ? <p className="meal-macros">{formatMacroLine(meal.macros)}</p> : null}
                  <div className="meal-actions">
                    {meal?.recipe ? (
                      <button
                        type="button"
                        className="solid-btn"
                        onClick={() => {
                          setChecked({})
                          setCooking(meal.recipe)
                        }}
                      >
                        Cook
                      </button>
                    ) : null}
                    <button type="button" className="ghost-btn" onClick={() => setDraft(emptyDraft(today.date, mealSlot, meal))}>
                      {meal ? 'Edit' : 'Add'}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>

          {upcoming.map((day) => (
            <UpcomingDay key={day.date} day={day} onEdit={(mealSlot, meal) => setDraft(emptyDraft(day.date, mealSlot, meal))} />
          ))}
        </>
      ) : (
        <p className="lock-copy">Opening today’s meals…</p>
      )}

      {draft ? (
        <div className="sheet-backdrop" onClick={() => setDraft(null)}>
          <form
            className="sheet"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault()
              void saveDraft()
            }}
          >
            <h3>
              {mealSlotLabel(draft.slot)} · {draft.date}
            </h3>
            <label>
              Meal
              <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            </label>
            <label>
              Notes
              <input value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
            </label>
            <div className="macro-edit">
              <label>
                kcal
                <input value={draft.kcal} onChange={(event) => setDraft({ ...draft, kcal: event.target.value })} />
              </label>
              <label>
                P
                <input value={draft.protein} onChange={(event) => setDraft({ ...draft, protein: event.target.value })} />
              </label>
              <label>
                F
                <input value={draft.fat} onChange={(event) => setDraft({ ...draft, fat: event.target.value })} />
              </label>
              <label>
                C
                <input value={draft.carbs} onChange={(event) => setDraft({ ...draft, carbs: event.target.value })} />
              </label>
            </div>
            <label>
              Recipe
              <select value={draft.recipeId} onChange={(event) => setDraft({ ...draft, recipeId: event.target.value })}>
                <option value="">No recipe needed</option>
                {(plan?.recipes ?? []).map((recipe) => (
                  <option key={recipe.id} value={recipe.id}>
                    {recipe.title}
                  </option>
                ))}
              </select>
            </label>
            <div className="edit-actions">
              <button type="submit" className="solid-btn">
                Save meal
              </button>
              <button type="button" className="ghost-btn" onClick={() => setDraft(null)}>
                Close
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {recipesOpen ? (
        <div className="sheet-backdrop" onClick={() => setRecipesOpen(false)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="Saved recipes">
            <h3>Saved recipes</h3>
            {(plan?.recipes ?? []).map((recipe) => (
              <button
                key={recipe.id}
                type="button"
                className="recipe-row"
                onClick={() => {
                  setRecipesOpen(false)
                  setChecked({})
                  setCooking(recipe)
                }}
              >
                <strong>{recipe.title}</strong>
                <span>
                  {recipe.prepMinutes ?? 0} min prep · {recipe.cookMinutes ?? 0} min cook
                </span>
              </button>
            ))}
            <button type="button" className="ghost-btn" onClick={() => setRecipesOpen(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {cooking ? (
        <div className="cook-view" role="dialog" aria-label={`Cooking ${cooking.title}`}>
          <header>
            <div>
              <p className="kicker">Cooking view</p>
              <h2>{cooking.title}</h2>
              <p>
                {cooking.servings ? `${cooking.servings} servings · ` : ''}
                {cooking.prepMinutes ?? 0} min prep · {cooking.cookMinutes ?? 0} min cook
              </p>
            </div>
            <button type="button" className="ghost-btn" onClick={() => setCooking(null)}>
              Close
            </button>
          </header>
          <h3>Ingredients</h3>
          {cooking.ingredients.map((ingredient) => {
            const key = `${cooking.id}:${ingredient.name}`
            return (
              <button
                key={key}
                type="button"
                className={`grocery-item ${checked[key] ? 'is-on' : ''}`}
                onClick={() => setChecked((current) => ({ ...current, [key]: !current[key] }))}
              >
                <span className="grocery-check">{checked[key] ? '✓' : ''}</span>
                <span className="grocery-copy">
                  <strong>{ingredient.name}</strong>
                  {ingredient.quantity ? <span>{ingredient.quantity}</span> : null}
                </span>
              </button>
            )
          })}
          <h3>Steps</h3>
          <ol className="cook-steps">
            {cooking.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {cooking.sourceUrl ? (
            <a className="text-link" href={cooking.sourceUrl} target="_blank" rel="noreferrer">
              Open source
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

function UpcomingDay({ day, onEdit }: { day: MealDayPlan; onEdit: (slot: MealSlot, meal?: MealEntry) => void }) {
  return (
    <article className="upcoming-day">
      <p className="kicker">Coming up · {day.date}</p>
      <p>{formatMacroLine(day.totals)}</p>
      {MEAL_SLOTS.map((mealSlot) => {
        const meal = day.meals.find((entry) => entry.slot === mealSlot)
        return (
          <button key={mealSlot} type="button" className="upcoming-meal" onClick={() => onEdit(mealSlot, meal)}>
            <em>{mealSlotLabel(mealSlot)}</em>
            <strong>{meal?.title ?? 'Add meal'}</strong>
          </button>
        )
      })}
    </article>
  )
}
