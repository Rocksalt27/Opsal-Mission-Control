import { useEffect, useState } from 'react'
import { api, type FreedomPicture, type SlotManifest } from './api'

function money(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
}

function pct(value: number): string {
  return `${Math.round(value * 100)}%`
}

export function FreedomDeck({ slot, onOpenTrips }: { slot: SlotManifest; onOpenTrips?: () => void }) {
  const [state, setState] = useState<FreedomPicture | null>(null)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState({
    investmentsAndAssetsUsd: '',
    pensionCapitalEquivalentUsd: '',
    coastFiTargetUsd: '',
    fullFiTargetUsd: '',
    tenYearTargetUsd: '',
    yearlyTargetUsd: '',
    drawdownShare: '',
  })

  async function refresh() {
    const next = await api.freedom()
    setState(next)
    setDraft({
      investmentsAndAssetsUsd: String(next.investmentsAndAssetsUsd),
      pensionCapitalEquivalentUsd: String(next.pensionCapitalEquivalentUsd),
      coastFiTargetUsd: String(next.coastFiTargetUsd),
      fullFiTargetUsd: String(next.fullFiTargetUsd),
      tenYearTargetUsd: String(next.tenYearTargetUsd),
      yearlyTargetUsd: String(next.yearlyTargetUsd),
      drawdownShare: String(next.drawdownShare),
    })
  }

  useEffect(() => {
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load Freedom'))
  }, [])

  return (
    <section className={`deck ${slot.visual.theme}`} data-deck={slot.id} id={`deck-${slot.id}`}>
      <div className="deck-hero">
        <div className="slot-icon" aria-hidden="true">
          {slot.visual.icon}
        </div>
        <div>
          <h2>Freedom</h2>
          <p>A calm retirement and financial independence check-in, separate from Goals.</p>
        </div>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}

      {state ? (
        <>
          {state.exampleLabel ? (
            <p className="freedom-example" role="status">
              {state.exampleLabel}
            </p>
          ) : (
            <p className="note">Live Ramit Bot sync · as of {state.asOf}</p>
          )}

          <article className="macro-hero">
            <p className="kicker">Financial independence picture</p>
            <strong>{money(state.freedomCapitalUsd)}</strong>
            <p>
              Investments & assets {money(state.investmentsAndAssetsUsd)} + pension capital equivalent {money(state.pensionCapitalEquivalentUsd)}
            </p>
          </article>

          <div className="freedom-status">
            <article className={`kid-sheet ${state.coastFiHit ? 'hit' : ''}`}>
              <p className="kicker">Coast FI</p>
              <h3>{state.coastFiHit ? 'Have we hit the number? Yes' : 'Have we hit the number? Not yet'}</h3>
              <p className="note">Target {money(state.coastFiTargetUsd)}</p>
            </article>
            <article className={`kid-sheet ${state.fullFiHit ? 'hit' : ''}`}>
              <p className="kicker">Full FI</p>
              <h3>{state.fullFiHit ? 'Have we hit the number? Yes' : 'Have we hit the number? Not yet'}</h3>
              <p className="note">Target {money(state.fullFiTargetUsd)}</p>
            </article>
          </div>

          <article className="rewards-card">
            <p className="kicker">10-year target · retire at {state.retirementAge}</p>
            <h3>{money(state.freedomCapitalUsd)} of {money(state.tenYearTargetUsd)}</h3>
            <p className="note">
              {state.yearsRemaining} years left
              {state.spouseAlreadyRetired ? ' · spouse already retired' : ''}
            </p>
            <div className="freedom-track" role="img" aria-label={`Ten year glide path ${pct(state.tenYearProgress)}`}>
              <span className="freedom-fill ten" style={{ width: `${Math.min(100, state.tenYearProgress * 100)}%` }} />
            </div>
            <p className="money-caption">Overall 10-year glide path · {pct(state.tenYearProgress)}</p>
          </article>

          <article className="rewards-card">
            <p className="kicker">{state.currentYear} yearly progress</p>
            <h3>{money(state.freedomCapitalUsd)} of {money(state.yearlyTargetUsd)} this year</h3>
            <div className="freedom-track yearly" role="img" aria-label={`Yearly progress ${pct(state.yearlyProgress)}`}>
              <span className="freedom-fill year" style={{ width: `${Math.min(100, state.yearlyProgress * 100)}%` }} />
            </div>
            <p className="money-caption">
              {state.aheadOfYearlyTarget ? `Ahead of this year's target by ${money(state.surplusUsd)}` : `Still ${money(Math.max(0, state.yearlyTargetUsd - state.freedomCapitalUsd))} from this year's milestone`}
            </p>
          </article>

          {state.aheadOfYearlyTarget ? (
            <article className="freedom-drawdown">
              <p className="kicker">Ahead-of-target experience drawdown</p>
              <h3>{money(state.drawdownAvailableUsd)} could be used for family experiences now</h3>
              <p className="note">
                Strong performance put the Freedom picture above this year's milestone. Surplus stays optional and does not change the 10-year target.
              </p>
              <button type="button" className="solid-btn" onClick={() => onOpenTrips?.()}>
                Open Trips & Experiences
              </button>
            </article>
          ) : null}

          <form
            className="theme-form"
            onSubmit={(event) => {
              event.preventDefault()
              void api
                .saveFreedom({
                  investmentsAndAssetsUsd: Number(draft.investmentsAndAssetsUsd),
                  pensionCapitalEquivalentUsd: Number(draft.pensionCapitalEquivalentUsd),
                  coastFiTargetUsd: Number(draft.coastFiTargetUsd),
                  fullFiTargetUsd: Number(draft.fullFiTargetUsd),
                  tenYearTargetUsd: Number(draft.tenYearTargetUsd),
                  yearlyTargetUsd: Number(draft.yearlyTargetUsd),
                  drawdownShare: Number(draft.drawdownShare),
                })
                .then(() => refresh())
            }}
          >
            <p className="kicker">Update Freedom numbers</p>
            <label>
              Investments & assets
              <input value={draft.investmentsAndAssetsUsd} onChange={(event) => setDraft({ ...draft, investmentsAndAssetsUsd: event.target.value })} />
            </label>
            <label>
              Pension capital equivalent
              <input value={draft.pensionCapitalEquivalentUsd} onChange={(event) => setDraft({ ...draft, pensionCapitalEquivalentUsd: event.target.value })} />
            </label>
            <label>
              Coast FI target
              <input value={draft.coastFiTargetUsd} onChange={(event) => setDraft({ ...draft, coastFiTargetUsd: event.target.value })} />
            </label>
            <label>
              Full FI target
              <input value={draft.fullFiTargetUsd} onChange={(event) => setDraft({ ...draft, fullFiTargetUsd: event.target.value })} />
            </label>
            <label>
              10-year target
              <input value={draft.tenYearTargetUsd} onChange={(event) => setDraft({ ...draft, tenYearTargetUsd: event.target.value })} />
            </label>
            <label>
              This year's milestone
              <input value={draft.yearlyTargetUsd} onChange={(event) => setDraft({ ...draft, yearlyTargetUsd: event.target.value })} />
            </label>
            <label>
              Drawdown share of surplus
              <input value={draft.drawdownShare} onChange={(event) => setDraft({ ...draft, drawdownShare: event.target.value })} />
            </label>
            <button type="submit" className="solid-btn">
              Save Freedom check-in
            </button>
          </form>
        </>
      ) : (
        <p className="lock-copy">Opening Freedom…</p>
      )}
    </section>
  )
}
