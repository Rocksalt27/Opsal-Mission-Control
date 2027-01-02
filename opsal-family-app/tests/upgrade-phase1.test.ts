import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const port = 4191
const databaseUrl = process.env.OPSAL_UPGRADE_DATABASE_URL || 'postgresql://opsal:opsal@127.0.0.1:5432/opsal_upgrade'

async function waitFor(url: string): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < 15000) {
    try {
      const response = await fetch(url)
      if (response.ok || response.status === 401) return
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error('upgrade server did not start')
}

async function postgresReady(): Promise<boolean> {
  const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 1500 })
  try {
    await client.connect()
    await client.end()
    return true
  } catch {
    return false
  }
}

describe('phase 1 postgres upgrade', () => {
  let child: ChildProcess | undefined
  let cookie = ''
  let ready = false

  before(async () => {
    ready = await postgresReady()
    if (!ready) return
    const admin = new pg.Client({ connectionString: databaseUrl })
    await admin.connect()
    await admin.query('DROP SCHEMA public CASCADE')
    await admin.query('CREATE SCHEMA public')
    await admin.query(readFileSync(path.join(root, 'tests', 'fixtures', 'phase1-schema.sql'), 'utf8'))
    const before = await admin.query<{ enumlabel: string }>(
      "SELECT enumlabel FROM pg_enum JOIN pg_type ON pg_type.oid = pg_enum.enumtypid WHERE typname = 'module_slot_id' ORDER BY enumsortorder",
    )
    assert.equal(before.rows.some((row) => row.enumlabel === 'healthcare'), false)
    assert.equal(before.rows.some((row) => row.enumlabel === 'meals'), false)
    await admin.end()

    child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: root,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        PORT: String(port),
        NODE_ENV: 'development',
        CURSOR_APP_ID: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    await waitFor(`http://127.0.0.1:${port}/api/session`)
  })

  after(async () => {
    child?.kill('SIGTERM')
  })

  it('upgrades the Phase 1 database and serves every module', async (t) => {
    if (!ready) {
      t.skip('local Postgres is not available')
      return
    }
    const session = await fetch(`http://127.0.0.1:${port}/api/session`)
    assert.equal(session.status, 200)
    const sessionBody = (await session.json()) as { unlocked?: boolean }
    assert.equal(sessionBody.unlocked, true)

    const identity = await fetch(`http://127.0.0.1:${port}/api/identity`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', origin: `http://127.0.0.1:${port}` },
      body: JSON.stringify({ person: 'bruce' }),
    })
    assert.equal(identity.status, 200)
    cookie = identity.headers.getSetCookie().map((part) => part.split(';')[0]).join('; ')

    const paths = [
      '/api/session',
      '/api/board',
      '/api/finance',
      '/api/groceries',
      '/api/meals',
      '/api/homeschool',
      '/api/buysell',
      '/api/freedom',
      '/api/todos',
      '/api/maintenance',
      '/api/healthcare',
      '/api/spotlight',
      '/api/calendar',
      '/api/weather',
      '/api/trips',
    ]
    for (const route of paths) {
      const response = await fetch(`http://127.0.0.1:${port}${route}`, { headers: { cookie } })
      const text = await response.text()
      assert.equal(response.status, 200, `${route} ${response.status} ${text.slice(0, 180)}`)
    }

    const admin = new pg.Client({ connectionString: databaseUrl })
    await admin.connect()
    const labels = await admin.query<{ enumlabel: string }>(
      "SELECT enumlabel FROM pg_enum JOIN pg_type ON pg_type.oid = pg_enum.enumtypid WHERE typname = 'module_slot_id'",
    )
    assert.equal(labels.rows.some((row) => row.enumlabel === 'meals'), true)
    assert.equal(labels.rows.some((row) => row.enumlabel === 'healthcare'), true)
    const slot = await admin.query("SELECT id FROM module_slots WHERE id = 'healthcare'")
    assert.equal(slot.rowCount, 1)
    await admin.end()
  })

  it('refuses to move another member’s device registration', async (t) => {
    if (!ready) {
      t.skip('local Postgres is not available')
      return
    }
    const created = await fetch(`http://127.0.0.1:${port}/api/devices`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
      body: JSON.stringify({ deviceId: '11111111-1111-4111-8111-111111111111', pushToken: 'bruce-token', platform: 'android' }),
    })
    assert.equal(created.status, 200)

    const summer = await fetch(`http://127.0.0.1:${port}/api/identity`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', origin: `http://127.0.0.1:${port}` },
      body: JSON.stringify({ person: 'summer' }),
    })
    assert.equal(summer.status, 200)
    const summerCookie = summer.headers.getSetCookie().map((part) => part.split(';')[0]).join('; ')
    const stolen = await fetch(`http://127.0.0.1:${port}/api/devices`, {
      method: 'POST',
      headers: { cookie: summerCookie, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
      body: JSON.stringify({ deviceId: '11111111-1111-4111-8111-111111111111', pushToken: 'summer-token', platform: 'android' }),
    })
    assert.equal(stolen.status, 403)

    const admin = new pg.Client({ connectionString: databaseUrl })
    await admin.connect()
    const row = await admin.query<{ owner_id: string; push_token: string }>('SELECT owner_id, push_token FROM devices WHERE id = $1', ['11111111-1111-4111-8111-111111111111'])
    assert.equal(row.rows[0]?.owner_id, 'bruce')
    assert.equal(row.rows[0]?.push_token, 'bruce-token')
    await admin.end()
  })
})
