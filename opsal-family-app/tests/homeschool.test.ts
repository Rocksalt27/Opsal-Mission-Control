import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, before, after } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { DEFAULT_INTEREST_THEME } from '../shared/homeschool.ts'
import { openDatabase } from '../backend/src/db.ts'
import {
  completeLesson,
  handleHomeschool,
  listSheets,
  readRewards,
  saveSettings,
  sheetPdfLines,
  sheetPrintHtml,
  sheetsPdf,
  upsertSheet,
} from '../backend/src/homeschool.ts'
import { buildTextPdf } from '../backend/src/pdf.ts'
import { seedDatabase } from '../backend/src/seed.ts'
import { hmacHex, todayInPt } from '../backend/src/util.ts'
import type { Db } from '../backend/src/db.ts'

function response() {
  return {
    statusCode: 200,
    headersSent: false,
    body: '' as string | Buffer,
    setHeader() {
      return undefined
    },
    end(chunk?: string | Buffer) {
      this.body = chunk ?? ''
      this.headersSent = true
    },
  }
}

function request(method: string, url: string, raw: string, headers: Record<string, string> = {}) {
  const stream = Readable.from(raw ? [Buffer.from(raw)] : []) as unknown as IncomingMessage
  stream.method = method
  stream.url = url
  stream.headers = headers
  return stream
}

describe('homeschool studio', () => {
  let db: Db

  before(async () => {
    process.env.SQLITE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'opsal-homeschool-')), 'test.sqlite')
    delete process.env.DATABASE_URL
    delete process.env.NODE_ENV
    delete process.env.CURSOR_APP_ID
    db = await openDatabase()
    await seedDatabase(db)
  })

  after(async () => {
    await db.close()
  })

  it('seeds morning sheets for Son and Cameron, with bonus work for Cameron', async () => {
    const sheets = await listSheets(db, todayInPt())
    assert.equal(sheets.length, 2)
    const son = sheets.find((sheet) => sheet.kidId === 'son')
    const cameron = sheets.find((sheet) => sheet.kidId === 'cameron')
    assert.equal(son?.durationMinutes, 20)
    assert.ok((son?.checklist.length ?? 0) >= 4)
    assert.equal(son?.bonusExercises.length, 0)
    assert.ok((cameron?.bonusExercises.length ?? 0) >= 3)
    assert.ok(cameron?.letterOfTheDay)
    const rewards = await readRewards(db)
    assert.equal(rewards.interestTheme, DEFAULT_INTEREST_THEME)
    assert.equal(rewards.projects[0]?.unlocked, false)
  })

  it('builds a printable PDF and print layout, then unlocks a Goat Simulator project', async () => {
    const pdf = await sheetsPdf(db, todayInPt(), 'both')
    assert.equal('error' in pdf, false)
    if ('error' in pdf) return
    assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-')
    assert.match(pdf.bytes.toString('utf8'), /Cameron/)
    const sheets = await listSheets(db)
    const html = sheetPrintHtml(sheets, true)
    assert.match(html, /window\.print/)
    assert.match(html, /Bonus exercises/)
    assert.match(sheetPdfLines(sheets[0]!).join('\n'), /Checklist/)
    assert.equal(buildTextPdf('Test', ['Hello']).subarray(0, 5).toString(), '%PDF-')

    const actor = { kind: 'person' as const, personId: 'bruce' as const }
    await completeLesson(db, actor, { kidId: 'son' })
    await completeLesson(db, actor, { kidId: 'son' })
    const afterThree = await completeLesson(db, actor, { kidId: 'son' })
    assert.equal('error' in afterThree, false)
    if ('error' in afterThree) return
    assert.equal(afterThree.stars, 3)
    assert.equal(afterThree.projects.find((project) => project.id === 'goat-barn')?.unlocked, true)
    const themed = await saveSettings(db, actor, { interestTheme: 'Volcanoes', printerName: 'Office Wi-Fi' })
    assert.equal(themed.interestTheme, 'Volcanoes')
    assert.equal((await readRewards(db)).interestTheme, 'Volcanoes')
  })

  it('lets Homeschool Bot push a morning sheet and refuses unsigned reads', async () => {
    const denied = response()
    await handleHomeschool(request('GET', '/api/homeschool', ''), denied as unknown as ServerResponse, db)
    assert.equal(denied.statusCode, 401)

    const cred = await db.queryOne<{ secret: string }>('SELECT secret FROM bot_credentials WHERE bot_id = ?', ['homeschool-bot'])
    assert.ok(cred?.secret)
    const raw = JSON.stringify({
      kidId: 'son',
      date: todayInPt(),
      title: 'Drive curriculum lesson',
      checklist: ['Read chapter 2', 'Math page 14'],
      workspacePrompt: 'Show your work.',
    })
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signed = response()
    await handleHomeschool(
      request('POST', '/api/homeschool/sheets', raw, {
        'x-opsal-bot-id': 'homeschool-bot',
        'x-opsal-timestamp': timestamp,
        'x-opsal-signature': hmacHex(cred.secret, `${timestamp}.${raw}`),
        'x-opsal-idempotency-key': 'homeschool-bot-1',
      }),
      signed as unknown as ServerResponse,
      db,
    )
    assert.equal(signed.statusCode, 201)
    const son = (await listSheets(db)).find((sheet) => sheet.kidId === 'son')
    assert.equal(son?.title, 'Drive curriculum lesson')

    const pushed = await upsertSheet(db, { kind: 'bot', botId: 'chief-bot' }, { kidId: 'cameron', title: 'Letter practice from Drive' })
    assert.equal('error' in pushed, false)
  })
})
