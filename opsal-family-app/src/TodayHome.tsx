import { useEffect, useState } from 'react'
import {
  api,
  type FamilyCalendarState,
  type FamilyTodo,
  type MealPlanState,
  type LiveStatus,
  type MealRecipe,
  type PersonId,
  type WeatherState,
} from './api'

function clock(label: string | null): string {
  if (!label) return 'All day'
  return label
}

function completedDay(value: string | null): string {
  if (!value) return ''
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' }).format(new Date(value))
}

function updatedLabel(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' }).format(date)
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' }).format(date)
  return `Updated ${day}, ${time}`
}

export function TodayHome({
  person,
  refreshKey,
  onOpenNextDays,
}: {
  person: PersonId
  refreshKey?: number
  onOpenNextDays: () => void
}) {
  const [calendar, setCalendar] = useState<FamilyCalendarState | null>(null)
  const [meals, setMeals] = useState<MealPlanState | null>(null)
  const [todos, setTodos] = useState<FamilyTodo[]>([])
  const [battleIds, setBattleIds] = useState<string[]>([])
  const [weather, setWeather] = useState<WeatherState | null>(null)
  const [live, setLive] = useState<LiveStatus | null>(null)
  const [recipe, setRecipe] = useState<MealRecipe | null>(null)
  const [showCompleted, setShowCompleted] = useState(false)
  const [error, setError] = useState('')

  async function refresh() {
    const [nextCalendar, nextMeals, nextTodos, battle, nextWeather, nextLive] = await Promise.all([
      api.calendar('today'),
      api.meals(),
      api.todosMaintenance(),
      api.battleList(),
      api.weather().catch(() => null),
      api.liveStatus().catch(() => null),
    ])
    setCalendar(nextCalendar)
    setMeals(nextMeals)
    setTodos(nextTodos.todos)
    setBattleIds(battle.itemIds)
    setWeather(nextWeather)
    setLive(nextLive)
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not open today'))
  }, [refreshKey])

  const plan = (calendar?.items ?? []).filter((item) => item.category === 'calendar' || item.category === 'shift')
  const todayMeals = meals?.days.find((day) => day.date === meals.today)?.meals ?? []
  const battle = todos.filter((todo) => battleIds.includes(todo.id) && todo.status !== 'done')
  const completed = todos
    .filter((todo) => todo.status === 'done')
    .sort((a, b) => (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt))
  const dateLabel = calendar?.today
    ? new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${calendar.today}T00:00:00Z`))
    : 'Today'

  return (
    <section className="today-home" aria-label="Today">
      <div className="today-hero">
        <p className="kicker">{dateLabel}</p>
        <h2>Today</h2>
        <div className="today-head-row">
          <button type="button" className="solid-btn no-print" onClick={onOpenNextDays}>
            Next 3 Days
          </button>
          <p className="weather-now">
            {weather?.todayWeather
              ? `${weather.currentLabel ?? weather.todayWeather.icon} ${weather.currentTempF ?? weather.todayWeather.highF}° · ${weather.todayWeather.highF}° / ${weather.todayWeather.lowF}° · ${weather.todayWeather.rainChance}% rain · West Linn`
              : 'West Linn weather'}
          </p>
        </div>
        {live?.updatedAt ? <p className="updated-line">{updatedLabel(live.updatedAt)}</p> : null}
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}

      <article className="today-card">
        <h3>Today’s plan</h3>
        {plan.length === 0 ? <p className="note">Nothing on the calendar for today.</p> : null}
        {plan.map((item) => (
          <p key={item.id} className="plan-row">
            <strong>{clock(item.timeLabel)}</strong> {item.title}
          </p>
        ))}
      </article>

      <article className="today-card battle-print">
        <div className="battle-head">
          <h3>Battle List</h3>
          <button type="button" className="solid-btn no-print" onClick={() => window.print()}>
            Print
          </button>
        </div>
        {battle.length === 0 ? <p className="note">Nothing on the battle list yet.</p> : null}
        {battle.map((todo) => (
          <label className="battle-row" key={todo.id}>
            <input type="checkbox" checked={todo.status === 'done'} onChange={() => void api.completeFamilyTodo(todo.id).then(() => refresh())} />
            <span>{todo.title}</span>
          </label>
        ))}
      </article>

      <article className="today-card">
        <h3>8:00 AM Homeschool</h3>
        <p className="note">Print each lesson for each kid.</p>
        <div className="lesson-row">
          <span>Annon</span>
          <a className="solid-btn" href={`/api/homeschool/pdf?date=${encodeURIComponent(calendar?.today ?? '')}&kid=son`} target="_blank" rel="noreferrer">
            Print Lesson
          </a>
        </div>
        <div className="lesson-row">
          <span>Cameron</span>
          <a className="solid-btn" href={`/api/homeschool/pdf?date=${encodeURIComponent(calendar?.today ?? '')}&kid=cameron`} target="_blank" rel="noreferrer">
            Print Lesson
          </a>
        </div>
      </article>

      {todayMeals.length ? (
        <article className="today-card">
          <h3>Meals</h3>
          {todayMeals.map((meal) => (
            <div className="lesson-row" key={meal.id}>
              <span>{meal.title}</span>
              {meal.recipe ? (
                <button type="button" className="solid-btn no-print" onClick={() => setRecipe(meal.recipe)}>
                  Print Recipe
                </button>
              ) : null}
            </div>
          ))}
        </article>
      ) : null}

      {recipe ? (
        <div className="sheet-backdrop no-print" onClick={() => setRecipe(null)}>
          <article className="sheet recipe-print" onClick={(event) => event.stopPropagation()}>
            <h2>{recipe.title}</h2>
            <p>
              {recipe.cookMinutes ? `${Math.floor(((recipe.prepMinutes ?? 0) + recipe.cookMinutes) / 60)} hr ${(recipe.prepMinutes ?? 0) + recipe.cookMinutes - Math.floor(((recipe.prepMinutes ?? 0) + recipe.cookMinutes) / 60) * 60} min` : ''}
              {recipe.servings ? ` · ${recipe.servings} servings` : ''}
            </p>
            <h3>Ingredients</h3>
            <ul>
              {recipe.ingredients.map((item) => (
                <li key={item.name}>{item.quantity ? `${item.quantity} ` : ''}{item.name}</li>
              ))}
            </ul>
            <h3>Steps</h3>
            <ol>
              {recipe.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <button type="button" className="solid-btn no-print" onClick={() => window.print()}>
              Print Recipe
            </button>
            <button type="button" className="ghost-btn no-print" onClick={() => setRecipe(null)}>
              Close
            </button>
          </article>
        </div>
      ) : null}

      <article className="today-card no-print completed-card">
        <button type="button" className="completed-toggle" onClick={() => setShowCompleted((open) => !open)} aria-expanded={showCompleted}>
          Completed ({completed.length})
        </button>
        {showCompleted
          ? completed.map((todo) => (
              <p className="completed-row" key={todo.id}>
                <span>{todo.title}</span>
                <span>{completedDay(todo.completedAt ?? todo.updatedAt)}</span>
              </p>
            ))
          : null}
      </article>
      <p className="note no-print">{person === 'bruce' ? '' : ''}</p>
    </section>
  )
}
