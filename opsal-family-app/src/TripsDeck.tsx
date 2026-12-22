import { useEffect, useState } from 'react'
import { api, type SlotManifest, type TripsState } from './api'

function money(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
}

export function TripsDeck({ slot, onChanged, reloadToken }: { slot: SlotManifest; onChanged?: () => Promise<void> | void; reloadToken?: number }) {
  const [state, setState] = useState<TripsState | null>(null)
  const [error, setError] = useState('')
  const [budget, setBudget] = useState('')
  const [ambitionDraft, setAmbitionDraft] = useState('')

  async function refresh(notify = true) {
    const next = await api.trips()
    setState(next)
    setBudget(String(next.budget.annualBudgetUsd))
    if (notify) await onChanged?.()
  }

  useEffect(() => {
    void refresh(false).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load trips'))
  }, [reloadToken])

  return (
    <section className={`deck ${slot.visual.theme}`} data-deck={slot.id} id={`deck-${slot.id}`}>
      <div className="deck-hero">
        <div className="slot-icon" aria-hidden="true">
          {slot.visual.icon}
        </div>
        <div>
          <h2>Trips & Experiences</h2>
          <p>{state ? `6-month lookahead · ${state.horizonStatus.replace('_', ' ')}` : 'Opening the trip horizon…'}</p>
        </div>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}

      {state ? (
        <>
          <article className="macro-hero">
            <p className="kicker">Always something in the works</p>
            <strong>{state.horizonStatus === 'booked' ? 'Booked' : state.horizonStatus === 'in_works' ? 'In the works' : 'Open windows'}</strong>
            <p>
              {state.today} through {state.horizonEnd}
            </p>
          </article>

          <div className="trip-timeline">
            {state.timeline.map((month) => (
              <article className="kid-sheet" key={month.month}>
                <p className="kicker">{month.label}</p>
                {month.items.map((item) => (
                  <p key={item.id}>
                    <strong>{item.title}</strong> · {item.status.replace('_', ' ')} · {item.startDate}
                    {item.endDate && item.endDate !== item.startDate ? ` to ${item.endDate}` : ''}
                    {item.calendarSyncStatus !== 'not_started' ? ` · ${item.calendarSyncStatus === 'queued_for_calendar' ? 'calendar queued' : `calendar ${item.calendarSyncStatus}`}` : ''}
                  </p>
                ))}
                {month.openWindows.map((window) => (
                  <p className="note" key={window.startDate}>
                    {window.label}
                  </p>
                ))}
                {month.items.length === 0 && month.openWindows.length === 0 ? <p className="note">No open shift-safe weekend yet.</p> : null}
              </article>
            ))}
          </div>

          <article className="rewards-card">
            <p className="kicker">Yearly ambitions & travel budget</p>
            <h3>{state.ambitionsYear} ambitions</h3>
            <ul className="project-list">
              {state.ambitions.map((ambition) => (
                <li key={ambition.id}>
                  <strong>{ambition.title}</strong>
                  <span>{ambition.targetCostUsd != null ? money(ambition.targetCostUsd) : ambition.kind}</span>
                </li>
              ))}
            </ul>
            <p>
              Annual budget {money(state.budget.annualBudgetUsd)} · committed {money(state.budget.committedUsd)} · spent {money(state.budget.spentUsd)} · remaining{' '}
              {money(state.budget.remainingUsd)}
            </p>
            <p className="note">
              Money travel line · {state.budget.financeMonth} plan {money(state.budget.financeTravelPlanUsd)} · spent {money(state.budget.financeTravelSpentUsd)} · remaining{' '}
              {money(state.budget.financeTravelRemainingUsd)}
            </p>
            <form
              className="theme-form"
              onSubmit={(event) => {
                event.preventDefault()
                const ambitions = ambitionDraft.trim()
                  ? [...state.ambitions, { title: ambitionDraft.trim(), kind: 'experience', notes: '', targetCostUsd: null }]
                  : state.ambitions
                void api.saveTripAmbitions({ annualBudgetUsd: Number(budget), ambitionsYear: state.ambitionsYear, ambitions }).then(() => {
                  setAmbitionDraft('')
                  return refresh()
                })
              }}
            >
              <label>
                Annual travel budget
                <input value={budget} onChange={(event) => setBudget(event.target.value)} />
              </label>
              <label>
                Add ambition
                <input value={ambitionDraft} onChange={(event) => setAmbitionDraft(event.target.value)} placeholder="Date night, family trip, bucket list" />
              </label>
              <button type="submit" className="solid-btn">
                Save ambitions & budget
              </button>
            </form>
          </article>

          <article className="rewards-card">
            <p className="kicker">Sunday night / Monday morning suggestions</p>
            <h3>Trip Planner queue</h3>
            {state.suggestions.length === 0 ? <p className="note">No fresh suggestions waiting.</p> : null}
            {state.suggestions.map((suggestion) => (
              <article className="kid-sheet" key={suggestion.id}>
                <p className="kicker">{suggestion.availability}</p>
                <h3>{suggestion.title}</h3>
                <p>
                  {money(suggestion.estimatedCostUsd)} · {suggestion.startDate} to {suggestion.endDate}
                </p>
                <p className="note">
                  {suggestion.windowLabel}
                  {suggestion.ambitionTitle ? ` · matches ${suggestion.ambitionTitle}` : ''}
                </p>
                <button type="button" className="solid-btn" onClick={() => void api.bookTripSuggestion(suggestion.id).then(() => refresh())}>
                  Approve & book
                </button>
              </article>
            ))}
          </article>
        </>
      ) : (
        <p className="lock-copy">Opening Trips & Experiences…</p>
      )}
    </section>
  )
}
