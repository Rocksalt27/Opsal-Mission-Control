import { useEffect, useState } from 'react'
import { api, type FinanceGroup, type FinanceSnapshot, type SlotManifest } from './api'

function money(value: number, signed = false): string {
  const formatted = Math.abs(value).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
  if (signed) return `${value < 0 ? '-' : '+'}${formatted}`
  return value < 0 ? `-${formatted}` : formatted
}

function syncLabel(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso))
}

function MoneyBar({ group, pace, open, onToggle }: { group: FinanceGroup; pace: number; open: boolean; onToggle: () => void }) {
  const used = group.plan > 0 ? Math.max(0, Math.min(100, (group.actual / group.plan) * 100)) : 0
  return (
    <article className={`money-bar ${group.id}`}>
      <button type="button" className="money-bar-head" aria-expanded={open} onClick={onToggle}>
        <span>
          <em>{group.title}</em>
          <strong>{money(group.actual)}</strong>
        </span>
        <span className="money-remain">
          <b>{money(group.remaining, true)} left</b>
          <small>{group.status === 'under' ? 'Under budget' : 'Over budget'}</small>
        </span>
      </button>
      <div className="money-track" role="img" aria-label={`${group.title} ${money(group.actual)} of ${money(group.plan)}`}>
        <span className="money-fill" style={{ width: `${used}%` }} />
        <span className="money-pace" style={{ left: `${pace}%` }} />
      </div>
      <p className="money-caption">
        {money(group.actual)} of {money(group.plan)}
        {group.rollover != null ? ` · rollover ${money(group.rollover, true)}` : ''}
        {open ? ' · hide categories' : ' · tap for categories'}
      </p>
      {open ? (
        <ul className="money-cats">
          {group.categories.map((category) => (
            <li key={category.name}>
              <span>
                {category.name}
                {category.watch ? <i className="watch-pill">watch</i> : null}
              </span>
              <span>
                {money(category.actual)} / {money(category.plan)}
                <small>{money(category.remaining, true)}</small>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  )
}

export function FinanceDeck({ slot }: { slot: SlotManifest }) {
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api
      .finance()
      .then((next) => {
        if (live) setSnapshot(next)
      })
      .catch((err: unknown) => {
        if (live) setError(err instanceof Error ? err.message : 'Could not load money')
      })
    return () => {
      live = false
    }
  }, [])

  const pace = snapshot ? (snapshot.day / snapshot.daysInMonth) * 100 : 0
  const card = snapshot?.creditCard

  return (
    <section className={`deck ${slot.visual.theme}`} data-deck={slot.id} id={`deck-${slot.id}`}>
      <div className="deck-hero">
        <div className="slot-icon" aria-hidden="true">
          {slot.visual.icon}
        </div>
        <div>
          <h2>Money</h2>
          <p>{snapshot ? `${snapshot.monthLabel} from Monarch` : 'December from Monarch'}</p>
        </div>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}
      {!snapshot && !error ? <p className="lock-copy">Opening the money check-in…</p> : null}
      {snapshot ? (
        <>
          <p className="money-pace-label">Month pace · day {snapshot.day} of {snapshot.daysInMonth}</p>
          <div className="money-stack">
            {snapshot.groups.map((group) => (
              <MoneyBar
                key={group.id}
                group={group}
                pace={pace}
                open={open === group.id}
                onToggle={() => setOpen(open === group.id ? null : group.id)}
              />
            ))}
          </div>
          {card ? (
            <article className="card-balance">
              <p className="kicker">Credit card</p>
              <h3>
                {card.account} <span>(…{card.mask})</span>
              </h3>
              <strong>{money(card.balance)}</strong>
              <p>
                {card.institution} · {card.ownership}
              </p>
              <p>Synced {syncLabel(card.lastSyncedAt)}</p>
            </article>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
