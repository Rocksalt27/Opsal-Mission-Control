import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { clothingCallout } from '../shared/weather.ts'
import { openDatabase } from '../backend/src/db.ts'
import { forecastDays, handleWeather, readWeather } from '../backend/src/weather.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import { todayInPt } from '../backend/src/util.ts'
import type { Db } from '../backend/src/db.ts'

function response() {
  return {
    statusCode: 200,
    headersSent: false,
    body: '',
    setHeader() {
      return undefined
    },
    end(chunk?: string) {
      this.body = chunk ?? ''
      this.headersSent = true
    },
  }
}

function request(method: string, url: string) {
  const stream = Readable.from([]) as unknown as IncomingMessage
  stream.method = method
  stream.url = url
  stream.headers = {}
  return stream
}

const sample = {
  daily: {
    time: ['2026-12-21', '2026-12-22'],
    weather_code: [61, 1],
    temperature_2m_max: [41, 68],
    temperature_2m_min: [36, 52],
    precipitation_probability_max: [73, 10],
    precipitation_sum: [0.4, 0],
    wind_speed_10m_max: [12, 8],
  },
  hourly: {
    time: ['2026-12-21T08:00', '2026-12-21T15:00', '2026-12-22T08:00', '2026-12-22T15:00'],
    temperature_2m: [37, 40, 54, 66],
  },
}

describe('wilderness weather', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-weather-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('calls rain and cold gear from the daily forecast', () => {
    assert.match(clothingCallout({ lowF: 36, highF: 41, rainChance: 73, windMph: 12 }), /Rain pants/)
    assert.match(clothingCallout({ lowF: 36, highF: 41, rainChance: 73, windMph: 12 }), /thermal/)
    assert.match(clothingCallout({ lowF: 50, highF: 58, rainChance: 40, windMph: 8 }), /rain shell/)
    assert.match(clothingCallout({ lowF: 40, highF: 44, rainChance: 10, windMph: 6 }), /fleece/)
    assert.match(clothingCallout({ lowF: 55, highF: 72, rainChance: 5, windMph: 4 }), /sun hat/)
    const days = forecastDays(sample)
    assert.equal(days[0]?.morningF, 37)
    assert.equal(days[0]?.afternoonF, 40)
    assert.equal(days[0]?.rainChance, 73)
  })

  it('caches a live forecast and falls back when the weather service is offline', async () => {
    const live = await readWeather(db, async () => new Response(JSON.stringify(sample), { status: 200 }))
    assert.equal(live.source, 'live')
    assert.equal(live.place, 'West Linn, OR')
    assert.equal(live.days.length, 2)
    const offline = await readWeather(db, async () => {
      throw new Error('offline')
    })
    assert.equal(offline.source, 'cache')
    assert.equal(offline.days[0]?.highF, 41)
    assert.match(offline.note ?? '', /last saved forecast/)
  })

  it('refuses unsigned weather reads', async () => {
    const denied = response()
    await handleWeather(request('GET', '/api/weather'), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)
    assert.equal(todayInPt().length, 10)
  })
})
