import { useEffect, useMemo, useState } from 'react'
import { api, type FamilyCalendarState, type WeatherState } from './api'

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

function dayLabel(isoDate: string, today: string): string {
  if (isoDate === today) return 'Today'
  const tomorrow = new Date(`${today}T00:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  if (isoDate === tomorrow.toISOString().slice(0, 10)) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${isoDate}T00:00:00Z`))
}

export function WeekMode({ range }: { range: 'week' | 'horizon' }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all')
  const [state, setState] = useState<FamilyCalendarState | null>(null)
  const [weather, setWeather] = useState<WeatherState | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setState(null)
    void api
      .calendar(range)
      .then(setState)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load this view'))
    void api.weather().then(setWeather).catch(() => setWeather(null))
  }, [range])

  const items = useMemo(() => (state?.items ?? []).filter((item) => filter === 'all' || item.category === filter), [state, filter])
  const groups = useMemo(() => {
    const dates = state?.dates ?? []
    return dates
      .map((date) => ({ date, items: items.filter((item) => item.date === date) }))
      .filter((group) => (range === 'week' && filter === 'all') || group.items.length > 0)
  }, [state, items, range])

  return (
    <section className="week-mode" aria-label={range === 'week' ? 'This Week' : 'Horizon'}>
      <div className="week-mode-head">
        <div>
          <p className="kicker">{range === 'week' ? 'This Week' : 'Horizon'}</p>
          <h2>{range === 'week' ? 'The next 7 days' : 'After this week'}</h2>
        </div>
        {state ? (
          <a className="solid-btn calendar-google" href={state.googleUrl} target="_blank" rel="noreferrer">
            Open in Google Calendar
          </a>
        ) : null}
      </div>
      <div className="bucket-tabs week-filters">
        {FILTERS.map((item) => (
          <button key={item.id} type="button" className={filter === item.id ? 'on' : ''} onClick={() => setFilter(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}
      {state?.syncLabel ? <p className="note">{state.syncLabel}</p> : null}
      {!state && !error ? <p className="note">Loading the {range === 'week' ? 'week' : 'horizon'}…</p> : null}
      {state && groups.every((group) => group.items.length === 0) ? <p className="note">Nothing scheduled in this view.</p> : null}
      <div className="week-days">
        {groups.map((group) => (
          <article className="week-day" key={group.date}>
            <header>
              <strong>{dayLabel(group.date, state?.today ?? group.date)}</strong>
              <span>{group.date}</span>
            </header>
            {range === 'week' ? <DayWeather day={weather?.days.find((item) => item.date === group.date) ?? null} place={weather?.place} /> : null}
            {group.items.length === 0 ? <p className="note">Open day</p> : null}
            {group.items.map((item) => (
              <div className={`calendar-row kind-${item.category}`} key={item.id}>
                <span className="calendar-chip">{item.category === 'todo' ? 'to-do' : item.category}</span>
                <div>
                  <strong>{item.title}</strong>
                  <p className="note">
                    {item.timeLabel ? `${item.timeLabel} · ` : ''}
                    {item.detail}
                  </p>
                </div>
              </div>
            ))}
          </article>
        ))}
      </div>
    </section>
  )
}

function DayWeather({ day, place }: { day: WeatherState['days'][number] | null; place?: string }) {
  if (!day) return <p className="note">{place ? `${place} forecast unavailable` : 'Forecast unavailable'}</p>
  return (
    <p className="week-weather">
      <span aria-hidden="true">{day.icon}</span> {day.highF}° / {day.lowF}° · Rain {day.rainChance}%
    </p>
  )
}
