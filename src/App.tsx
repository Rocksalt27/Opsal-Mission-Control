import { useEffect, useMemo, useRef, useState } from 'react'
import type { BoardPayload } from './board'
import {
  ChefArt,
  CountdownArt,
  FireStationArt,
  HeaderBanner,
  KidStickerArt,
  LetterBadge,
  MoneyGaugeArt,
  MountainArt,
  NorthStarArt,
  RobotAvatar,
  StreakFlame,
  WeatherArt,
} from './art'
import {
  addCustomTodo,
  loadState,
  saveState,
  setBucket,
  setDecision,
  setMode,
  toggleCheck,
  toggleShift,
} from './storage'
import type { BoardState, BucketId, DecisionVote, DeckId } from './types'
import { CheckRow, Confetti, FuelMeter, ProgressRing, SectionTitle } from './ui'
import './index.css'

const DECKS: {
  id: DeckId
  label: string
  short: string
  theme: string
}[] = [
  { id: 'wins', label: 'Doable Wins', short: 'Wins', theme: 'coral' },
  { id: 'money', label: 'Money Ladder', short: 'Money', theme: 'emerald' },
  { id: 'meals', label: 'Cook Mode', short: 'Meals', theme: 'amber' },
  { id: 'school', label: 'Homeschool', short: 'Studio', theme: 'sky' },
  { id: 'horizon', label: 'Countdowns', short: 'Horizon', theme: 'sunset' },
  { id: 'bots', label: 'Bot Squad', short: 'Bots', theme: 'violet' },
]

const BUCKETS: { id: BucketId; label: string }[] = [
  { id: 'dated', label: 'Dated / Short-Term' },
  { id: 'shared', label: 'Shared Family & Home' },
  { id: 'purchase', label: 'Purchase Goals' },
  { id: 'longterm', label: 'Longer-Term & Tech' },
]

function money(n: number) {
  return `$${n.toLocaleString()}`
}

export default function App({ board, onLock }: { board: BoardPayload; onLock: () => void }) {
  const [state, setState] = useState<BoardState>(() => loadState())
  const [active, setActive] = useState<DeckId>('wins')
  const [draft, setDraft] = useState('')
  const [cookOpen, setCookOpen] = useState(false)
  const [flipped, setFlipped] = useState<Record<string, boolean>>({})
  const [burst, setBurst] = useState(false)
  const activeRef = useRef<DeckId>('wins')
  const trackRef = useRef<HTMLDivElement>(null)
  const modeReady = useRef(false)

  const winsDone = board.wins.filter((w) => state.checks[w.id]).length
  const mode = state.mode

  useEffect(() => {
    saveState(state)
  }, [state])

  useEffect(() => {
    activeRef.current = active
  }, [active])

  useEffect(() => {
    const track = trackRef.current
    const card = track?.querySelector<HTMLElement>(`[data-deck="${activeRef.current}"]`)
    const target = card?.querySelector<HTMLElement>(mode === 'today' ? '.today-block' : '.horizon-block')
    if (!modeReady.current) {
      modeReady.current = true
      if (mode === 'horizon') target?.scrollIntoView({ block: 'start' })
      return
    }
    target?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [mode])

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
      const id = best?.dataset.deck as DeckId | undefined
      if (id) setActive(id)
    }
    track.addEventListener('scroll', onScroll, { passive: true })
    return () => track.removeEventListener('scroll', onScroll)
  }, [])

  const visibleHorizon = useMemo(
    () => [
      ...board.horizonTodos.filter((t) => t.bucket === state.bucket),
      ...state.customTodos.filter((t) => t.bucket === state.bucket),
    ],
    [board.horizonTodos, state.bucket, state.customTodos],
  )

  function jumpTo(id: DeckId) {
    const track = trackRef.current
    const card = track?.querySelector<HTMLElement>(`[data-deck="${id}"]`)
    if (track && card) {
      const max = track.scrollWidth - track.clientWidth
      const pad = Number.parseFloat(getComputedStyle(track).paddingLeft) || 16
      const left = Math.min(Math.max(card.offsetLeft - pad, 0), max)
      track.scrollTo({ left, behavior: 'smooth' })
      setActive(id)
    }
  }

  function nudge(dir: number) {
    const track = trackRef.current
    const card = track?.querySelector<HTMLElement>('.deck')
    if (!track || !card) return
    track.scrollBy({ left: dir * (card.offsetWidth + 14), behavior: 'smooth' })
  }

  function copy(text: string) {
    void navigator.clipboard?.writeText(text)
  }

  return (
    <div className="app">
      <header className="command-bar">
        <div className="brand-row">
          <HeaderBanner className="brand-art" />
          <div className="brand-copy">
            <h1>Opsal Family Mission Control</h1>
            <p>Swipe the decks · tap to check things off · it saves on this device</p>
          </div>
          <div className="header-actions">
            <div className="mode-toggle" role="tablist" aria-label="Today or Horizon">
              <button type="button" className={mode === 'today' ? 'on' : ''} onClick={() => setState((s) => setMode(s, 'today'))}>
                Today
              </button>
              <button type="button" className={mode === 'horizon' ? 'on' : ''} onClick={() => setState((s) => setMode(s, 'horizon'))}>
                Horizon
              </button>
            </div>
            <button type="button" className="ghost-btn lock-chip" onClick={onLock}>
              Lock
            </button>
          </div>
        </div>
        <div className="pills">
          {board.statusPills.map((pill, index) => (
            <span className="status-pill" key={pill}>
              {index === 1 ? <WeatherArt /> : null}
              {pill}
            </span>
          ))}
        </div>
        <nav className="jump-strip" aria-label="Station jump strip">
          {DECKS.map((deck) => (
            <button
              key={deck.id}
              type="button"
              className={`jump-pill ${deck.theme} ${active === deck.id ? 'on' : ''}`}
              onClick={() => jumpTo(deck.id)}
            >
              {deck.short}
            </button>
          ))}
        </nav>
      </header>

      <div className="stage">
        <button type="button" className="chevron left" aria-label="Previous deck" onClick={() => nudge(-1)}>
          ‹
        </button>
        <button type="button" className="chevron right" aria-label="Next deck" onClick={() => nudge(1)}>
          ›
        </button>
        <div className="deck-track" ref={trackRef}>
          <section className="deck coral" data-deck="wins" id="deck-wins">
            <Confetti fire={burst} />
            <div className="deck-hero">
              <FireStationArt className="hero-art" />
              <div>
                <h2>Doable Wins</h2>
                <p>{board.winsKicker}</p>
              </div>
            </div>

            <div className="today-block">
              <div className="wins-top">
                <ProgressRing value={winsDone} max={board.wins.length} label={`${winsDone}/${board.wins.length}`} color="#fb7185" />
                <SectionTitle kicker="Spotlight" title="1–2 Doable Wins Today" />
              </div>
              <div className="win-grid">
                {board.wins.map((win, i) => (
                  <button
                    key={win.id}
                    type="button"
                    className={`win-card ${state.checks[win.id] ? 'is-on' : ''}`}
                    onClick={() => {
                      setState((s) => {
                        const next = toggleCheck(s, win.id)
                        const done = board.wins.filter((w) => next.checks[w.id]).length
                        if (done === board.wins.length) {
                          setBurst(true)
                          window.setTimeout(() => setBurst(false), 1200)
                        }
                        return next
                      })
                    }}
                  >
                    <span className="win-num">{state.checks[win.id] ? '✓' : i + 1}</span>
                    <span>
                      <strong>{win.title}</strong>
                      <span>{win.hint}</span>
                    </span>
                  </button>
                ))}
              </div>
              <p className="caption">Log to-dos without auto-planning until asked; spotlight 1–2 doable wins a day.</p>
              <SectionTitle kicker="This week" title="Dated To-Dos" />
              {board.weekTodos.map((todo) => (
                <CheckRow
                  key={todo.id}
                  checked={!!state.checks[todo.id]}
                  onToggle={() => setState((s) => toggleCheck(s, todo.id))}
                  when={todo.when}
                  title={todo.title}
                />
              ))}
            </div>
            <div className="horizon-block">
              <SectionTitle kicker="Horizon" title="4-Bucket To-Do Board" />
              <div className="bucket-tabs">
                {BUCKETS.map((b) => (
                  <button key={b.id} type="button" className={state.bucket === b.id ? 'on' : ''} onClick={() => setState((s) => setBucket(s, b.id))}>
                    {b.label}
                  </button>
                ))}
              </div>
              {visibleHorizon.map((todo) => (
                <CheckRow
                  key={todo.id}
                  checked={!!state.checks[todo.id]}
                  onToggle={() => setState((s) => toggleCheck(s, todo.id))}
                  title={'title' in todo ? todo.title : todo.text}
                />
              ))}
              <form
                className="add-row"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!draft.trim()) return
                  setState((s) => addCustomTodo(s, draft, s.bucket))
                  setDraft('')
                }}
              >
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="+ Add To-Do"
                  aria-label="Add a to-do"
                />
                <button type="submit">Add</button>
              </form>
            </div>
            <p className="hint">Swipe left for Money & Goal Ladder →</p>
          </section>

          <section className="deck emerald" data-deck="money" id="deck-money">
            <div className="deck-hero">
              <MoneyGaugeArt className="hero-art" />
              <div>
                <h2>Money & Goal Ladder</h2>
                <p>{board.money.snapshotBlurb}</p>
              </div>
            </div>
            <div className="today-block">
              <div className="money-top">
                <ProgressRing value={board.money.spent} max={board.money.spendCap} label={money(board.money.spent)} color="#34d399" />
                <div>
                  <SectionTitle kicker="Dec 1–20 MTD" title="Live Spending Snapshot" />
                  <p className="note">{board.money.metersNote}</p>
                </div>
              </div>
              {board.money.meters.map((m) => (
                <FuelMeter key={m.id} label={m.label} used={m.used} cap={m.cap} target={m.target} watch={m.tone === 'watch'} />
              ))}
              <div className="note">
                {board.money.uncategorizedLabel} <span className="clean-badge">{board.money.uncategorized}</span>
              </div>
              <div className="note" style={{ marginTop: 8 }}>
                {board.money.timberlineLabel} {money(board.money.timberline.saved)} / {money(board.money.timberline.goal)} by {board.money.timberline.due}{' '}
                <span className="flag-pill">{board.money.monarchLabel} {money(board.money.timberline.monarch)} · reconcile</span>
              </div>
              <div className="note" style={{ marginTop: 8 }}>
                {board.money.siennaBudget}
              </div>
              <p className="caption">{board.money.caption}</p>
            </div>
            <div className="horizon-block">
              <MountainArt className="hero-art wide-art" />
              <SectionTitle kicker="7-month climb" title="Illustrated Goal Ladder" />
              <div className="ladder">
                {board.ladder.map((step) => (
                  <div className="step" key={step.step}>
                    <div className="step-num">{step.step}</div>
                    <div>
                      <strong>
                        {step.title} · {step.amount}
                      </strong>
                      <span>
                        {step.when} · {step.note}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <SectionTitle
                kicker="Jan–Mar"
                title="Overtime Shift Tracker"
                extra={<strong>{state.otShifts.length} of 12 shifts</strong>}
              />
              <div className="shifts">
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`shift ${state.otShifts.includes(n) ? 'on' : ''}`}
                    onClick={() => setState((s) => toggleShift(s, n))}
                    aria-pressed={state.otShifts.includes(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className="north-star">
                <NorthStarArt />
                <div>
                  <p className="kicker">North Star</p>
                  <h3>{board.northStar.title}</h3>
                  <p className="note">{board.northStar.note}</p>
                </div>
              </div>
            </div>
          </section>

          <section className="deck amber" data-deck="meals" id="deck-meals">
            <div className="deck-hero">
              <ChefArt className="hero-art" />
              <div>
                <h2>Simple-First Meals</h2>
                <p>Glanceable plates, macros, and a big Cook Mode button.</p>
              </div>
            </div>
            <div className="today-block meal-grid">
              <article className="meal-card">
                <h3>{board.meals.kids.title}</h3>
                <p>{board.meals.kids.blurb}</p>
              </article>
              {[board.meals.bruce, board.meals.summer].map((person) => (
                <article className="meal-card" key={person.name}>
                  <h3>{person.name}</h3>
                  <div className="kcal">{person.kcal.toLocaleString()} kcal</div>
                  <div className="macros">
                    <span className="macro p">{person.p}g P</span>
                    <span className="macro f">{person.f}g F</span>
                    <span className="macro c">{person.c}g C</span>
                  </div>
                  <p>{person.note}</p>
                </article>
              ))}
            </div>
            <button type="button" className="solid-btn" style={{ marginTop: 12, background: '#fb923c', color: '#431407' }} onClick={() => setCookOpen(true)}>
              Open Cook Mode & MacroFactor
            </button>
            <p className="note" style={{ marginTop: 10 }}>
              {board.meals.coming}
            </p>
            <div className="streak horizon-block">
              <div className="letter-hero">
                <StreakFlame />
                <div>
                  <p className="kicker">{board.streak.kicker}</p>
                  <h3>{board.streak.title}</h3>
                  <p>{board.streak.range}</p>
                </div>
              </div>
              <div className="streak-bar" aria-hidden="true">
                <i />
              </div>
            </div>
          </section>

          <section className="deck sky" data-deck="school" id="deck-school">
            <div className="deck-hero">
              <KidStickerArt className="hero-art" />
              <div>
                <h2>Homeschool Studio</h2>
                <p>{board.school.blurb}</p>
              </div>
            </div>
            <div className="today-block kid-grid">
              {board.school.kids.map((kid) => (
                <article className="kid-card" key={kid.id}>
                  <p className="kicker">{kid.kicker}</p>
                  {kid.letter ? (
                    <div className="letter-hero">
                      <div className="big-letter">{kid.letter}</div>
                      <div>
                        <h3>{kid.title}</h3>
                        {kid.lines.map((line) => (
                          <p key={line}>{line}</p>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      <h3>{kid.title}</h3>
                      {kid.lines.map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </>
                  )}
                  {kid.badges ? (
                    <div className="badge-row">
                      {kid.badges.map((badge) => (
                        <span className="mini-badge" key={badge}>
                          {badge}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {kid.letters ? (
                    <div className="sticker-board">
                      {kid.letters.map((item) => (
                        <LetterBadge key={item.letter} letter={item.letter} earned={item.earned} />
                      ))}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
            <a className="drive-btn" href={board.school.driveFolder} target="_blank" rel="noreferrer">
              {board.school.driveLabel}
            </a>
          </section>

          <section className="deck sunset" data-deck="horizon" id="deck-horizon">
            <div className="deck-hero">
              <CountdownArt kind="lodge" className="hero-art" />
              <div>
                <h2>Horizon Countdowns</h2>
                <p>Tap a card to flip it. Swipe the adventures sideways.</p>
              </div>
            </div>
            <div className="horizon-block flip-row">
              {board.countdowns.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`flip ${flipped[item.id] ? 'is-flipped' : ''}`}
                  onClick={() => setFlipped((f) => ({ ...f, [item.id]: !f[item.id] }))}
                >
                  <div className="flip-inner">
                    <div className="flip-face">
                      <CountdownArt kind={item.art} />
                      <p className="days">{item.days}</p>
                      <strong>{item.title}</strong>
                    </div>
                    <div className="flip-face flip-back">
                      <p className="kicker">{item.date}</p>
                      <h3>{item.title}</h3>
                      <p>{item.detail}</p>
                      <p>Tap to flip back</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="deck violet" data-deck="bots" id="deck-bots">
            <div className="deck-hero">
              <RobotAvatar kind="chief" className="hero-art" />
              <div>
                <h2>Bot Squad HQ</h2>
                <p>Green means ready. Amber means a decision is waiting.</p>
              </div>
            </div>
            <div className="today-block bot-grid">
              {board.bots.map((bot) => (
                <article className="bot-card" key={bot.id}>
                  <RobotAvatar kind={bot.avatar} />
                  <div>
                    <h3>
                      <span className={`dot ${bot.status}`} />
                      {bot.name}
                    </h3>
                    <div className="role">{bot.role}</div>
                    <p className="watch">Watching: {bot.watching}</p>
                  </div>
                </article>
              ))}
              {board.futureBots.map((bot) => (
                <article className="future-card" key={bot.id}>
                  <RobotAvatar kind="future" />
                  <div>
                    <h3>{bot.name}</h3>
                    <div className="role">{bot.role}</div>
                  </div>
                </article>
              ))}
            </div>
            <div className="horizon-block">
              <SectionTitle kicker="Decisions Deck" title="Approve · Discuss · Later" />
              {board.decisions.map((d) => {
                const vote = state.decisions[d.id]
                return (
                  <article className="decision" key={d.id}>
                    <em>{d.area}</em>
                    <div>{d.title}</div>
                    <div className="vote-row">
                      {(['approve', 'discuss', 'later'] as DecisionVote[]).map((v) => (
                        <button
                          key={v}
                          type="button"
                          className={`${v} ${vote === v ? 'on' : ''}`}
                          onClick={() => setState((s) => setDecision(s, d.id, v))}
                        >
                          {v[0].toUpperCase() + v.slice(1)}
                        </button>
                      ))}
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        </div>
      </div>

      <div className="dots" aria-label="Deck progress">
        {DECKS.map((deck) => (
          <button
            key={deck.id}
            type="button"
            className={active === deck.id ? 'on' : ''}
            aria-label={deck.label}
            onClick={() => jumpTo(deck.id)}
          />
        ))}
      </div>

      {cookOpen ? (
        <div className="sheet-backdrop" onClick={() => setCookOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Cook Mode and MacroFactor">
            <SectionTitle kicker="Cook Mode" title="Station-friendly fallback" extra={<button className="ghost-btn" type="button" onClick={() => setCookOpen(false)}>Close</button>} />
            <p>If the planned plate slips, pack from:</p>
            <ul>
              {board.meals.fallback.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div className="copy-line">
              <span>{board.meals.bruceLine}</span>
              <button type="button" onClick={() => copy(board.meals.bruceLine)}>
                Copy
              </button>
            </div>
            <div className="copy-line">
              <span>{board.meals.summerLine}</span>
              <button type="button" onClick={() => copy(board.meals.summerLine)}>
                Copy
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
