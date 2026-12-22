import { useEffect, useState } from 'react'
import { api, type FamilyCalendarState } from './api'

const RANGES = [
  { id: 'today', label: 'Today' },
  { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'week', label: 'This Week' },
] as const

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'shift', label: 'Shifts' },
  { id: 'meal', label: 'Meals' },
  { id: 'todo', label: 'To-dos' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'healthcare', label: 'Healthcare' },
  { id: 'trip', label: 'Trips' },
] as const

export function CalendarSheet({ onClose }: { onClose: () => void }) {
  const [range, setRange] = useState<(typeof RANGES)[number]['id']>('today')
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all')
  const [state, setState] = useState<FamilyCalendarState | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    void api
      .calendar(range)
      .then(setState)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load calendar'))
  }, [range])

  const items = (state?.items ?? []).filter((item) => filter === 'all' || item.category === filter)

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet calendar-sheet" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="Family calendar">
        <div className="calendar-head">
          <div>
            <p className="kicker">Family calendar</p>
            <h2>Today, tomorrow, this week</h2>
          </div>
          <button type="button" className="ghost-btn" onClick={onClose}>
            Close
          </button>
        </div>
        {state ? (
          <a className="solid-btn calendar-google" href={state.googleUrl} target="_blank" rel="noreferrer">
            Open in Google Calendar
          </a>
        ) : null}
        <div className="bucket-tabs">
          {RANGES.map((item) => (
            <button key={item.id} type="button" className={range === item.id ? 'on' : ''} onClick={() => setRange(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="bucket-tabs">
          {FILTERS.map((item) => (
            <button key={item.id} type="button" className={filter === item.id ? 'on' : ''} onClick={() => setFilter(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        {error ? <p className="lock-copy">{error}</p> : null}
        {state?.syncLabel ? <p className="note">{state.syncLabel}</p> : null}
        {state && items.length === 0 ? <p className="note">Nothing on the calendar for this view.</p> : null}
        <div className="calendar-list">
          {items.map((item) => (
            <article className={`calendar-row kind-${item.category}`} key={item.id}>
              <span className="calendar-chip">{item.category}</span>
              <div>
                <strong>{item.title}</strong>
                <p className="note">
                  {item.date}
                  {item.timeLabel ? ` · ${item.timeLabel}` : ''}
                  {item.detail ? ` · ${item.detail}` : ''}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  )
}
