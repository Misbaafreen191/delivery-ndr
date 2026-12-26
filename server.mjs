import { createServer } from 'node:http'
import { readFileSync, mkdirSync } from 'node:fs'
import { localDb } from './sqlite.mjs'
import { handle } from './core/api.js'
import { tick, makeTMS } from './core/tms.js'
import { storage } from './core/db.js'
process.umask(0o077)
const { TMS_KEY, OPS_TOKEN, PORT = 3030, HOST = '127.0.0.1' } = process.env
if (
  !['localhost', '127.0.0.1', '::1'].includes(HOST) &&
  (!OPS_TOKEN || OPS_TOKEN.length < 16)
)
  throw Error(
    'Set a private OPS_TOKEN of at least 16 characters before listening outside localhost.',
  )
mkdirSync('runtime', { recursive: true })
const DB = localDb('runtime/desk.db'),
  db = storage(DB),
  tms = makeTMS(db, TMS_KEY)
const files = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
}
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    if (
      !OPS_TOKEN &&
      !/^(?:localhost|127[.]0[.]0[.]1|\[::1\])(?::[0-9]+)?$/i.test(
        req.headers.host || '',
      )
    ) {
      res.writeHead(403).end()
      return
    }
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    )
    if (url.pathname.startsWith('/api/')) {
      req.setEncoding('utf8')
      let body = ''
      for await (const piece of req) {
        body += piece
        if (body.length > 12000) {
          res.writeHead(413).end()
          return
        }
      }
      const result = await handle(
        new Request(url, {
          method: req.method,
          headers: req.headers,
          body: body || undefined,
        }),
        { DB, TMS_KEY, OPS_TOKEN, SERVICE: 'local' },
      )
      res.writeHead(result.status, Object.fromEntries(result.headers))
      res.end(await result.text())
      return
    }
    if (!Object.hasOwn(files, url.pathname)) {
      res.writeHead(404).end()
      return
    }
    const [file, mime] = files[url.pathname]
    res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8' })
    res.end(readFileSync(new URL('./public/' + file, import.meta.url)))
  } catch {
    res.writeHead(400).end('Request failed')
  }
}).listen(+PORT, HOST, () =>
  console.log(
    'Dellivery desk at http://' +
      HOST +
      ':' +
      PORT +
      ' · ' +
      (TMS_KEY ? 'sandbox polling enabled' : 'offline replay'),
  ),
)
async function run() {
  try {
    await tick(db, tms, !!TMS_KEY)
  } catch {
    console.warn('Background work deferred. Will retry.')
  }
  setTimeout(run, TMS_KEY ? 2300 : 10000)
}
run()
