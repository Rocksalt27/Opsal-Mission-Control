import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { handleApi } from '../backend/src/api.ts'
import { json } from '../backend/src/auth.ts'
import { openDatabase, type Db } from '../backend/src/db.ts'
import { seedDatabase } from '../backend/src/seed.ts'

const cache = globalThis as unknown as { opsalFamilyDb?: Promise<Db> }

async function database(): Promise<Db> {
  cache.opsalFamilyDb ??= openDatabase()
    .then(async (db) => {
      await seedDatabase(db)
      return db
    })
    .catch((error: unknown) => {
      cache.opsalFamilyDb = undefined
      throw error
    })
  return cache.opsalFamilyDb
}

async function nodeHandler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const db = await database()
  const handled = await handleApi(req, res, db)
  if (!handled && !res.headersSent) json(res, 404, { error: 'not_found' })
}

function mockResponse(): { res: ServerResponse; result: Promise<Response> } {
  let status = 200
  const headers = new Headers()
  const chunks: Buffer[] = []
  let settle: (response: Response) => void = () => undefined
  const result = new Promise<Response>((resolve) => {
    settle = resolve
  })
  const res = {
    headersSent: false,
    statusCode: 200,
    setHeader(name: string, value: string | number | readonly string[]) {
      headers.set(name, Array.isArray(value) ? value.join(', ') : String(value))
    },
    writeHead(code: number, next?: Record<string, string | string[]>) {
      status = code
      res.statusCode = code
      if (next) {
        for (const [key, value] of Object.entries(next)) {
          headers.set(key, Array.isArray(value) ? value.join(', ') : value)
        }
      }
      res.headersSent = true
      return res
    },
    end(chunk?: string | Buffer) {
      status = res.statusCode || status
      if (chunk) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
      res.headersSent = true
      settle(new Response(Buffer.concat(chunks), { status, headers }))
    },
  }
  return { res: res as unknown as ServerResponse, result }
}

async function webHandler(request: Request): Promise<Response> {
  const body = Buffer.from(await request.arrayBuffer())
  const headers: Record<string, string> = {}
  request.headers.forEach((value, key) => {
    headers[key] = value
  })
  const url = new URL(request.url)
  const stream = Readable.from(body.length ? [body] : []) as unknown as IncomingMessage & {
    method: string
    url: string
    headers: Record<string, string>
  }
  stream.method = request.method
  stream.url = `${url.pathname}${url.search}`
  stream.headers = headers
  const { res, result } = mockResponse()
  await nodeHandler(stream, res)
  return result
}

export default async function handler(req: IncomingMessage | Request, res?: ServerResponse): Promise<Response | void> {
  try {
    if (req instanceof Request || !res) return await webHandler(req as Request)
    await nodeHandler(req, res)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'failed'
    if (res && !res.headersSent) json(res, 500, { error: 'server_error', message })
    else if (!res) return Response.json({ error: 'server_error', message }, { status: 500 })
  }
}
