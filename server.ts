import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleApi } from './backend/src/api.ts'
import { isProd, json } from './backend/src/auth.ts'
import { openDatabase } from './backend/src/db.ts'
import { seedDatabase } from './backend/src/seed.ts'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(ROOT, 'dist')
const PORT = Number(process.env.PORT || 4173)
const HOST = isProd() ? '0.0.0.0' : '127.0.0.1'

const MIME: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
}

function send(res: http.ServerResponse, status: number, body: string | Buffer, headers: Record<string, string> = {}) {
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  })
  res.end(body)
}

function safeFile(urlPath: string) {
  let decoded = '/'
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0] || '/')
  } catch {
    return null
  }
  const resolved = path.resolve(DIST, `.${decoded}`)
  if (resolved !== DIST && !resolved.startsWith(DIST + path.sep)) return null
  return resolved
}

function serveStatic(req: http.IncomingMessage, res: http.ServerResponse, vite: { middlewares: (req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void } | null) {
  if (vite) {
    vite.middlewares(req, res, () => {
      send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' })
    })
    return
  }

  const filePath = safeFile(req.url || '/')
  if (!filePath) {
    send(res, 400, 'Bad request', { 'Content-Type': 'text/plain; charset=utf-8' })
    return
  }

  const candidates: string[] = []
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) candidates.push(filePath)
  if ((req.url || '/').split('?')[0] === '/' || !path.extname(filePath)) {
    candidates.push(path.join(DIST, 'index.html'))
  }

  const chosen = candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile())
  if (!chosen) {
    send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' })
    return
  }

  const ext = path.extname(chosen)
  send(res, 200, fs.readFileSync(chosen), {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
  })
}

async function main() {
  const db = await openDatabase()
  await seedDatabase(db)

  let vite: { middlewares: (req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void } | null = null
  if (!isProd()) {
    const { createServer } = await import('vite')
    vite = await createServer({
      root: ROOT,
      server: { middlewareMode: true, host: HOST, port: PORT },
      appType: 'spa',
    })
  } else if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    throw new Error('Production build missing. Run npm run build first.')
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (await handleApi(req, res, db)) return
      serveStatic(req, res, vite)
    } catch (error) {
      console.error(error)
      if (!res.headersSent) json(res, 500, { error: 'server_error' })
    }
  })

  server.listen(PORT, HOST, () => {
    console.log(`Opsal Family App listening on http://${HOST}:${PORT}/ (${db.dialect})`)
  })
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Failed to start')
  process.exit(1)
})
