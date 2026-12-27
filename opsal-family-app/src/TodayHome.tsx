import { useEffect, useMemo, useState } from 'react'
import { fitsDuration, isImminent } from '../shared/todo-triage'
import { freeWindows } from '../shared/today-view'
import {
  api,
  type Dispatch,
  type FamilyCalendarState,
  type FamilyTodo,
  type GroceryListState,
  type MealPlanState,
  type PersonId,
} from './api'

export function TodayHome({
  person,
  dispatches,
  onChanged,
  onOpenNextDays,
}: {
  person: PersonId
  dispatches: Dispatch[]
  onChanged: () => Promise<void> | void
  onOpenNextDays: () => void
}) {
  const [calendar, setCalendar] = useState<FamilyCalendarState | null>(null)
  const [meals, setMeals] = useState<MealPlanState | null>(null)
  const [groceries, setGroceries] = useState<GroceryListState | null>(null)
  const [todos, setTodos] = useState<FamilyTodo[]>([])
  const [error, setError] = useState('')

  async function refresh() {
    const [nextCalendar, nextMeals, nextGroceries, nextTodos] = await Promise.all([
      api.calendar('today'),
      api.meals(),
      api.groceries(),
      api.todosMaintenance(),
    ])
    setCalendar(nextCalendar)
    setMeals(nextMeals)
    setGroceries(nextGroceries)
    setTodos(nextTodos.todos)
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not open today'))
  }, [dispatches])

  const windows = useMemo(() => freeWindows((calendar?.items ?? []).map((item) => ({ title: item.title, timeLabel: item.timeLabel }))), [calendar])
  const todayMeals = meals?.days.find((day) => day.date === meals.today)?.meals ?? meals?.days[0]?.meals ?? []
  const openGroceries = (groceries?.items ?? []).filter((item) => !item.checked)
  const deliveryStores = (groceries?.stores ?? []).filter((store) => store.fulfillment === 'delivery' && store.openCount > 0)
  const today = calendar?.today ?? ''
  const imminent = todos
    .filter((todo) => isImminent(todo, today))
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
    .slice(0, 7)
  const longestWindow = windows.reduce((max, window) => Math.max(max, window.minutes), 0)
  const fitTodos = todos.filter(
    (todo) =>
      todo.status !== 'done' &&
      !(todo.snoozedUntil && todo.snoozedUntil > today) &&
      (!todo.dueDate || todo.dueDate <= today || todo.timeframe === 'today' || todo.dailyTop) &&
      fitsDuration(todo.durationMinutes || 15, longestWindow),
  )
  const underway = dispatches.filter((dispatch) => ['queued', 'dispatched', 'in_progress', 'approved'].includes(dispatch.status))
  const pending = dispatches.filter((dispatch) => dispatch.status === 'awaiting_approval')
  const botTodos = todos.filter((todo) => todo.assignee === 'bot' && todo.status !== 'done')
  const snags = dispatches.filter((dispatch) => dispatch.status === 'failed')

  return (
    <section className="today-home" aria-label="Today">
      <div className="today-hero">
        <p className="kicker">Morning coffee</p>
        <h2>Today for {person === 'bruce' ? 'Bruce' : 'Summer'}</h2>
        <p>Schedule, meals, groceries, open time, and what the bots are handling.</p>
        <button type="button" className="solid-btn" onClick={onOpenNextDays}>
          Next 3 days
        </button>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}
      {snags.length ? <p className="needs-attention">Needs attention: {snags[0]?.targetBot ?? 'a bot'} hit a snag.</p> : null}

      <article className="today-card">
        <h3>On the calendar</h3>
        {(calendar?.items ?? []).filter((item) => item.category === 'calendar' || item.category === 'shift').length === 0 ? (
          <p className="note">No calendar events loaded for today. Scheduling stays in Google Calendar.</p>
        ) : (
          (calendar?.items ?? [])
            .filter((item) => item.category === 'calendar' || item.category === 'shift')
            .map((item) => (
              <p key={item.id}>
                <strong>{item.timeLabel ?? 'All day'}</strong> {item.title}
              </p>
            ))
        )}
      </article>

      <article className="today-card">
        <h3>Meals to cook</h3>
        {todayMeals.length === 0 ? <p className="note">No meals planned for today.</p> : null}
        {todayMeals.map((meal) => (
          <p key={meal.id}>
            <strong>{meal.slot}</strong> {meal.title}
          </p>
        ))}
      </article>

      <article className="today-card">
        <h3>Groceries</h3>
        <p>{openGroceries.length} items on the family list.</p>
        {deliveryStores.length ? <p className="note">Delivery tagged: {deliveryStores.map((store) => store.name).join(', ')}</p> : <p className="note">No delivery run tagged yet.</p>}
        {openGroceries.slice(0, 6).map((item) => (
          <p key={item.id}>{item.name}</p>
        ))}
      </article>

      {imminent.length ? (
        <article className="today-card imminent-strip">
          <h3>Needs attention</h3>
          {imminent.map((todo) => (
            <p key={todo.id}>
              {todo.dueDate && todo.dueDate < today ? 'Overdue' : todo.dueDate === today ? 'Today' : 'This week'} · {todo.title}
            </p>
          ))}
        </article>
      ) : null}

      <article className="today-card">
        <h3>Open time</h3>
        {windows.length === 0 ? <p className="note">No open half-hour between 8 and 6.</p> : null}
        {windows.map((window) => (
          <p key={`${window.start}-${window.end}`}>
            {window.start}–{window.end} · {window.minutes} min free
          </p>
        ))}
        {fitTodos.slice(0, 4).map((todo) => (
          <button key={todo.id} type="button" className="fit-todo" onClick={() => void api.completeFamilyTodo(todo.id).then(() => refresh()).then(() => onChanged())}>
            Fits now · {todo.durationMinutes >= 60 ? `${todo.durationMinutes / 60}h` : `${todo.durationMinutes}m`} · {todo.title}
          </button>
        ))}
      </article>

      <article className="today-card bot-lane">
        <h3>Proactive bot lane</h3>
        <p className="kicker">Underway</p>
        {underway.length === 0 && botTodos.filter((todo) => todo.botLane === 'approved').length === 0 ? <p className="note">No bot is mid-task.</p> : null}
        {underway.map((dispatch) => (
          <p key={dispatch.id}>
            {dispatch.targetBot} · {dispatch.status}
          </p>
        ))}
        {botTodos
          .filter((todo) => todo.botLane === 'approved')
          .map((todo) => (
            <p key={todo.id}>Bot one-shot · {todo.title}</p>
          ))}
        <p className="kicker">Waiting on you</p>
        {pending.length === 0 && botTodos.filter((todo) => todo.botLane !== 'approved').length === 0 ? <p className="note">Nothing waiting for a yes.</p> : null}
        {pending.map((dispatch) => (
          <div className="bot-approval" key={dispatch.id}>
            <p>
              {dispatch.targetBot} · {String(dispatch.instruction.summary ?? dispatch.instruction.title ?? 'Needs a yes')}
            </p>
            <button type="button" className="solid-btn" onClick={() => void api.decide(dispatch.id, 'approve').then(() => onChanged())}>
              Approve
            </button>
            <button type="button" className="ghost-btn" onClick={() => void api.decide(dispatch.id, 'reject').then(() => onChanged())}>
              Dismiss
            </button>
          </div>
        ))}
        {botTodos
          .filter((todo) => todo.botLane !== 'approved')
          .map((todo) => (
            <div className="bot-approval" key={todo.id}>
              <p>One-shot · {todo.title}</p>
              <button type="button" className="solid-btn" onClick={() => void api.patchFamilyTodo(todo.id, { assignee: 'bot', botLane: 'approved' }).then(() => refresh()).then(() => onChanged())}>
                Approve
              </button>
              <button type="button" className="ghost-btn" onClick={() => void api.patchFamilyTodo(todo.id, { assignee: 'shared', botLane: 'none' }).then(() => refresh()).then(() => onChanged())}>
                Dismiss
              </button>
            </div>
          ))}
      </article>
    </section>
  )
}
