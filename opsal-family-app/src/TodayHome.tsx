import { useEffect, useMemo, useState } from 'react'
import { suggestionsForDay } from '../shared/battle-match'
import { KIDS } from '../shared/todo-triage'
import {
  api,
  type Dispatch,
  type FamilyCalendarState,
  type FamilyTodo,
  type MealPlanState,
  type PersonId,
} from './api'

const GROUPS = [
  { id: 'bruce', label: 'Bruce' },
  { id: 'summer', label: 'Summer' },
  { id: 'shared', label: 'Shared' },
  { id: 'kids', label: 'Kids' },
  { id: 'bot', label: 'Bots' },
] as const

function groupOf(todo: FamilyTodo): (typeof GROUPS)[number]['id'] {
  if (todo.assignee === 'bot') return 'bot'
  if (KIDS.some((kid) => kid.id === todo.assignee)) return 'kids'
  if (todo.assignee === 'bruce' || todo.assignee === 'summer') return todo.assignee
  return 'shared'
}

function lessonLink(calendar: FamilyCalendarState | null, kid: 'son' | 'cameron'): string {
  const event = (calendar?.items ?? []).find((item) => {
    const text = `${item.title} ${item.detail} ${item.timeLabel ?? ''}`.toLowerCase()
    return (item.timeLabel ?? '').startsWith('08:') && (text.includes('lesson') || text.includes('homeschool') || text.includes('annon') || text.includes('cameron'))
  })
  const url = event?.detail.match(/https?:\/\/\S+/)?.[0]
  if (url) return url
  const date = calendar?.today ?? ''
  return `/api/homeschool/pdf?date=${encodeURIComponent(date)}&kid=${kid}`
}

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
  const [todos, setTodos] = useState<FamilyTodo[]>([])
  const [battleIds, setBattleIds] = useState<string[]>([])
  const [dismissed, setDismissed] = useState<string[]>([])
  const [error, setError] = useState('')
  const [shareNote, setShareNote] = useState('')

  async function refresh() {
    const [nextCalendar, nextMeals, nextTodos, battle] = await Promise.all([api.calendar('today'), api.meals(), api.todosMaintenance(), api.battleList()])
    setCalendar(nextCalendar)
    setMeals(nextMeals)
    setTodos(nextTodos.todos)
    setBattleIds(battle.itemIds)
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not open today'))
  }, [dispatches])

  const todayMeals = meals?.days.find((day) => day.date === meals.today)?.meals ?? []
  const battle = todos.filter((todo) => battleIds.includes(todo.id) && todo.status !== 'done')
  const suggestions = useMemo(
    () => suggestionsForDay(calendar?.items ?? [], todos).filter((item) => !dismissed.includes(item.todoId) && !battleIds.includes(item.todoId)),
    [calendar, todos, dismissed, battleIds],
  )
  const botTodos = todos.filter((todo) => todo.assignee === 'bot' && todo.status !== 'done')
  const pending = dispatches.filter((dispatch) => dispatch.status === 'awaiting_approval')
  const snags = dispatches.filter((dispatch) => dispatch.status === 'failed')
  const underway = dispatches.filter((dispatch) => ['queued', 'dispatched', 'in_progress', 'approved'].includes(dispatch.status))

  async function shareBattle() {
    const text = battle.map((todo) => `☐ ${todo.title}`).join('\n') || 'No battle list yet.'
    if (navigator.share) await navigator.share({ title: 'Today’s battle list', text })
    else await navigator.clipboard.writeText(text)
    setShareNote('Battle list copied.')
  }

  return (
    <section className="today-home" aria-label="Today">
      <div className="today-hero">
        <p className="kicker">Today</p>
        <h2>{person === 'bruce' ? 'Bruce' : 'Summer'}, here is the day.</h2>
        <button type="button" className="solid-btn no-print" onClick={onOpenNextDays}>
          Next 3 days
        </button>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}
      {snags.length ? <p className="needs-attention">Needs attention: {snags[0]?.targetBot ?? 'a bot'} hit a snag.</p> : null}

      <article className="today-card">
        <h3>Today’s plan</h3>
        {(calendar?.items ?? []).filter((item) => item.category === 'calendar' || item.category === 'shift').length === 0 ? (
          <p className="note">No calendar events loaded. Scheduling stays in Google Calendar.</p>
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

      <article className="today-card battle-print">
        <div className="battle-head">
          <h3>Today’s Battle List</h3>
          <div className="owner-pick no-print">
            <button type="button" className="solid-btn" onClick={() => window.print()}>
              Print
            </button>
            <button type="button" className="ghost-btn" onClick={() => void shareBattle()}>
              Copy / Share
            </button>
          </div>
        </div>
        {shareNote ? <p className="note no-print">{shareNote}</p> : null}
        {battle.length === 0 ? <p className="note">No battle list yet. Pick items on the Master To-Do List.</p> : null}
        {GROUPS.map((group) => {
          const items = battle.filter((todo) => groupOf(todo) === group.id)
          if (!items.length) return null
          return (
            <section key={group.id}>
              <p className="kicker">{group.label}</p>
              {items.map((todo) => (
                <label className="battle-row" key={todo.id}>
                  <input
                    type="checkbox"
                    checked={todo.status === 'done'}
                    onChange={() => void api.completeFamilyTodo(todo.id).then(() => refresh()).then(() => onChanged())}
                  />
                  <span>{todo.title}</span>
                </label>
              ))}
            </section>
          )
        })}
      </article>

      {suggestions.length ? (
        <article className="today-card no-print">
          <h3>Fits today’s stops</h3>
          {suggestions.map((item) => (
            <div className="suggestion-chip" key={item.todoId}>
              <p>
                {item.title}
                <small>{item.reason}</small>
              </p>
              <button
                type="button"
                className="solid-btn"
                onClick={() => void api.saveBattleList([...battleIds, item.todoId]).then(() => refresh())}
              >
                Add
              </button>
              <button type="button" className="ghost-btn" onClick={() => setDismissed((current) => [...current, item.todoId])}>
                Dismiss
              </button>
            </div>
          ))}
        </article>
      ) : null}

      <article className="today-card">
        <h3>8 AM homeschool</h3>
        <div className="lesson-row">
          <span>Annon</span>
          <a className="solid-btn" href={lessonLink(calendar, 'son')} target="_blank" rel="noreferrer">
            Print Lesson
          </a>
        </div>
        <div className="lesson-row">
          <span>Cameron</span>
          <a className="solid-btn" href={lessonLink(calendar, 'cameron')} target="_blank" rel="noreferrer">
            Print Lesson
          </a>
        </div>
      </article>

      {todayMeals.length ? (
        <article className="today-card">
          <h3>Meals</h3>
          {todayMeals.map((meal) => (
            <p key={meal.id}>
              <strong>{meal.slot}</strong> {meal.title}
            </p>
          ))}
        </article>
      ) : null}

      <article className="today-card bot-lane no-print">
        <h3>Bot lane</h3>
        {underway.map((dispatch) => (
          <p key={dispatch.id}>
            {dispatch.targetBot} · {dispatch.status}
          </p>
        ))}
        {pending.map((dispatch) => (
          <div className="bot-approval" key={dispatch.id}>
            <p>{dispatch.targetBot} needs a yes</p>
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
              <p>{todo.title}</p>
              <button type="button" className="solid-btn" onClick={() => void api.patchFamilyTodo(todo.id, { assignee: 'bot', botLane: 'approved' }).then(() => refresh()).then(() => onChanged())}>
                Approve
              </button>
              <button type="button" className="ghost-btn" onClick={() => void api.patchFamilyTodo(todo.id, { assignee: 'shared', botLane: 'none' }).then(() => refresh()).then(() => onChanged())}>
                Dismiss
              </button>
            </div>
          ))}
        {underway.length === 0 && pending.length === 0 && botTodos.length === 0 ? <p className="note">No bot items waiting.</p> : null}
      </article>
    </section>
  )
}
