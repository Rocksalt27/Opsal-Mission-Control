import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleBoard, handleLock, handleSession, handleUnlock, isProd, json } from './server/auth.js'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(ROOT, 'dist')
const PORT = Number(process.env.PORT || 4173)
const HOST = isProd() ? '0.0.0.0' : '127.0.0.1'

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
}

function send(res, status, body, headers = {}) {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  })
  res.end(payload)
}

function safeFile(urlPath) {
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

function serveStatic(req, res, vite) {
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

  const candidates = []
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

async function handleApi(req, res) {
  const url = ((req.url || '/').split('?')[0] || '/').replace(/\/+$/, '') || '/'

  if (url === '/api/session' && req.method === 'GET') {
    handleSession(req, res)
    return true
  }
  if (url === '/api/board' && req.method === 'GET') {
    handleBoard(req, res)
    return true
  }
  if (url === '/api/unlock' && req.method === 'POST') {
    await handleUnlock(req, res)
    return true
  }
  if (url === '/api/lock' && req.method === 'POST') {
    handleLock(req, res)
    return true
  }
  if (url.startsWith('/api/')) {
    json(res, 404, { error: 'not_found' })
    return true
  }
  return false
}

async function main() {
  let vite = null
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
      if (await handleApi(req, res)) return
      serveStatic(req, res, vite)
    } catch {
      if (!res.headersSent) json(res, 500, { error: 'server_error' })
    }
  })

  server.listen(PORT, HOST, () => {
    console.log(`Mission Control listening on http://${HOST}:${PORT}/`)
  })
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Failed to start')
  process.exit(1)
})
