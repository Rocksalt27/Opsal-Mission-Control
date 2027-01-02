import type { IncomingMessage, ServerResponse } from 'node:http'
import { clothingCallout, weatherIcon, type WeatherDay } from '../../shared/weather.ts'
import { json } from './auth.ts'
import type { Db } from './db.ts'
import { authorizeModuleActor, readModuleBody } from './module-auth.ts'
import { nowIso, todayInPt } from './util.ts'

const PLACE = 'West Linn, OR'
const FORECAST_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=45.3657&longitude=-122.6123&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code,precipitation_sum,wind_speed_10m_max&hourly=temperature_2m&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=America%2FLos_Angeles&forecast_days=7'

export type WeatherState = {
  place: string
  today: string
  source: 'live' | 'cache' | 'offline'
  fetchedAt: string | null
  note: string | null
  todayWeather: WeatherDay | null
  currentTempF: number | null
  currentLabel: string | null
  days: WeatherDay[]
}

type ForecastPayload = {
  daily?: {
    time?: string[]
    weather_code?: number[]
    temperature_2m_max?: number[]
    temperature_2m_min?: number[]
    precipitation_probability_max?: number[]
    precipitation_sum?: number[]
    wind_speed_10m_max?: number[]
  }
  hourly?: {
    time?: string[]
    temperature_2m?: number[]
  }
  current?: {
    temperature_2m?: number
    weather_code?: number
  }
}

const BOT_READERS = new Set(['chief-bot', 'summer-boss-bot', 'cal'])

export async function ensureWeather(db: Db): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS weather_cache (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );
  `)
}

function hourTemp(hourly: ForecastPayload['hourly'], date: string, hour: string): number | null {
  const stamp = `${date}T${hour}`
  const index = hourly?.time?.indexOf(stamp) ?? -1
  const value = index >= 0 ? hourly?.temperature_2m?.[index] : undefined
  return typeof value === 'number' ? Math.round(value) : null
}

export function forecastDays(payload: ForecastPayload): WeatherDay[] {
  const dates = payload.daily?.time ?? []
  return dates.map((date, index) => {
    const highF = Math.round(payload.daily?.temperature_2m_max?.[index] ?? 0)
    const lowF = Math.round(payload.daily?.temperature_2m_min?.[index] ?? 0)
    const rainChance = Math.round(payload.daily?.precipitation_probability_max?.[index] ?? 0)
    const windMph = Math.round(payload.daily?.wind_speed_10m_max?.[index] ?? 0)
    return {
      date,
      icon: weatherIcon(payload.daily?.weather_code?.[index] ?? 3),
      highF,
      lowF,
      morningF: hourTemp(payload.hourly, date, '08:00'),
      afternoonF: hourTemp(payload.hourly, date, '15:00'),
      rainChance,
      precipIn: Number((payload.daily?.precipitation_sum?.[index] ?? 0).toFixed(2)),
      windMph,
      gearCallout: clothingCallout({ lowF, highF, rainChance, windMph }),
    }
  })
}

async function readCache(db: Db): Promise<{ days: WeatherDay[]; fetchedAt: string; currentTempF: number | null; currentLabel: string | null } | null> {
  const row = await db.queryOne<{ payload: string; fetched_at: string }>('SELECT payload, fetched_at FROM weather_cache WHERE id = ?', ['forecast'])
  if (!row) return null
  try {
    const parsed = JSON.parse(row.payload) as WeatherDay[] | { days?: WeatherDay[]; currentTempF?: number | null; currentLabel?: string | null }
    if (Array.isArray(parsed)) return { days: parsed, fetchedAt: row.fetched_at, currentTempF: null, currentLabel: null }
    if (Array.isArray(parsed.days)) {
      return { days: parsed.days, fetchedAt: row.fetched_at, currentTempF: parsed.currentTempF ?? null, currentLabel: parsed.currentLabel ?? null }
    }
    return null
  } catch {
    return null
  }
}

function stateFrom(
  days: WeatherDay[],
  source: WeatherState['source'],
  fetchedAt: string | null,
  note: string | null,
  currentTempF: number | null = null,
  currentLabel: string | null = null,
): WeatherState {
  const today = todayInPt()
  return {
    place: PLACE,
    today,
    source,
    fetchedAt,
    note,
    todayWeather: days.find((day) => day.date === today) ?? days[0] ?? null,
    currentTempF,
    currentLabel,
    days,
  }
}

export async function readWeather(db: Db, fetcher: typeof fetch = fetch): Promise<WeatherState> {
  await ensureWeather(db)
  try {
    const response = await fetcher(FORECAST_URL, { signal: AbortSignal.timeout(8000) })
    if (!response.ok) throw new Error(`weather_${response.status}`)
    const payload = (await response.json()) as ForecastPayload
    const days = forecastDays(payload)
    if (days.length === 0) throw new Error('weather_empty')
    const fetchedAt = nowIso()
    const currentTempF = typeof payload.current?.temperature_2m === 'number' ? Math.round(payload.current.temperature_2m) : null
    const currentLabel = weatherIcon(payload.current?.weather_code ?? payload.daily?.weather_code?.[0] ?? 3)
    const cachedPayload = JSON.stringify({ days, currentTempF, currentLabel })
    const existing = await db.queryOne('SELECT id FROM weather_cache WHERE id = ?', ['forecast'])
    if (existing) await db.run('UPDATE weather_cache SET payload = ?, fetched_at = ? WHERE id = ?', [cachedPayload, fetchedAt, 'forecast'])
    else await db.run('INSERT INTO weather_cache (id, payload, fetched_at) VALUES (?, ?, ?)', ['forecast', cachedPayload, fetchedAt])
    return stateFrom(days, 'live', fetchedAt, null, currentTempF, currentLabel)
  } catch {
    const cached = await readCache(db)
    if (cached) return stateFrom(cached.days, 'cache', cached.fetchedAt, 'Showing the last saved forecast because live weather is unavailable.', cached.currentTempF, cached.currentLabel)
    return stateFrom([], 'offline', null, 'Weather is offline right now. Check the forecast again when the connection is back.')
  }
}

function pathOf(req: IncomingMessage): string {
  return ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

export async function handleWeather(req: IncomingMessage, res: ServerResponse, db: Db): Promise<void> {
  await ensureWeather(db)
  const url = pathOf(req).replace(/^\/api\/v1/, '/api')
  const method = req.method || 'GET'
  const raw = method === 'GET' ? '' : await readModuleBody(req)
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_READERS)
  if (!actor) return
  if (url === '/api/weather' && method === 'GET') {
    json(res, 200, await readWeather(db))
    return
  }
  json(res, 404, { error: 'not_found' })
}
