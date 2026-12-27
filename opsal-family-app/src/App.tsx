import { useEffect, useRef, useState } from 'react'
import { HeaderBanner } from './art'
import { FinanceDeck } from './FinanceDeck'
import { FreedomDeck } from './FreedomDeck'
import { BuySellDeck } from './BuySellDeck'
import { NextDaysSheet } from './NextDaysSheet'
import { TodayHome } from './TodayHome'
import { TripsDeck } from './TripsDeck'
import { GroceryDeck } from './GroceryDeck'
import { HealthcareDeck } from './HealthcareDeck'
import { HomeschoolDeck } from './HomeschoolDeck'
import { MealDeck } from './MealDeck'
import { Spotlight } from './Spotlight'
import { TodosDeck } from './TodosDeck'
import { WeatherCard } from './WeatherCard'
import { api, type BoardState, type Dispatch, type PersonId, type SlotManifest, type SpotlightState, type WeatherState } from './api'
import { readDeepLink, registerNativePush } from './native'
import { SectionTitle } from './ui'
import './index.css'

export default function App({ person, onLock, onSwitch }: { person: PersonId; onLock: () => void; onSwitch: () => void }) {
  const [board, setBoard] = useState<BoardState | null>(null)
  const [spotlight, setSpotlight] = useState<SpotlightState | null>(null)
  const [weather, setWeather] = useState<WeatherState | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [dispatches, setDispatches] = useState<Dispatch[]>([])
  const [brief, setBrief] = useState<{ briefDate: string; shortText: string; voice?: { script: string } } | null>(null)
  const [active, setActive] = useState('goals')
  const [drawer, setDrawer] = useState<'hub' | 'settings' | 'brief' | 'next3' | 'weather' | 'spotlight' | null>(null)
  const [view, setView] = useState<'today' | 'todos' | 'modules' | 'money'>('today')
  const [menuOpen, setMenuOpen] = useState(false)
  const [burst, setBurst] = useState(false)
  const [error, setError] = useState('')
  const trackRef = useRef<HTMLDivElement>(null)
  const didJump = useRef(false)

  async function refresh() {
    const [nextBoard, nextDispatches, nextBrief, nextSpotlight, nextWeather] = await Promise.all([
      api.board(),
      api.dispatches(),
      api.brief(),
      api.spotlight(),
      api.weather().catch(() => null),
    ])
    setBoard(nextBoard)
    setDispatches(nextDispatches)
    setBrief(nextBrief)
    setSpotlight(nextSpotlight)
    setWeather(nextWeather)
    setRefreshKey((value) => value + 1)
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
    const target = link.startsWith('module/') ? link.split('/')[1] || slots[0]?.id || 'goals' : slots[0]?.id || 'goals'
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
      let bestDistance = Number.POSITIVE_INFINITY
      const viewCenter = view.left + view.width / 2
      const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4
      if (atEnd && cards.length) {
        best = cards[cards.length - 1]
      } else {
        for (const card of cards) {
          const box = card.getBoundingClientRect()
          const distance = Math.abs(box.left + box.width / 2 - viewCenter)
          if (distance < bestDistance) {
            bestDistance = distance
            best = card
          }
        }
      }
      const id = best?.dataset.deck
      if (id) setActive(id)
    }
    track.addEventListener('scroll', onScroll, { passive: true })
    return () => track.removeEventListener('scroll', onScroll)
  }, [board])

  const slots = board?.slots ?? []
  const pending = dispatches.filter((d) => d.status === 'awaiting_approval')

  function jumpTo(id: string) {
    const track = trackRef.current
    const card = track?.querySelector<HTMLElement>(`[data-deck="${id}"]`)
    if (track && card) {
      const max = track.scrollWidth - track.clientWidth
      const centered = card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2
      track.scrollTo({ left: Math.min(Math.max(centered, 0), max), behavior: 'smooth' })
      setActive(id)
    }
  }

  function nudge(dir: number) {
    const track = trackRef.current
    const card = track?.querySelector<HTMLElement>('.deck')
    if (!track || !card) return
    track.scrollBy({ left: dir * (card.offsetWidth + 14), behavior: 'smooth' })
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
            <button type="button" className="person-chip" onClick={onSwitch}>
              {person === 'bruce' ? 'Bruce' : 'Summer'}
            </button>
            <button type="button" className="ghost-btn" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
              Menu{pending.length ? ` ${pending.length}` : ''}
            </button>
          </div>
        </div>
        {menuOpen ? (
          <div className="header-menu">
            <button type="button" className="ghost-btn" onClick={() => { setMenuOpen(false); setDrawer('brief') }}>Brief</button>
            <button type="button" className="ghost-btn" onClick={() => { setMenuOpen(false); setDrawer('next3') }}>Next 3 days</button>
            <button type="button" className="ghost-btn" onClick={() => { setMenuOpen(false); setDrawer('hub') }}>Approvals {pending.length ? pending.length : ''}</button>
            <button type="button" className="ghost-btn" onClick={() => { setMenuOpen(false); setDrawer('settings') }}>Settings</button>
            <button type="button" className="ghost-btn" onClick={() => { setMenuOpen(false); onLock() }}>Lock</button>
          </div>
        ) : null}
        <div className="mode-toggle" role="tablist" aria-label="Today, to-dos, modules, or monthly money">
          {([
            ['today', 'Today'],
            ['todos', 'To-Dos'],
            ['modules', 'Modules'],
            ['money', 'Monthly Money'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>
              {label}
            </button>
          ))}
        </div>
        <nav className="jump-strip" aria-label="Slot jump strip" hidden={view !== 'modules'}>
          {slots.filter((slot) => slot.id !== 'retirement' && slot.id !== 'finance' && slot.id !== 'todos').map((slot) => (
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
        {view === 'today' ? (
          <div className="status-badges">
            <button type="button" className="status-badge" onClick={() => setDrawer('weather')}>
              {weather?.todayWeather
                ? `${weather.todayWeather.icon} ${weather.todayWeather.highF}° / ${weather.todayWeather.lowF}°`
                : 'Weather'}
            </button>
            <button type="button" className="status-badge" onClick={() => setDrawer('next3')}>
              Next 3 days
            </button>
          </div>
        ) : null}
      </header>

      {view === 'today' ? (
        <TodayHome person={person} dispatches={dispatches} onChanged={() => refresh()} onOpenNextDays={() => setDrawer('next3')} />
      ) : null}

      {view === 'todos' && slots.find((slot) => slot.id === 'todos') ? (
        <div className="single-deck">
          <TodosDeck
            reloadToken={refreshKey}
            slot={slots.find((slot) => slot.id === 'todos')!}
            person={person}
            burst={burst}
            dispatches={dispatches}
            onChanged={async () => {
              await refresh()
            }}
            onCelebrate={() => {
              setBurst(true)
              window.setTimeout(() => setBurst(false), 1200)
            }}
            onOpenHub={() => setDrawer('hub')}
            onDemoAppointment={() => void api.demoAppointment().then(() => refresh()).then(() => setDrawer('hub'))}
          />
        </div>
      ) : null}

      {view === 'money' ? (
        <div className="money-month">
          {slots.find((slot) => slot.id === 'finance') ? <FinanceDeck slot={slots.find((slot) => slot.id === 'finance')!} /> : null}
          {slots.find((slot) => slot.id === 'retirement') ? (
            <FreedomDeck slot={slots.find((slot) => slot.id === 'retirement')!} onOpenTrips={() => { setView('modules'); jumpTo('vacation') }} />
          ) : null}
        </div>
      ) : null}

      <div className="stage" hidden={view !== 'modules'}>
        <button type="button" className="chevron left" aria-label="Previous slot" onClick={() => nudge(-1)}>
          ‹
        </button>
        <button type="button" className="chevron right" aria-label="Next slot" onClick={() => nudge(1)}>
          ›
        </button>
        <div className="deck-track" ref={trackRef}>
          {slots.filter((slot) => slot.id !== 'retirement' && slot.id !== 'finance' && slot.id !== 'todos').map((slot) =>
            slot.id === 'groceries' ? (
              <GroceryDeck key={slot.id} slot={slot} />
            ) : slot.id === 'meals' ? (
              <MealDeck key={slot.id} slot={slot} />
            ) : slot.id === 'homeschool' ? (
              <HomeschoolDeck key={slot.id} slot={slot} />
            ) : slot.id === 'purchases' ? (
              <BuySellDeck key={slot.id} slot={slot} reloadToken={refreshKey} onChanged={() => refresh()} />
            ) : slot.id === 'vacation' ? (
              <TripsDeck key={slot.id} slot={slot} reloadToken={refreshKey} onChanged={() => refresh()} />
            ) : slot.id === 'healthcare' ? (
              <HealthcareDeck key={slot.id} slot={slot} reloadToken={refreshKey} />
            ) : (
              <EmptyDeck key={slot.id} slot={slot} summary={board.summaries.find((s) => s.slotId === slot.id)?.headline} />
            ),
          )}
        </div>
      </div>

      <div className="dots" aria-label="Slot progress" hidden={view !== 'modules'}>
        {slots.filter((slot) => slot.id !== 'retirement' && slot.id !== 'finance' && slot.id !== 'todos').map((slot) => (
          <button key={slot.id} type="button" className={active === slot.id ? 'on' : ''} aria-label={slot.title} onClick={() => jumpTo(slot.id)} />
        ))}
      </div>

      {drawer === 'next3' ? <NextDaysSheet onClose={() => setDrawer(null)} /> : null}
      {drawer === 'weather' ? (
        <div className="sheet-backdrop" onClick={() => setDrawer(null)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="Weather and wilderness gear">
            <WeatherCard state={weather} />
            <button type="button" className="ghost-btn" onClick={() => setDrawer(null)}>Close</button>
          </div>
        </div>
      ) : null}
      {drawer === 'spotlight' ? (
        <div className="sheet-backdrop" onClick={() => setDrawer(null)}>
          <div className="sheet spotlight-sheet" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="Imminent and needs attention">
            <Spotlight
              state={spotlight}
              onJump={(moduleId) => {
                setDrawer(null)
                jumpTo(moduleId)
              }}
              onChanged={() => refresh()}
            />
            <button type="button" className="ghost-btn" onClick={() => setDrawer(null)}>Close</button>
          </div>
        </div>
      ) : null}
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
