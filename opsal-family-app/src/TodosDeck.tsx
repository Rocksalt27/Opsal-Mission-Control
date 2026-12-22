import { useEffect, useState } from 'react'
import { api, type Dispatch, type MaintenanceItem, type SlotManifest, type TodosMaintenanceState } from './api'
import { Confetti, ProgressRing, SectionTitle } from './ui'

const TAGS = ['sell', 'appointment', 'errand', 'home'] as const
const TIMEFRAMES = [
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This week' },
  { id: 'before_dec_31', label: 'Before Dec 31' },
  { id: 'january', label: 'January' },
  { id: 'feb_march', label: 'Feb–March' },
  { id: 'someday', label: 'Someday / big projects' },
  { id: 'other', label: 'Other' },
] as const
const CATEGORIES = [
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'appliances', label: 'Appliances' },
  { id: 'home_hvac', label: 'Home & HVAC' },
  { id: 'custom', label: 'Custom Assets' },
] as const

export function TodosDeck({
  slot,
  burst,
  dispatches,
  reloadToken,
  onChanged,
  onCelebrate,
  onOpenHub,
  onDemoAppointment,
}: {
  slot: SlotManifest
  burst: boolean
  dispatches: Dispatch[]
  reloadToken?: number
  onChanged: () => Promise<void> | void
  onCelebrate: () => void
  onOpenHub: () => void
  onDemoAppointment: () => void
}) {
  const [state, setState] = useState<TodosMaintenanceState | null>(null)
  const [tab, setTab] = useState<'todos' | 'maintenance' | 'calendar'>('todos')
  const [filter, setFilter] = useState<'all' | 'open' | 'bruce' | 'summer' | 'shared'>('open')
  const [draft, setDraft] = useState('')
  const [draftTags, setDraftTags] = useState<string[]>([])
  const [owner, setOwner] = useState<'bruce' | 'summer' | 'shared'>('shared')
  const [priority, setPriority] = useState<'high' | 'normal' | 'low'>('normal')
  const [dueDate, setDueDate] = useState('')
  const [assetName, setAssetName] = useState('')
  const [task, setTask] = useState('')
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]['id']>('custom')
  const [error, setError] = useState('')
  const markLive = dispatches.filter((d) => d.targetBot === 'mark' && !['completed', 'rejected', 'cancelled'].includes(d.status))

  async function refresh() {
    const next = await api.todosMaintenance()
    setState(next)
  }

  async function refreshAndNotify() {
    await refresh()
    await onChanged()
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load to-dos'))
  }, [reloadToken])

  const todos = (state?.todos ?? []).filter((todo) => {
    const snoozed = Boolean(todo.snoozedUntil && state && todo.snoozedUntil > state.today && todo.status !== 'done')
    if (filter === 'open' && (todo.status === 'done' || snoozed)) return false
    if (filter === 'bruce' || filter === 'summer' || filter === 'shared') return todo.ownerId === filter
    return true
  })
  const openCount = state?.todos.filter((todo) => todo.status !== 'done').length ?? 0
  const doneCount = state?.todos.filter((todo) => todo.status === 'done').length ?? 0

  return (
    <section className={`deck ${slot.visual.theme}`} data-deck={slot.id} id={`deck-${slot.id}`}>
      <Confetti fire={burst} />
      <div className="deck-hero">
        <div className="slot-icon" aria-hidden="true">
          {slot.visual.icon}
        </div>
        <div>
          <h2>Family To-Do List</h2>
          <p>Shared wins for Bruce, Summer, and the household. Due maintenance surfaces here automatically.</p>
        </div>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}

      <div className="wins-top">
        <ProgressRing value={doneCount} max={Math.max(doneCount + openCount, 1)} label={`${doneCount}/${doneCount + openCount}`} color="#fb7185" />
        <SectionTitle kicker="Front and center" title="Family To-Dos" />
      </div>

      <div className="bucket-tabs">
        {(['todos', 'maintenance', 'calendar'] as const).map((id) => (
          <button key={id} type="button" className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {id === 'todos' ? 'To-Dos' : id === 'maintenance' ? 'Maintenance' : 'Calendar Sync'}
          </button>
        ))}
      </div>

      {tab === 'todos' ? (
        <>
          <div className="bucket-tabs">
            {(['open', 'all', 'bruce', 'summer', 'shared'] as const).map((id) => (
              <button key={id} type="button" className={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>
                {id}
              </button>
            ))}
          </div>
          {TIMEFRAMES.map((group) => {
            const items = todos
              .filter((todo) => (todo.timeframe || 'other') === group.id)
              .sort((a, b) => (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31'))
            if (!items.length) return null
            return (
              <section key={group.id}>
                <p className="kicker">{group.label}</p>
                {items.map((todo) => (
                  <article key={todo.id} className={`check-row todo-card ${todo.status === 'done' ? 'is-on' : ''}`}>
                    <button
                      type="button"
                      className="check-box"
                      onClick={() =>
                        void api.completeFamilyTodo(todo.id).then(() => {
                          onCelebrate()
                          return refreshAndNotify()
                        })
                      }
                    >
                      {todo.status === 'done' ? '✓' : ''}
                    </button>
                    <span className="check-copy">
                      <em>
                        {todo.ownerId} · {todo.priority}
                        {todo.dueDate ? ` · due ${todo.dueDate}` : ''}
                        {todo.snoozedUntil && state && todo.snoozedUntil > state.today ? ` · snoozed until ${todo.snoozedUntil}` : ''}
                        {todo.module ? ` · ${todo.module}` : ''}
                      </em>
                      <span>{todo.title}</span>
                      {todo.maintenanceBadge ? <i className="maint-badge">Maintenance</i> : null}
                    </span>
                    {todo.status !== 'done' ? (
                      todo.snoozedUntil && state && todo.snoozedUntil > state.today ? (
                        <button
                          type="button"
                          className="ghost-btn"
                          onClick={() => void api.patchFamilyTodo(todo.id, { snoozedUntil: null }).then(() => refreshAndNotify())}
                        >
                          Unsnooze
                        </button>
                      ) : (
                        <button type="button" className="ghost-btn" onClick={() => void api.snoozeFamilyTodo(todo.id).then(() => refreshAndNotify())}>
                          Snooze
                        </button>
                      )
                    ) : null}
                  </article>
                ))}
              </section>
            )
          })}
          <form
            className="todo-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!draft.trim()) return
              void api
                .createFamilyTodo({ title: draft.trim(), tags: draftTags, ownerId: owner, priority, dueDate: dueDate || null })
                .then(async () => {
                  const sold = draftTags.includes('sell')
                  setDraft('')
                  setDraftTags([])
                  setDueDate('')
                  await refreshAndNotify()
                  if (sold) onOpenHub()
                })
            }}
          >
            <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="+ Add a family to-do" aria-label="Add a to-do" />
            <div className="tag-pick">
              {TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={draftTags.includes(tag) ? 'on' : ''}
                  onClick={() => setDraftTags(draftTags.includes(tag) ? draftTags.filter((item) => item !== tag) : [...draftTags, tag])}
                >
                  {tag}
                </button>
              ))}
            </div>
            <div className="owner-pick">
              {(['bruce', 'summer', 'shared'] as const).map((id) => (
                <button key={id} type="button" className={owner === id ? 'on' : ''} onClick={() => setOwner(id)}>
                  {id === 'bruce' ? 'Bruce' : id === 'summer' ? 'Summer' : 'Shared'}
                </button>
              ))}
            </div>
            <div className="owner-pick">
              {(['high', 'normal', 'low'] as const).map((id) => (
                <button key={id} type="button" className={priority === id ? 'on' : ''} onClick={() => setPriority(id)}>
                  {id}
                </button>
              ))}
            </div>
            <label>
              Due date
              <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
            </label>
            <button type="submit">Add</button>
          </form>
        </>
      ) : null}

      {tab === 'maintenance' && state ? (
        <>
          {CATEGORIES.map((group) => {
            const items = state.maintenance.filter((item) => item.category === group.id)
            if (!items.length) return null
            return (
              <article className="rewards-card" key={group.id}>
                <p className="kicker">{group.label}</p>
                {items.map((item) => (
                  <MaintenanceCard key={item.id} item={item} onComplete={() => void api.completeMaintenance(item.id).then(() => refreshAndNotify())} />
                ))}
              </article>
            )
          })}
          <article className="rewards-card">
            <p className="kicker">Starter templates</p>
            <p className="note">These are starter templates. Activate, customize, or add your own.</p>
            {state.templates.map((item) => (
              <article className="kid-sheet" key={item.id}>
                <p className="kicker">Starter template · {item.category.replace('_', ' ')}</p>
                <h3>
                  {item.assetName}: {item.task}
                </h3>
                <p className="note">
                  Every {item.intervalDays} days · lead {item.leadWindowDays} days · {item.assignedTo}
                </p>
                <button type="button" className="solid-btn" onClick={() => void api.activateMaintenanceTemplate(item.id).then(() => refreshAndNotify())}>
                  Activate template
                </button>
              </article>
            ))}
          </article>
          <form
            className="theme-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!assetName.trim() || !task.trim()) return
              void api.createMaintenance({ assetName: assetName.trim(), task: task.trim(), category, intervalDays: 90, leadWindowDays: 14, assignedTo: 'shared' }).then(() => {
                setAssetName('')
                setTask('')
                return refreshAndNotify()
              })
            }}
          >
            <p className="kicker">Add a custom asset</p>
            <label>
              Asset name
              <input value={assetName} onChange={(event) => setAssetName(event.target.value)} />
            </label>
            <label>
              Task
              <input value={task} onChange={(event) => setTask(event.target.value)} />
            </label>
            <div className="owner-pick">
              {CATEGORIES.map((group) => (
                <button key={group.id} type="button" className={category === group.id ? 'on' : ''} onClick={() => setCategory(group.id)}>
                  {group.label}
                </button>
              ))}
            </div>
            <button type="submit" className="solid-btn">
              Add maintenance item
            </button>
          </form>
        </>
      ) : null}

      {tab === 'calendar' && state ? (
        <article className="rewards-card">
          <p className="kicker">Shared family Google Calendar</p>
          <h3>Maintenance calendar sync</h3>
          <p className="note">Queue a dated task for Boss Bot or Chief Bot, mark it synced, or download the .ics feed.</p>
          <button
            type="button"
            className="solid-btn"
            onClick={() =>
              void api.maintenanceIcs().then((ics) => {
                const blob = new Blob([ics], { type: 'text/calendar' })
                const url = URL.createObjectURL(blob)
                const link = document.createElement('a')
                link.href = url
                link.download = 'opsal-maintenance.ics'
                link.click()
                URL.revokeObjectURL(url)
              })
            }
          >
            Download .ics feed
          </button>
          {state.calendar.map((item) => (
            <article className="kid-sheet" key={item.id}>
              <h3>{item.title}</h3>
              <p>
                {item.date} · {item.calendarSyncStatus === 'queued_for_calendar' ? 'calendar queued' : item.calendarSyncStatus.replaceAll('_', ' ')}
              </p>
              <div className="owner-pick">
                <button type="button" className="ghost-btn" onClick={() => void api.syncMaintenanceCalendar(item.id, 'queued_for_calendar').then(() => refreshAndNotify())}>
                  Queue calendar sync
                </button>
                <button type="button" className="solid-btn" onClick={() => void api.syncMaintenanceCalendar(item.id, 'synced').then(() => refreshAndNotify())}>
                  Mark synced
                </button>
              </div>
            </article>
          ))}
        </article>
      ) : null}

      {markLive.length ? (
        <p className="caption">
          Mark is on {markLive.length} sell {markLive.length === 1 ? 'flow' : 'flows'}.{' '}
          <button type="button" className="text-link" onClick={onOpenHub}>
            Open approvals
          </button>
        </p>
      ) : null}
      <button type="button" className="ghost-btn" style={{ marginTop: 10 }} onClick={onDemoAppointment}>
        Healthcare flagged an appointment
      </button>
    </section>
  )
}

function MaintenanceCard({ item, onComplete }: { item: MaintenanceItem; onComplete: () => void }) {
  return (
    <article className="kid-sheet">
      <p className="kicker">{item.status}</p>
      <h3>
        {item.assetName}: {item.task}
      </h3>
      <p>
        Next due {item.nextDueDate} · every {item.intervalDays} days · lead {item.leadWindowDays} days
      </p>
      <p className="note">
        Last completed {item.lastCompletedDate ?? 'not yet'} · {item.assignedTo}
        {item.notes ? ` · ${item.notes}` : ''}
      </p>
      <button type="button" className="solid-btn" onClick={onComplete}>
        Complete & schedule next
      </button>
    </article>
  )
}
