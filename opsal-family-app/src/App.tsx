import { useEffect, useMemo, useRef, useState } from 'react'
import { api, type BoardState, type Dispatch, type ModuleItem, type PersonId, type SlotManifest } from './api'
import { HeaderBanner } from './art'
import { FinanceDeck } from './FinanceDeck'
import { FreedomDeck } from './FreedomDeck'
import { BuySellDeck } from './BuySellDeck'
import { TripsDeck } from './TripsDeck'
import { GroceryDeck } from './GroceryDeck'
import { HomeschoolDeck } from './HomeschoolDeck'
import { MealDeck } from './MealDeck'
import { readDeepLink, registerNativePush } from './native'
import { Confetti, ProgressRing, SectionTitle } from './ui'
import './index.css'

const TAGS = ['sell', 'appointment', 'errand', 'home'] as const

export default function App({ person, onLock, onSwitch }: { person: PersonId; onLock: () => void; onSwitch: () => void }) {
  const [board, setBoard] = useState<BoardState | null>(null)
  const [dispatches, setDispatches] = useState<Dispatch[]>([])
  const [brief, setBrief] = useState<{ briefDate: string; shortText: string; voice?: { script: string } } | null>(null)
  const [active, setActive] = useState('goals')
  const [drawer, setDrawer] = useState<'hub' | 'settings' | 'brief' | null>(null)
  const [filter, setFilter] = useState<'all' | 'open' | 'done' | PersonId>('all')
  const [tagFilter, setTagFilter] = useState<string>('all')
  const [draft, setDraft] = useState('')
  const [draftTags, setDraftTags] = useState<string[]>([])
  const [owner, setOwner] = useState<PersonId>(person)
  const [burst, setBurst] = useState(false)
  const [error, setError] = useState('')
  const trackRef = useRef<HTMLDivElement>(null)
  const didJump = useRef(false)

  async function refresh() {
    const [nextBoard, nextDispatches, nextBrief] = await Promise.all([api.board(), api.dispatches(), api.brief()])
    setBoard(nextBoard)
    setDispatches(nextDispatches)
    setBrief(nextBrief)
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load the board'))
    void registerNativePush(person)
    const link = readDeepLink()
    if (link.startsWith('module/')) setActive(link.split('/')[1] || 'todos')
    if (link.startsWith('approval/') || link.startsWith('dispatch/')) setDrawer('hub')
    if (link.startsWith('brief/')) setDrawer('brief')
  }, [person])

  useEffect(() => {
    if (!board || didJump.current) return
    const link = readDeepLink()
    const target = link.startsWith('module/') ? link.split('/')[1] || 'todos' : 'todos'
    let tries = 0
    let frame = 0
    const tick = () => {
      if (!trackRef.current) {
        if (tries++ < 30) frame = window.requestAnimationFrame(tick)
        return
      }
      didJump.current = true
      jumpTo(target)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [board])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const onScroll = () => {
      const cards = [...track.querySelectorAll<HTMLElement>('.deck')]
      const view = track.getBoundingClientRect()
      let best = cards[0]
      let bestVisible = -1
      for (const card of cards) {
        const box = card.getBoundingClientRect()
        const visible = Math.max(0, Math.min(box.right, view.right) - Math.max(box.left, view.left))
        if (visible > bestVisible) {
          bestVisible = visible
          best = card
        }
      }
      const id = best?.dataset.deck
      if (id) setActive(id)
    }
    track.addEventListener('scroll', onScroll, { passive: true })
    return () => track.removeEventListener('scroll', onScroll)
  }, [board])

  const slots = board?.slots ?? []
  const todos = (board?.items ?? []).filter((item) => item.slotId === 'todos')
  const pending = dispatches.filter((d) => d.status === 'awaiting_approval')
  const visibleTodos = useMemo(() => {
    return todos.filter((todo) => {
      if (filter === 'open' && todo.status === 'done') return false
      if (filter === 'done' && todo.status !== 'done') return false
      if ((filter === 'bruce' || filter === 'summer') && todo.ownerId !== filter) return false
      if (tagFilter !== 'all' && !todo.tags.includes(tagFilter)) return false
      return true
    })
  }, [todos, filter, tagFilter])

  function jumpTo(id: string) {
    const track = trackRef.current
    const card = track?.querySelector<HTMLElement>(`[data-deck="${id}"]`)
    if (track && card) {
      const max = track.scrollWidth - track.clientWidth
      const pad = Number.parseFloat(getComputedStyle(track).paddingLeft) || 16
      track.scrollTo({ left: Math.min(Math.max(card.offsetLeft - pad, 0), max), behavior: 'smooth' })
      setActive(id)
    }
  }

  function nudge(dir: number) {
    const track = trackRef.current
    const card = track?.querySelector<HTMLElement>('.deck')
    if (!track || !card) return
    track.scrollBy({ left: dir * (card.offsetWidth + 14), behavior: 'smooth' })
  }

  async function addTodo() {
    if (!draft.trim()) return
    await api.createTodo({ title: draft.trim(), tags: draftTags, ownerId: owner })
    setDraft('')
    setDraftTags([])
    await refresh()
    if (draftTags.includes('sell')) setDrawer('hub')
  }

  async function toggleTodo(todo: ModuleItem) {
    const next = todo.status === 'done' ? 'open' : 'done'
    await api.patchTodo(todo.id, { status: next })
    if (next === 'done') {
      setBurst(true)
      window.setTimeout(() => setBurst(false), 1200)
    }
    await refresh()
  }

  if (!board) {
    return (
      <div className="lock-screen">
        <div className="lock-card">
          <p className="kicker">Family board</p>
          <h1>Opsal Family</h1>
          <p className="lock-copy">{error || 'Opening the shared board…'}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="app">
      <header className="command-bar">
        <div className="brand-row">
          <HeaderBanner className="brand-art" />
          <div className="brand-copy">
            <h1>Opsal Family</h1>
            <p>Swipe the slots · shared board for Bruce and Summer · Bot Hub is live</p>
          </div>
          <div className="header-actions">
            <button type="button" className="ghost-btn" onClick={() => setDrawer('brief')}>
              Brief
            </button>
            <button type="button" className="ghost-btn approval-chip" onClick={() => setDrawer('hub')}>
              Approvals {pending.length ? pending.length : ''}
            </button>
            <button type="button" className="person-chip" onClick={onSwitch}>
              {person === 'bruce' ? 'Bruce' : 'Summer'}
            </button>
            <button type="button" className="ghost-btn" onClick={() => setDrawer('settings')}>
              Settings
            </button>
            <button type="button" className="ghost-btn lock-chip" onClick={onLock}>
              Lock
            </button>
          </div>
        </div>
        <nav className="jump-strip" aria-label="Slot jump strip">
          {slots.map((slot) => (
            <button
              key={slot.id}
              type="button"
              className={`jump-pill ${slot.visual.theme} ${active === slot.id ? 'on' : ''}`}
              onClick={() => jumpTo(slot.id)}
            >
              {slot.visual.icon} {slot.visual.railLabel}
            </button>
          ))}
        </nav>
      </header>

      <div className="stage">
        <button type="button" className="chevron left" aria-label="Previous slot" onClick={() => nudge(-1)}>
          ‹
        </button>
        <button type="button" className="chevron right" aria-label="Next slot" onClick={() => nudge(1)}>
          ›
        </button>
        <div className="deck-track" ref={trackRef}>
          {slots.map((slot) =>
            slot.id === 'finance' ? (
              <FinanceDeck key={slot.id} slot={slot} />
            ) : slot.id === 'groceries' ? (
              <GroceryDeck key={slot.id} slot={slot} />
            ) : slot.id === 'meals' ? (
              <MealDeck key={slot.id} slot={slot} />
            ) : slot.id === 'homeschool' ? (
              <HomeschoolDeck key={slot.id} slot={slot} />
            ) : slot.id === 'purchases' ? (
              <BuySellDeck key={slot.id} slot={slot} onChanged={() => refresh()} />
            ) : slot.id === 'vacation' ? (
              <TripsDeck key={slot.id} slot={slot} onChanged={() => refresh()} />
            ) : slot.id === 'retirement' ? (
              <FreedomDeck key={slot.id} slot={slot} onOpenTrips={() => jumpTo('vacation')} />
            ) : slot.id === 'todos' ? (
              <TodosDeck
                key={slot.id}
                slot={slot}
                todos={visibleTodos}
                allCount={todos.length}
                doneCount={todos.filter((t) => t.status === 'done').length}
                filter={filter}
                tagFilter={tagFilter}
                draft={draft}
                draftTags={draftTags}
                owner={owner}
                burst={burst}
                dispatches={dispatches}
                onFilter={setFilter}
                onTagFilter={setTagFilter}
                onDraft={setDraft}
                onDraftTags={setDraftTags}
                onOwner={setOwner}
                onAdd={() => void addTodo()}
                onToggle={(todo) => void toggleTodo(todo)}
                onOpenHub={() => setDrawer('hub')}
                onDemoAppointment={() => void api.demoAppointment().then(() => refresh()).then(() => setDrawer('hub'))}
              />
            ) : (
              <EmptyDeck key={slot.id} slot={slot} summary={board.summaries.find((s) => s.slotId === slot.id)?.headline} />
            ),
          )}
        </div>
      </div>

      <div className="dots" aria-label="Slot progress">
        {slots.map((slot) => (
          <button key={slot.id} type="button" className={active === slot.id ? 'on' : ''} aria-label={slot.title} onClick={() => jumpTo(slot.id)} />
        ))}
      </div>

      {drawer === 'hub' ? (
        <HubDrawer
          person={person}
          dispatches={dispatches}
          onClose={() => setDrawer(null)}
          onDecide={async (id, decision, chosen) => {
            await api.decide(id, decision, chosen)
            await refresh()
          }}
        />
      ) : null}
      {drawer === 'settings' ? <SettingsDrawer person={person} board={board} onClose={() => setDrawer(null)} onSaved={() => void refresh()} /> : null}
      {drawer === 'brief' ? (
        <div className="sheet-backdrop" onClick={() => setDrawer(null)}>
          <div className="sheet brief-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Morning brief">
            <SectionTitle kicker="Before 6:00 AM PT" title="Morning Meeting Brief" extra={<button className="ghost-btn" type="button" onClick={() => setDrawer(null)}>Close</button>} />
            <p className="brief-date">{brief?.briefDate}</p>
            <p className="brief-text">{brief?.shortText || 'Standups are still collecting.'}</p>
            {brief?.voice?.script ? (
              <button
                type="button"
                className="solid-btn"
                onClick={() => {
                  const utter = new SpeechSynthesisUtterance(brief.voice?.script || '')
                  window.speechSynthesis.speak(utter)
                }}
              >
                Play 60-second voice brief
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function EmptyDeck({ slot, summary }: { slot: SlotManifest; summary?: string }) {
  return (
    <section className={`deck ${slot.visual.theme}`} data-deck={slot.id} id={`deck-${slot.id}`}>
      <div className="deck-hero">
        <div className="slot-icon" aria-hidden="true">
          {slot.visual.icon}
        </div>
        <div>
          <h2>{slot.title}</h2>
          <p>{slot.description}</p>
        </div>
      </div>
      <div className="empty-slot">
        <div className="empty-orbit">{slot.visual.icon}</div>
        <h3>Coming soon</h3>
        <p>{slot.visual.emptyStateCopy}</p>
        <p className="note">{summary || 'Slot reserved'} · Bot Hub wiring ready</p>
        <div className="badge-row">
          {(slot.permissions.botWriters ?? []).map((bot) => (
            <span className="mini-badge" key={bot}>
              {bot}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

function TodosDeck({
  slot,
  todos,
  allCount,
  doneCount,
  filter,
  tagFilter,
  draft,
  draftTags,
  owner,
  burst,
  dispatches,
  onFilter,
  onTagFilter,
  onDraft,
  onDraftTags,
  onOwner,
  onAdd,
  onToggle,
  onOpenHub,
  onDemoAppointment,
}: {
  slot: SlotManifest
  todos: ModuleItem[]
  allCount: number
  doneCount: number
  filter: 'all' | 'open' | 'done' | PersonId
  tagFilter: string
  draft: string
  draftTags: string[]
  owner: PersonId
  burst: boolean
  dispatches: Dispatch[]
  onFilter: (value: 'all' | 'open' | 'done' | PersonId) => void
  onTagFilter: (value: string) => void
  onDraft: (value: string) => void
  onDraftTags: (value: string[]) => void
  onOwner: (value: PersonId) => void
  onAdd: () => void
  onToggle: (todo: ModuleItem) => void
  onOpenHub: () => void
  onDemoAppointment: () => void
}) {
  const markLive = dispatches.filter((d) => d.targetBot === 'mark' && !['completed', 'rejected', 'cancelled'].includes(d.status))
  return (
    <section className="deck coral" data-deck="todos" id="deck-todos">
      <Confetti fire={burst} />
      <div className="deck-hero">
        <div className="slot-icon">{slot.visual.icon}</div>
        <div>
          <h2>{slot.title}</h2>
          <p>Shared wins for Bruce and Summer. Tag a sell to-do and Mark drafts the listing.</p>
        </div>
      </div>
      <div className="wins-top">
        <ProgressRing value={doneCount} max={Math.max(allCount, 1)} label={`${doneCount}/${allCount}`} color="#fb7185" />
        <SectionTitle kicker="Live module" title="Family To-Dos" />
      </div>
      <div className="bucket-tabs">
        {(['all', 'open', 'done', 'bruce', 'summer'] as const).map((id) => (
          <button key={id} type="button" className={filter === id ? 'on' : ''} onClick={() => onFilter(id)}>
            {id}
          </button>
        ))}
      </div>
      <div className="bucket-tabs">
        {['all', ...TAGS].map((id) => (
          <button key={id} type="button" className={tagFilter === id ? 'on' : ''} onClick={() => onTagFilter(id)}>
            {id}
          </button>
        ))}
      </div>
      {todos.map((todo) => (
        <button key={todo.id} type="button" className={`check-row ${todo.status === 'done' ? 'is-on' : ''}`} onClick={() => onToggle(todo)}>
          <span className="check-box">{todo.status === 'done' ? '✓' : ''}</span>
          <span className="check-copy">
            <em>
              {todo.ownerId || 'family'} · {todo.tags.join(', ') || 'untagged'}
              {todo.data.listingStatus ? ` · ${String(todo.data.listingStatus)}` : ''}
            </em>
            <span>{todo.title}</span>
          </span>
        </button>
      ))}
      <form
        className="todo-form"
        onSubmit={(e) => {
          e.preventDefault()
          onAdd()
        }}
      >
        <input value={draft} onChange={(e) => onDraft(e.target.value)} placeholder="+ Add a family to-do" aria-label="Add a to-do" />
        <div className="tag-pick">
          {TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              className={draftTags.includes(tag) ? 'on' : ''}
              onClick={() => onDraftTags(draftTags.includes(tag) ? draftTags.filter((t) => t !== tag) : [...draftTags, tag])}
            >
              {tag}
            </button>
          ))}
        </div>
        <div className="owner-pick">
          <button type="button" className={owner === 'bruce' ? 'on' : ''} onClick={() => onOwner('bruce')}>
            Bruce
          </button>
          <button type="button" className={owner === 'summer' ? 'on' : ''} onClick={() => onOwner('summer')}>
            Summer
          </button>
          <button type="submit">Add</button>
        </div>
      </form>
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
      <p className="hint">Swipe for the reserved slots →</p>
    </section>
  )
}

function HubDrawer({
  person,
  dispatches,
  onClose,
  onDecide,
}: {
  person: PersonId
  dispatches: Dispatch[]
  onClose: () => void
  onDecide: (id: string, decision: 'approve' | 'reject' | 'request_changes', chosen?: Record<string, unknown>) => Promise<void>
}) {
  const pending = dispatches.filter((d) => d.status === 'awaiting_approval')
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet hub-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Bot Hub and approvals">
        <SectionTitle kicker="Bot Hub" title="Approvals & dispatches" extra={<button className="ghost-btn" type="button" onClick={onClose}>Close</button>} />
        <p className="note">{person === 'summer' ? 'Summer' : 'Bruce'} can approve without waiting on the other admin.</p>
        {pending.length === 0 ? <p className="note">No approvals waiting. Tag a to-do sell, or flag a healthcare appointment.</p> : null}
        {pending.map((dispatch) => (
          <ApprovalCard key={dispatch.id} dispatch={dispatch} onDecide={onDecide} />
        ))}
        <SectionTitle kicker="Lifecycle" title="Recent dispatches" />
        {dispatches.slice(0, 8).map((dispatch) => (
          <article className="dispatch-card" key={dispatch.id}>
            <strong>
              {dispatch.targetBot} · {dispatch.status}
            </strong>
            <span>
              {dispatch.autonomyTier} · {String(dispatch.instruction.title ?? dispatch.instruction.itemName ?? dispatch.instruction.reason ?? '')}
            </span>
          </article>
        ))}
      </div>
    </div>
  )
}

function ApprovalCard({
  dispatch,
  onDecide,
}: {
  dispatch: Dispatch
  onDecide: (id: string, decision: 'approve' | 'reject' | 'request_changes', chosen?: Record<string, unknown>) => Promise<void>
}) {
  const dates = Array.isArray(dispatch.instruction.preferredDates) ? (dispatch.instruction.preferredDates as string[]) : []
  const [date, setDate] = useState(dates[0] ?? '')
  const saleGate = dispatch.instruction.kind === 'sale_listing' || dispatch.preparedResult?.requiresPricePickup === true
  const [price, setPrice] = useState(String(dispatch.preparedResult?.salePriceUsd ?? dispatch.instruction.salePriceUsd ?? ''))
  const [pickup, setPickup] = useState(String(dispatch.preparedResult?.pickupLocation ?? dispatch.instruction.pickupLocation ?? ''))
  const draft = dispatch.preparedResult
  return (
    <article className="approval-card">
      <p className="kicker">{dispatch.autonomyTier.replace('_', ' ')}</p>
      <h3>
        {saleGate ? 'Sale price and pickup need a yes' : dispatch.targetBot === 'mark' ? 'Mark drafted a listing' : dispatch.targetBot === 'call-bot' ? 'Call Bot needs a date' : dispatch.targetBot}
      </h3>
      <p>{String(draft?.draftBody ?? dispatch.instruction.reason ?? dispatch.instruction.title ?? 'A bot is waiting.')}</p>
      {saleGate ? (
        <>
          <label className="date-pick">
            Sale price
            <input value={price} onChange={(e) => setPrice(e.target.value)} />
          </label>
          <label className="date-pick">
            Pickup location
            <input value={pickup} onChange={(e) => setPickup(e.target.value)} />
          </label>
        </>
      ) : null}
      {dates.length ? (
        <label className="date-pick">
          Appointment date
          <select value={date} onChange={(e) => setDate(e.target.value)}>
            {dates.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="vote-row">
        <button
          type="button"
          className="approve"
          onClick={() =>
            void onDecide(
              dispatch.id,
              'approve',
              saleGate ? { salePriceUsd: Number(price), pickupLocation: pickup } : date ? { date } : undefined,
            )
          }
        >
          Approve
        </button>
        <button type="button" className="later" onClick={() => void onDecide(dispatch.id, 'reject')}>
          Reject
        </button>
        {saleGate ? (
          <button type="button" className="ghost-btn" onClick={() => void onDecide(dispatch.id, 'request_changes')}>
            Revise
          </button>
        ) : null}
      </div>
    </article>
  )
}

function SettingsDrawer({
  person,
  board,
  onClose,
  onSaved,
}: {
  person: PersonId
  board: BoardState
  onClose: () => void
  onSaved: () => void
}) {
  const [quiet, setQuiet] = useState<Record<string, unknown> | null>(null)
  const [rules, setRules] = useState<Record<string, unknown>[]>([])
  const [audit, setAudit] = useState<Record<string, unknown>[]>([])
  const [bots, setBots] = useState<{ id: string; displayName: string; status: string }[]>([])

  useEffect(() => {
    void Promise.all([api.quietHours(), api.notificationRules(), api.audit(), api.bots()]).then(([q, r, a, b]) => {
      setQuiet(q)
      setRules(r)
      setAudit(a)
      setBots(b)
    })
  }, [])

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Settings">
        <SectionTitle kicker={`${person} · full admin`} title="Notifications & quiet hours" extra={<button className="ghost-btn" type="button" onClick={onClose}>Close</button>} />
        {quiet ? (
          <form
            className="settings-form"
            onSubmit={(e) => {
              e.preventDefault()
              void api.saveQuietHours(quiet).then(onSaved)
            }}
          >
            <label>
              Quiet hours
              <select
                value={quiet.enabled === false ? 'off' : 'on'}
                onChange={(e) => setQuiet({ ...quiet, enabled: e.target.value === 'on' })}
              >
                <option value="on">On, 21:30–06:00 PT</option>
                <option value="off">Off</option>
              </select>
            </label>
            <label>
              Behavior
              <select value={String(quiet.behavior ?? 'hold_until_end')} onChange={(e) => setQuiet({ ...quiet, behavior: e.target.value })}>
                <option value="hold_until_end">Hold until morning</option>
                <option value="deliver_silently">Deliver silently</option>
                <option value="drop_if_stale">Drop if stale</option>
              </select>
            </label>
            <button type="submit" className="solid-btn">
              Save quiet hours
            </button>
          </form>
        ) : null}
        <button type="button" className="ghost-btn" onClick={() => void api.testPush()}>
          Send test push
        </button>
        <SectionTitle kicker="Either admin" title="Board order" />
        <button
          type="button"
          className="ghost-btn"
          onClick={() => {
            const next = [...board.layout.slotOrder].reverse()
            void api.saveLayout(next, board.layout.version).then(onSaved)
          }}
        >
          Reverse slot order
        </button>
        <SectionTitle kicker="Rules" title="Notification rules" />
        {rules.map((rule) => (
          <p className="note" key={String(rule.id)}>
            {String(rule.name)} · {String(rule.channel)}
          </p>
        ))}
        <SectionTitle kicker="Hub" title="Registered bots" />
        {bots.map((bot) => (
          <p className="note" key={bot.id}>
            {bot.displayName} · {bot.status}
          </p>
        ))}
        <SectionTitle kicker="Who changed what" title="Audit log" />
        {audit.slice(0, 8).map((entry) => (
          <p className="note" key={String(entry.id)}>
            {String(entry.summary)}
          </p>
        ))}
      </div>
    </div>
  )
}
