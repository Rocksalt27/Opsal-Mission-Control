import { useEffect, useState } from 'react'
import { FinanceDeck } from './FinanceDeck'
import { api, type FinanceSnapshot, type LiveGoal, type LiveStatus, type SlotManifest, type TripsState } from './api'

const BENCHMARKS: LiveGoal[] = [
  { id: 'timberline', title: 'Timberline Trip', saved: 0, target: 2100, note: 'Target Jan 31, 2027 · trip Jan 24–27' },
  { id: 'abby', title: 'Pay Back Abby', saved: 0, target: 3500, note: 'Cash saved, plus the full 2026 tax refund toward $10K · Target Apr 30, 2027' },
  { id: 'rental', title: '57th Ave Rental Account', saved: 6360.48, target: 17000, note: 'Target Jun 30, 2027 · pays ~$9K roof in Apr, then rebuilds to $17K' },
  { id: 'savings', title: 'Membership Savings', saved: 5, target: 8000, note: 'Flexes up to $12,000 CC buffer · Target Mar–Jun 2027' },
  { id: 'minnesota', title: 'Road Trip to Minnesota', saved: 0, target: 8000, note: 'Target Oct 31, 2027' },
]

function updatedLabel(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' }).format(date)
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' }).format(date)
  return `Updated ${day}, ${time}`
}

type WishState = Awaited<ReturnType<typeof api.wishlist>>

export function MoneyScreen({ finance }: { finance: SlotManifest | undefined }) {
  const [wish, setWish] = useState<WishState | null>(null)
  const [trips, setTrips] = useState<TripsState | null>(null)
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null)
  const [live, setLive] = useState<LiveStatus | null>(null)
  const [title, setTitle] = useState('')
  const [cost, setCost] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')

  async function refresh() {
    const [nextWish, nextTrips, nextFinance, nextLive] = await Promise.all([api.wishlist(), api.trips(), api.finance(), api.liveStatus().catch(() => null)])
    setWish(nextWish)
    setTrips(nextTrips)
    setSnapshot(nextFinance)
    setLive(nextLive)
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not open money'))
  }, [])

  const horizon = (trips?.timeline ?? []).filter((month) => month.items.length > 0)
  const goals = live?.goals?.length ? live.goals : BENCHMARKS

  return (
    <section className="money-month" aria-label="Money">
      <div className="today-hero">
        <p className="kicker">Ramit check-in · 26th–30th</p>
        <h2>Money</h2>
        <p>Last month, next month, and the goals worth watching early.</p>
        {live?.updatedAt ? <p className="updated-line">{updatedLabel(live.updatedAt)}</p> : null}
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}

      <article className="today-card">
        <h3>Account balances</h3>
        {(snapshot?.accounts ?? []).map((account) => (
          <p key={account.id}>
            <strong>{account.name}</strong> · {account.institution} …{account.mask} · ${account.balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
        ))}
      </article>

      <article className="today-card">
        <h3>Monthly check-in</h3>
        {finance ? <FinanceDeck slot={finance} /> : null}
        {wish ? (
          <form
            className="todo-form"
            onSubmit={(event) => {
              event.preventDefault()
              void api.saveCheckin(wish.checkin).then(() => refresh())
            }}
          >
            <label>
              Last month review
              <textarea value={wish.checkin.lastMonthReview} onChange={(event) => setWish({ ...wish, checkin: { ...wish.checkin, lastMonthReview: event.target.value } })} />
            </label>
            <label>
              Next month plan
              <textarea value={wish.checkin.nextMonthPlan} onChange={(event) => setWish({ ...wish, checkin: { ...wish.checkin, nextMonthPlan: event.target.value } })} />
            </label>
            <label>
              Overtime, upcoming expenses, hang-ups
              <textarea value={wish.checkin.hangups} onChange={(event) => setWish({ ...wish, checkin: { ...wish.checkin, hangups: event.target.value, overtimeNotes: event.target.value } })} />
            </label>
            <button type="submit" className="solid-btn">
              Save check-in
            </button>
          </form>
        ) : null}
      </article>

      <article className="today-card">
        <h3>6-Month Horizon</h3>
        {horizon.length === 0 ? <p className="note">No trips on the horizon yet.</p> : null}
        {horizon.map((month) => (
          <div key={month.month}>
            <p className="kicker">{month.label}</p>
            {month.items.map((item) => (
              <p key={item.id}>
                {item.title}
                {item.startDate ? ` · ${item.startDate}` : ''}
              </p>
            ))}
          </div>
        ))}
        {(trips?.ambitions ?? []).map((goal) => (
          <p key={goal.id}>
            Goal · {goal.title}
            {goal.targetCostUsd ? ` · $${goal.targetCostUsd}` : ''}
          </p>
        ))}
      </article>

      <article className="today-card">
        <h3>Family wish list</h3>
        {(wish?.items ?? []).map((item) => (
          <label className="battle-row" key={item.id}>
            <input type="checkbox" checked={item.checked} onChange={() => void api.patchWish(item.id, { checked: !item.checked }).then(() => refresh())} />
            <span>
              {item.title}
              {item.estimatedCostUsd ? ` · ~$${item.estimatedCostUsd}` : ''}
              {item.notes ? ` · ${item.notes}` : ''}
            </span>
          </label>
        ))}
        <form
          className="todo-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (!title.trim()) return
            void api.addWish({ title: title.trim(), estimatedCostUsd: cost ? Number(cost) : null, notes: notes.trim() }).then(() => {
              setTitle('')
              setCost('')
              setNotes('')
              return refresh()
            })
          }}
        >
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Add a wish" aria-label="Wish title" />
          <input value={cost} onChange={(event) => setCost(event.target.value)} placeholder="Estimated cost" aria-label="Estimated cost" />
          <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Notes or trigger" aria-label="Wish notes" />
          <button type="submit" className="solid-btn">
            Add wish
          </button>
        </form>
      </article>

      <article className="today-card">
        <h3>7-month plan</h3>
        {goals.map((goal) => {
          const saved = goal.id === 'rental' ? (snapshot?.accounts?.find((account) => account.id === 'rental')?.balance ?? goal.saved) : goal.id === 'savings' ? (snapshot?.accounts?.find((account) => account.id === 'savings')?.balance ?? goal.saved) : goal.saved
          const width = Math.max(0, Math.min(100, (saved / goal.target) * 100))
          return (
            <div className="benchmark" key={goal.id}>
              <p>
                <strong>{goal.title}</strong> · ${saved.toLocaleString('en-US', { minimumFractionDigits: 2 })} / ${goal.target.toLocaleString('en-US')}
              </p>
              <div className="money-track" role="img" aria-label={`${goal.title} progress`}>
                <span className="money-fill" style={{ width: `${width}%` }} />
              </div>
              <p className="note">{goal.note}</p>
            </div>
          )
        })}
      </article>
    </section>
  )
}
