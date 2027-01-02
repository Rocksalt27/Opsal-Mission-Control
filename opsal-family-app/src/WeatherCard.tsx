import type { WeatherState } from './api'

export function WeatherCard({ state }: { state: WeatherState | null }) {
  const day = state?.todayWeather
  return (
    <section className="weather-card" aria-label="Weather and wilderness gear">
      <div>
        <p className="kicker">{state?.place ?? 'Local weather'} · wilderness gear</p>
        {day ? (
          <h2>
            {day.icon} {day.highF}° / {day.lowF}° · Rain {day.rainChance}%
          </h2>
        ) : (
          <h2>Forecast unavailable</h2>
        )}
      </div>
      {day ? (
        <p className="weather-stats">
          Morning {day.morningF ?? '—'}° · Afternoon {day.afternoonF ?? '—'}°
          {day.precipIn ? ` · ${day.precipIn} in` : ''} · Wind {day.windMph} mph
        </p>
      ) : null}
      <p className="weather-gear">{day?.gearCallout ?? state?.note ?? 'Loading the morning gear call…'}</p>
      {state?.note && day ? <p className="note">{state.note}</p> : null}
    </section>
  )
}
