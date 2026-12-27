import { useEffect, useState } from 'react'
import { api, type FamilyCalendarState, type MealPlanState } from './api'

export function NextDaysSheet({ onClose }: { onClose: () => void }) {
  const [calendar, setCalendar] = useState<FamilyCalendarState | null>(null)
  const [meals, setMeals] = useState<MealPlanState | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    void Promise.all([api.calendar('next3'), api.meals()])
      .then(([nextCalendar, nextMeals]) => {
        setCalendar(nextCalendar)
        setMeals(nextMeals)
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load the next 3 days'))
  }, [])

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet next-days-sheet" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="Next 3 days">
        <div className="calendar-head">
          <div>
            <p className="kicker">Glance ahead</p>
            <h2>Next 3 days</h2>
          </div>
          <button type="button" className="ghost-btn" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="note">Read-only. Scheduling stays in Google Calendar.</p>
        {error ? <p className="lock-copy">{error}</p> : null}
        {(calendar?.dates ?? []).map((date) => {
          const dayMeals = meals?.days.find((day) => day.date === date)?.meals ?? []
          const events = (calendar?.items ?? []).filter((item) => item.date === date)
          return (
            <section className="today-card" key={date}>
              <h3>{date}</h3>
              {events.length === 0 ? <p className="note">No events loaded.</p> : null}
              {events.map((item) => (
                <p key={item.id}>
                  {item.timeLabel ? `${item.timeLabel} · ` : ''}
                  {item.title}
                </p>
              ))}
              <p className="kicker">Meals</p>
              {dayMeals.length === 0 ? <p className="note">No meals planned.</p> : null}
              {dayMeals.map((meal) => (
                <p key={meal.id}>
                  {meal.slot} · {meal.title}
                </p>
              ))}
            </section>
          )
        })}
      </div>
    </div>
  )
}
