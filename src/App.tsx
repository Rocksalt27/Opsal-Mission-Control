import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BOTS,
  BUCKETS,
  COUNTDOWNS,
  DECISIONS,
  DECKS,
  DRIVE_FOLDER,
  FUTURE_BOTS,
  HORIZON_TODOS,
  LADDER,
  MEALS,
  MONEY,
  WEEK_TODOS,
  WINS,
} from './data'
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
import type { BoardState, DecisionVote, DeckId } from './types'
import { CheckRow, Confetti, FuelMeter, ProgressRing, SectionTitle } from './ui'
import './index.css'

function money(n: number) {
  return `$${n.toLocaleString()}`
}

export default function App() {
  const [state, setState] = useState<BoardState>(() => loadState())
  const [active, setActive] = useState<DeckId>('wins')
  const [draft, setDraft] = useState('')
  const [cookOpen, setCookOpen] = useState(false)
  const [flipped, setFlipped] = useState<Record<string, boolean>>({})
  const [burst, setBurst] = useState(false)
  const activeRef = useRef<DeckId>('wins')
  const trackRef = useRef<HTMLDivElement>(null)
  const modeReady = useRef(false)

  const winsDone = WINS.filter((w) => state.checks[w.id]).length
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
      ...HORIZON_TODOS.filter((t) => t.bucket === state.bucket),
      ...state.customTodos.filter((t) => t.bucket === state.bucket),
    ],
    [state.bucket, state.customTodos],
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
          <div className="mode-toggle" role="tablist" aria-label="Today or Horizon">
            <button type="button" className={mode === 'today' ? 'on' : ''} onClick={() => setState((s) => setMode(s, 'today'))}>
              Today
            </button>
            <button type="button" className={mode === 'horizon' ? 'on' : ''} onClick={() => setState((s) => setMode(s, 'horizon'))}>
              Horizon
            </button>
          </div>
        </div>
        <div className="pills">
          <span className="status-pill">Station 20 · 24h Shift</span>
          <span className="status-pill">
            <WeatherArt /> West Linn 42°F · Rain
          </span>
          <span className="status-pill">7:30 PM Green Ember</span>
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
                <p>Warm coral board for today’s two wins and family to-dos.</p>
              </div>
            </div>

            <div className="today-block">
              <div className="wins-top">
                <ProgressRing value={winsDone} max={2} label={`${winsDone}/2`} color="#fb7185" />
                <SectionTitle kicker="Spotlight" title="1–2 Doable Wins Today" />
              </div>
              <div className="win-grid">
                {WINS.map((win, i) => (
                  <button
                    key={win.id}
                    type="button"
                    className={`win-card ${state.checks[win.id] ? 'is-on' : ''}`}
                      onClick={() => {
                        setState((s) => {
                          const next = toggleCheck(s, win.id)
                          const done = WINS.filter((w) => next.checks[w.id]).length
                          if (done === 2) {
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
              {WEEK_TODOS.map((todo) => (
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
                <p>Emerald snapshot for Dec 1–20, then the 7-month climb.</p>
              </div>
            </div>
            <div className="today-block">
              <div className="money-top">
                <ProgressRing value={MONEY.spent} max={8952} label={money(MONEY.spent)} color="#34d399" />
                <div>
                  <SectionTitle kicker="Dec 1–20 MTD" title="Live Spending Snapshot" />
                  <p className="note">Spent so far this month. Fuel meters show the Ramit buckets.</p>
                </div>
              </div>
              {MONEY.meters.map((m) => (
                <FuelMeter key={m.id} label={m.label} used={m.used} cap={m.cap} target={m.target} watch={m.tone === 'watch'} />
              ))}
              <div className="note">
                Monarch Uncategorized: <span className="clean-badge">0 of 79 · Green clean</span>
              </div>
              <div className="note" style={{ marginTop: 8 }}>
                Timberline Trip Goal: {money(MONEY.timberline.saved)} / {money(MONEY.timberline.goal)} by {MONEY.timberline.due}{' '}
                <span className="flag-pill">Monarch target {money(MONEY.timberline.monarch)} · reconcile</span>
              </div>
              <p className="caption">Ramit targets exclude pre-tax 10% investing. Monarch feed gives Bruce & Summer live visibility.</p>
            </div>
            <div className="horizon-block">
              <MountainArt className="hero-art wide-art" />
              <SectionTitle kicker="7-month climb" title="Illustrated Goal Ladder" />
              <div className="ladder">
                {LADDER.map((step) => (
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
                  <h3>Apr 2037 · Retire at 53</h3>
                  <p className="note">About $1.53M PERS equivalent.</p>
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
                <h3>{MEALS.kids.title}</h3>
                <p>{MEALS.kids.blurb}</p>
              </article>
              <article className="meal-card">
                <h3>Bruce</h3>
                <div className="kcal">{MEALS.bruce.kcal.toLocaleString()} kcal</div>
                <div className="macros">
                  <span className="macro p">{MEALS.bruce.p}g P</span>
                  <span className="macro f">{MEALS.bruce.f}g F</span>
                  <span className="macro c">{MEALS.bruce.c}g C</span>
                </div>
                <p>{MEALS.bruce.note}</p>
              </article>
              <article className="meal-card">
                <h3>Summer</h3>
                <div className="kcal">{MEALS.summer.kcal.toLocaleString()} kcal</div>
                <div className="macros">
                  <span className="macro p">{MEALS.summer.p}g P</span>
                  <span className="macro f">{MEALS.summer.f}g F</span>
                  <span className="macro c">{MEALS.summer.c}g C</span>
                </div>
                <p>{MEALS.summer.note}</p>
              </article>
            </div>
            <button type="button" className="solid-btn" style={{ marginTop: 12, background: '#fb923c', color: '#431407' }} onClick={() => setCookOpen(true)}>
              Open Cook Mode & MacroFactor
            </button>
            <p className="note" style={{ marginTop: 10 }}>
              Tailored Bruce & Summer side-by-side meal cards coming as preferred foods are dialed in so whoever is cooking can prep easily for both.
            </p>
            <div className="streak horizon-block">
              <div className="letter-hero">
                <StreakFlame />
                <div>
                  <p className="kicker">90-Day No-Alcohol Streak</p>
                  <h3>Day 3 of 90</h3>
                  <p>Dec 18, 2026 – Mar 18, 2027</p>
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
                <p>Sky-blue cards for Annon and Cameron.</p>
              </div>
            </div>
            <div className="today-block kid-grid">
              <article className="kid-card">
                <p className="kicker">Annon · Age 8</p>
                <div className="letter-hero">
                  <div className="big-letter">r</div>
                  <div>
                    <h3>Print Reset</h3>
                    <p>Day 4 of 43 · Dec 17–Jan 29</p>
                    <p>Then Palmer cursive early Feb</p>
                  </div>
                </div>
                <div className="badge-row">
                  <span className="mini-badge">Word Work Level 1 · List 8</span>
                  <span className="mini-badge">Starts Mon Dec 21</span>
                  <span className="mini-badge">Phonics notes Dec 28</span>
                  <span className="mini-badge">Fri/Sat Brave Writer · Green Ember Dart cue</span>
                  <span className="mini-badge">Jan 16 Green Ember Party</span>
                </div>
              </article>
              <article className="kid-card">
                <p className="kicker">Cameron · Age 4</p>
                <h3>100 Easy Lessons</h3>
                <p>Glowing earned letters, with the next slots ready.</p>
                <div className="sticker-board">
                  <LetterBadge letter="m" earned />
                  <LetterBadge letter="s" earned />
                  <LetterBadge letter="a" />
                  <LetterBadge letter="t" />
                </div>
              </article>
            </div>
            <a className="drive-btn" href={DRIVE_FOLDER} target="_blank" rel="noreferrer">
              Open Homeschool 2026 Drive Folder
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
              {COUNTDOWNS.map((item) => (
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
              {BOTS.map((bot) => (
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
              {FUTURE_BOTS.map((bot) => (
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
              {DECISIONS.map((d) => {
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
              {MEALS.fallback.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div className="copy-line">
              <span>{MEALS.bruceLine}</span>
              <button type="button" onClick={() => copy(MEALS.bruceLine)}>
                Copy
              </button>
            </div>
            <div className="copy-line">
              <span>{MEALS.summerLine}</span>
              <button type="button" onClick={() => copy(MEALS.summerLine)}>
                Copy
              </button>
            </div>
          </div>
        </div>
      ) : null}

    </div>
  )
}
