import { useEffect, useState } from 'react'
import { FinanceDeck } from './FinanceDeck'
import { FreedomDeck } from './FreedomDeck'
import { api, type SlotManifest, type TripsState } from './api'

type WishState = Awaited<ReturnType<typeof api.wishlist>>

export function MoneyScreen({ finance, freedom }: { finance: SlotManifest | undefined; freedom: SlotManifest | undefined }) {
  const [wish, setWish] = useState<WishState | null>(null)
  const [trips, setTrips] = useState<TripsState | null>(null)
  const [title, setTitle] = useState('')
  const [cost, setCost] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')

  async function refresh() {
    const [nextWish, nextTrips] = await Promise.all([api.wishlist(), api.trips()])
    setWish(nextWish)
    setTrips(nextTrips)
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not open money'))
  }, [])

  const horizon = (trips?.timeline ?? []).filter((month) => month.items.length > 0)

  return (
    <section className="money-month" aria-label="Money">
      <div className="today-hero">
        <p className="kicker">Ramit check-in · 26th–30th</p>
        <h2>Money</h2>
        <p>Last month, next month, and the goals worth watching early.</p>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}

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
        <h3>6+ month horizon</h3>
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

      {freedom ? <FreedomDeck slot={freedom} onOpenTrips={() => undefined} /> : null}
    </section>
  )
}
