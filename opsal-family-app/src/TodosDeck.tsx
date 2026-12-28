import { useEffect, useMemo, useState } from 'react'
import { addDays } from '../shared/maintenance'
import { batchOf, HELPER_BOTS, KIDS, MODULE_TAGS, TIMEFRAME_BUCKETS, TODO_DURATIONS, TODO_SCOPES } from '../shared/todo-triage'
import { api, type Dispatch, type FamilyTodo, type MaintenanceItem, type SlotManifest, type TodosMaintenanceState } from './api'
import { Confetti, ProgressRing, SectionTitle } from './ui'

const CATEGORIES = [
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'appliances', label: 'Appliances' },
  { id: 'home_hvac', label: 'Home & HVAC' },
  { id: 'custom', label: 'Custom Assets' },
] as const

function durationLabel(minutes: number): string {
  if (minutes >= 120) return '2h+'
  if (minutes >= 60) return '1h'
  return `${minutes}m`
}

function priorityLabel(priority: FamilyTodo['priority']): string {
  return priority === 'normal' ? 'Medium' : priority === 'high' ? 'High' : 'Low'
}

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
  const [tab, setTab] = useState<'todos' | 'review' | 'maintenance'>('todos')
  const [ownerFilter, setOwnerFilter] = useState<'all' | 'bruce' | 'summer' | 'shared' | 'bot'>('all')
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'high' | 'normal' | 'low'>('all')
  const [durationFilter, setDurationFilter] = useState<'all' | FamilyTodo['durationMinutes']>('all')
  const [bucket, setBucket] = useState<string>('all')
  const [tagFilter, setTagFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<'open' | 'done' | 'snoozed' | 'all'>('open')
  const [sort, setSort] = useState<'priority' | 'due' | 'duration'>('priority')
  const [draft, setDraft] = useState('')
  const [notes, setNotes] = useState('')
  const [link, setLink] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [owner, setOwner] = useState<FamilyTodo['assignee']>('shared')
  const [scope, setScope] = useState<FamilyTodo['scope']>('one-shot')
  const [picked, setPicked] = useState<string[]>([])
  const [priority, setPriority] = useState<'high' | 'normal' | 'low'>('normal')
  const [duration, setDuration] = useState<FamilyTodo['durationMinutes']>(15)
  const [helperBot, setHelperBot] = useState('')
  const [moduleTag, setModuleTag] = useState('')
  const [timeframe, setTimeframe] = useState('soon')
  const [snoozeFor, setSnoozeFor] = useState<string | null>(null)
  const [snoozeDate, setSnoozeDate] = useState('')
  const [error, setError] = useState('')
  const [assetName, setAssetName] = useState('')
  const [task, setTask] = useState('')
  const markLive = dispatches.filter((d) => d.targetBot === 'mark' && !['completed', 'rejected', 'cancelled'].includes(d.status))

  async function refresh() {
    setState(await api.todosMaintenance())
  }

  async function refreshAndNotify() {
    await refresh()
    await onChanged()
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load to-dos'))
  }, [reloadToken])

  const today = state?.today ?? ''
  const todos = useMemo(() => {
    const rows = (state?.todos ?? []).filter((todo) => {
      const snoozed = Boolean(todo.snoozedUntil && today && todo.snoozedUntil > today && todo.status !== 'done')
      if (statusFilter === 'open' && (todo.status === 'done' || snoozed)) return false
      if (statusFilter === 'done' && todo.status !== 'done') return false
      if (statusFilter === 'snoozed' && !snoozed) return false
      if (ownerFilter === 'bot' && todo.assignee !== 'bot') return false
      if (ownerFilter !== 'all' && ownerFilter !== 'bot' && (todo.assignee === 'bot' || todo.ownerId !== ownerFilter)) return false
      if (priorityFilter !== 'all' && todo.priority !== priorityFilter) return false
      if (durationFilter !== 'all' && todo.durationMinutes !== durationFilter) return false
      if (bucket !== 'all' && (todo.timeframe || 'someday') !== bucket) return false
      if (tagFilter !== 'all' && todo.module !== tagFilter && todo.helperBot !== tagFilter && !todo.tags.includes(tagFilter)) return false
      return true
    })
    return rows.sort((a, b) => {
      if (sort === 'duration') return a.durationMinutes - b.durationMinutes
      if (sort === 'due') return (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31')
      const rank = (value: FamilyTodo['priority']) => (value === 'high' ? 0 : value === 'low' ? 2 : 1)
      return rank(a.priority) - rank(b.priority) || (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31')
    })
  }, [state, today, statusFilter, ownerFilter, priorityFilter, durationFilter, bucket, tagFilter, sort])

  const topThree = (state?.todos ?? []).filter((todo) => todo.dailyTop && todo.status !== 'done')
  const openCount = state?.todos.filter((todo) => todo.status !== 'done').length ?? 0
  const doneCount = state?.todos.filter((todo) => todo.status === 'done').length ?? 0
  const reviewGroups = useMemo(() => {
    const groups = new Map<string, FamilyTodo[]>()
    for (const todo of state?.todos ?? []) {
      if (todo.status === 'done') continue
      const key = batchOf(todo.title, todo.tags, todo.module)
      groups.set(key, [...(groups.get(key) ?? []), todo])
    }
    return [...groups.entries()]
  }, [state])

  async function addTodo() {
    if (!draft.trim()) return
    await api.createFamilyTodo({
      title: draft.trim(),
      notes: notes.trim() || undefined,
      link: link.trim() || undefined,
      imageUrl: imageUrl.trim() || undefined,
      dueDate: dueDate || null,
      ownerId: owner === 'bruce' || owner === 'summer' ? owner : 'shared',
      assignee: owner,
      scope,
      priority,
      durationMinutes: duration,
      helperBot: helperBot || null,
      module: moduleTag || null,
      timeframe,
      tags: moduleTag ? [moduleTag] : [],
    })
    setDraft('')
    setNotes('')
    setLink('')
    setImageUrl('')
    setDueDate('')
    await refreshAndNotify()
  }

  return (
    <section className={`deck ${slot.visual.theme}`} data-deck={slot.id} id={`deck-${slot.id}`}>
      <Confetti fire={burst} />
      <div className="deck-hero">
        <div className="slot-icon" aria-hidden="true">
          {slot.visual.icon}
        </div>
        <div>
          <h2>Master To-Do List</h2>
          <p>One shared inbox for Bruce and Summer. Triage to a person or a bot in one tap.</p>
        </div>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}

      <div className="wins-top">
        <ProgressRing value={doneCount} max={Math.max(doneCount + openCount, 1)} label={`${doneCount}/${doneCount + openCount}`} color="#fb7185" />
        <SectionTitle kicker="Shared inbox" title="Daily Top 3" />
      </div>
      <div className="top-three">
        {topThree.length === 0 ? <p className="note">Star up to 3 items for today.</p> : null}
        {topThree.map((todo) => (
          <button key={todo.id} type="button" className="fit-todo" onClick={() => void api.completeFamilyTodo(todo.id).then(() => { onCelebrate(); return refreshAndNotify() })}>
            ★ {todo.title}
          </button>
        ))}
      </div>

      <div className="bucket-tabs">
        {([
          ['todos', 'List'],
          ['review', 'Weekly review'],
          ['maintenance', 'Maintenance'],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'todos' ? (
        <>
          <form
            className="todo-form"
            onSubmit={(event) => {
              event.preventDefault()
              void addTodo().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not add that to-do'))
            }}
          >
            <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="+ Add anything that needs doing" aria-label="Add a to-do" />
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Details" aria-label="Details" />
            <div className="grocery-add-row">
              <input value={link} onChange={(event) => setLink(event.target.value)} placeholder="Link" aria-label="Link" />
              <input value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="Image URL" aria-label="Image URL" />
            </div>
            <label>
              Due date
              <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
            </label>
            <div className="owner-pick">
              {(['bruce', 'summer', 'shared', 'bot'] as const).map((id) => (
                <button key={id} type="button" className={owner === id ? 'on' : ''} onClick={() => setOwner(id)}>
                  {id === 'bruce' ? 'Bruce' : id === 'summer' ? 'Summer' : id === 'bot' ? 'Bot' : 'Shared'}
                </button>
              ))}
              {KIDS.map((kid) => (
                <button key={kid.id} type="button" className={owner === kid.id ? 'on' : ''} onClick={() => setOwner(kid.id)}>
                  {kid.label}
                </button>
              ))}
            </div>
            <div className="owner-pick">
              {TODO_SCOPES.map((item) => (
                <button key={item.id} type="button" className={scope === item.id ? 'on' : ''} onClick={() => setScope(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
            <div className="owner-pick">
              {TODO_DURATIONS.map((minutes) => (
                <button key={minutes} type="button" className={duration === minutes ? 'on' : ''} onClick={() => setDuration(minutes)}>
                  {durationLabel(minutes)}
                </button>
              ))}
            </div>
            <div className="owner-pick">
              {(['high', 'normal', 'low'] as const).map((id) => (
                <button key={id} type="button" className={priority === id ? 'on' : ''} onClick={() => setPriority(id)}>
                  {priorityLabel(id)}
                </button>
              ))}
            </div>
            <div className="owner-pick">
              {HELPER_BOTS.map((bot) => (
                <button key={bot.id} type="button" className={helperBot === bot.id ? 'on' : ''} onClick={() => setHelperBot(helperBot === bot.id ? '' : bot.id)}>
                  {bot.label}
                </button>
              ))}
            </div>
            <div className="owner-pick">
              {MODULE_TAGS.map((tag) => (
                <button key={tag.id} type="button" className={moduleTag === tag.id ? 'on' : ''} onClick={() => setModuleTag(moduleTag === tag.id ? '' : tag.id)}>
                  {tag.label}
                </button>
              ))}
            </div>
            <div className="owner-pick">
              {TIMEFRAME_BUCKETS.map((item) => (
                <button key={item.id} type="button" className={timeframe === item.id ? 'on' : ''} onClick={() => setTimeframe(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
            <button type="submit">Add to the list</button>
          </form>

          <div className="bucket-tabs" aria-label="Timeframe buckets">
            <button type="button" className={bucket === 'all' ? 'on' : ''} onClick={() => setBucket('all')}>
              All buckets
            </button>
            {TIMEFRAME_BUCKETS.map((item) => (
              <button key={item.id} type="button" className={bucket === item.id ? 'on' : ''} onClick={() => setBucket(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
          <div className="bucket-tabs" aria-label="Filters">
            {(['all', 'bruce', 'summer', 'shared', 'bot'] as const).map((id) => (
              <button key={id} type="button" className={ownerFilter === id ? 'on' : ''} onClick={() => setOwnerFilter(id)}>
                {id}
              </button>
            ))}
            {(['all', 'high', 'normal', 'low'] as const).map((id) => (
              <button key={id} type="button" className={priorityFilter === id ? 'on' : ''} onClick={() => setPriorityFilter(id)}>
                {id === 'normal' ? 'medium' : id}
              </button>
            ))}
            {(['open', 'done', 'snoozed', 'all'] as const).map((id) => (
              <button key={id} type="button" className={statusFilter === id ? 'on' : ''} onClick={() => setStatusFilter(id)}>
                {id}
              </button>
            ))}
          </div>
          <div className="bucket-tabs" aria-label="Duration and sort">
            <button type="button" className={durationFilter === 'all' ? 'on' : ''} onClick={() => setDurationFilter('all')}>
              Any length
            </button>
            {TODO_DURATIONS.map((minutes) => (
              <button key={minutes} type="button" className={durationFilter === minutes ? 'on' : ''} onClick={() => setDurationFilter(minutes)}>
                {durationLabel(minutes)}
              </button>
            ))}
            {(['priority', 'due', 'duration'] as const).map((id) => (
              <button key={id} type="button" className={sort === id ? 'on' : ''} onClick={() => setSort(id)}>
                Sort {id}
              </button>
            ))}
          </div>
          <div className="bucket-tabs" aria-label="Tags">
            <button type="button" className={tagFilter === 'all' ? 'on' : ''} onClick={() => setTagFilter('all')}>
              All tags
            </button>
            {MODULE_TAGS.map((tag) => (
              <button key={tag.id} type="button" className={tagFilter === tag.id ? 'on' : ''} onClick={() => setTagFilter(tag.id)}>
                {tag.label}
              </button>
            ))}
            {HELPER_BOTS.map((bot) => (
              <button key={bot.id} type="button" className={tagFilter === bot.id ? 'on' : ''} onClick={() => setTagFilter(bot.id)}>
                {bot.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="solid-btn"
            onClick={() => void api.saveBattleList(picked).then(() => refreshAndNotify())}
          >
            Create battle list for the day
          </button>
          {todos.map((todo) => (
            <article key={todo.id} className={`check-row todo-card ${todo.status === 'done' ? 'is-on' : ''}`}>
              <button
                type="button"
                className={`check-box ${picked.includes(todo.id) ? 'is-picked' : ''}`}
                aria-label={`Select ${todo.title} for today`}
                onClick={() => setPicked((current) => (current.includes(todo.id) ? current.filter((id) => id !== todo.id) : [...current, todo.id]))}
              >
                {picked.includes(todo.id) ? '●' : ''}
              </button>
              <button
                type="button"
                className="check-box"
                aria-label={`Complete ${todo.title}`}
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
                  {todo.assignee === 'bot' ? 'Bot' : KIDS.find((kid) => kid.id === todo.assignee)?.label ?? todo.ownerId} · {priorityLabel(todo.priority)} · {durationLabel(todo.durationMinutes)} · {TODO_SCOPES.find((item) => item.id === todo.scope)?.label ?? 'One-shot'}
                  {todo.dueDate ? ` · due ${todo.dueDate}` : ''}
                  {todo.helperBot ? ` · ${HELPER_BOTS.find((bot) => bot.id === todo.helperBot)?.label}` : ''}
                  {todo.module ? ` · ${MODULE_TAGS.find((tag) => tag.id === todo.module)?.label ?? todo.module}` : ''}
                  {todo.snoozedUntil && today && todo.snoozedUntil > today ? ` · snoozed until ${todo.snoozedUntil}` : ''}
                </em>
                <span>{todo.title}</span>
                {todo.notes ? <span className="note">{todo.notes}</span> : null}
                {todo.link ? (
                  <a href={todo.link} target="_blank" rel="noreferrer">
                    Open link
                  </a>
                ) : null}
                {todo.imageUrl ? <img className="todo-image" src={todo.imageUrl} alt="" /> : null}
                {todo.maintenanceBadge ? <i className="maint-badge">Maintenance</i> : null}
              </span>
              {todo.status !== 'done' ? (
                <span className="owner-pick">
                  {(['bruce', 'summer', 'shared', 'bot'] as const).map((id) => (
                    <button
                      key={id}
                      type="button"
                      className="ghost-btn"
                      onClick={() => void api.patchFamilyTodo(todo.id, { assignee: id, ownerId: id === 'bruce' || id === 'summer' ? id : 'shared' }).then(() => refreshAndNotify())}
                    >
                      {id === 'bot' ? 'Bot' : id === 'bruce' ? 'Bruce' : id === 'summer' ? 'Summer' : 'Shared'}
                    </button>
                  ))}
                  {KIDS.map((kid) => (
                    <button key={kid.id} type="button" className="ghost-btn" onClick={() => void api.patchFamilyTodo(todo.id, { assignee: kid.id, ownerId: 'shared' }).then(() => refreshAndNotify())}>
                      {kid.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() =>
                      void api
                        .patchFamilyTodo(todo.id, { dailyTop: !todo.dailyTop })
                        .then(() => refreshAndNotify())
                        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Daily Top 3 is full'))
                    }
                  >
                    {todo.dailyTop ? 'Unstar' : 'Star'}
                  </button>
                </span>
              ) : null}
              {todo.status !== 'done' ? (
                todo.snoozedUntil && today && todo.snoozedUntil > today ? (
                  <button type="button" className="ghost-btn" onClick={() => void api.patchFamilyTodo(todo.id, { snoozedUntil: null }).then(() => refreshAndNotify())}>
                    Unsnooze
                  </button>
                ) : (
                  <span className="owner-pick">
                    <button type="button" className="ghost-btn" onClick={() => void api.snoozeFamilyTodo(todo.id, addDays(today, 1)).then(() => refreshAndNotify())}>
                      Tomorrow
                    </button>
                    <button type="button" className="ghost-btn" onClick={() => void api.snoozeFamilyTodo(todo.id, addDays(today, 7)).then(() => refreshAndNotify())}>
                      Next week
                    </button>
                    <button type="button" className="ghost-btn" onClick={() => setSnoozeFor(snoozeFor === todo.id ? null : todo.id)}>
                      Pick a date
                    </button>
                    {snoozeFor === todo.id ? (
                      <input
                        type="date"
                        value={snoozeDate}
                        aria-label="Snooze until"
                        onChange={(event) => {
                          setSnoozeDate(event.target.value)
                          if (event.target.value) void api.snoozeFamilyTodo(todo.id, event.target.value).then(() => refreshAndNotify())
                        }}
                      />
                    ) : null}
                  </span>
                )
              ) : null}
            </article>
          ))}
        </>
      ) : null}

      {tab === 'review' ? (
        <section>
          <p className="note">Sunday review: pick this week’s focus and batch similar tasks.</p>
          {reviewGroups.map(([label, items]) => (
            <article className="today-card" key={label}>
              <h3>{label}</h3>
              {items.map((todo) => (
                <button
                  key={todo.id}
                  type="button"
                  className="fit-todo"
                  onClick={() =>
                    void api
                      .patchFamilyTodo(todo.id, { dailyTop: true, timeframe: 'this_week' })
                      .then(() => refreshAndNotify())
                      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Daily Top 3 is full'))
                  }
                >
                  {todo.dailyTop ? '★ ' : ''}
                  {todo.title}
                </button>
              ))}
            </article>
          ))}
        </section>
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
            {state.templates.map((item) => (
              <article className="kid-sheet" key={item.id}>
                <h3>
                  {item.assetName}: {item.task}
                </h3>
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
              void api.createMaintenance({ assetName: assetName.trim(), task: task.trim(), category: 'custom', intervalDays: 90, leadWindowDays: 14, assignedTo: 'shared' }).then(() => {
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
            <button type="submit" className="solid-btn">
              Add maintenance item
            </button>
          </form>
        </>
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
        Next due {item.nextDueDate} · every {item.intervalDays} days
      </p>
      <button type="button" className="solid-btn" onClick={onComplete}>
        Complete & schedule next
      </button>
    </article>
  )
}
