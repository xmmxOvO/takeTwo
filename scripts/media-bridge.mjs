// 只允许两小时内有效的签名图片路径。不要透传外部请求头、重定向、错误正文或 Cookie。
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'
import { once } from 'node:events'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { parseEnv } from 'node:util'
mkdirSync('.tmp/media/tm', { recursive: true })
const file = '.dev.vars'
const secret = parseEnv(readFileSync(file, 'utf8')).SESSION_SECRET
if (!secret || secret.length < 32) throw Error('Configure a strong SESSION_SECRET')
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.url === '/health' && req.method === 'GET') {
    res.setHeader('X-TakeTwo-Media', 'ready')
    return res.writeHead(204).end()
  }
  const fail = (status) => res.writeHead(status).end()
  const m = req.url.match(/^\/media\/uploads\/(upl_[\w-]{16})\?exp=(\d{10})&sig=([\w-]{43})$/)
  if (!m || !['GET', 'HEAD'].includes(req.method)) return fail(404)
  const [, id, exp, sig] = m
  const ttl = Number(exp) - Math.floor(Date.now() / 1000)
  const expected = createHmac('sha256', secret)
    .update('upload:' + id + ':' + exp)
    .digest('base64url')
  if (ttl <= 0 || ttl > 7200 || !timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return fail(403)
  try {
    const response = await fetch('http://localhost:3000' + req.url, {
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    })
    const type = response.headers.get('content-type')
    if (!response.ok || !['image/jpeg', 'image/png', 'image/webp'].includes(type)) {
      await response.body?.cancel()
      return fail(404)
    }
    const bytes = Buffer.from(await response.arrayBuffer())
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': bytes.length })
    res.end(req.method === 'HEAD' ? undefined : bytes)
  } catch {
    fail(502)
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const local = 'http://127.0.0.1:' + server.address().port
console.log('Image-only origin', local)
let current, starting
async function connect() {
  const tunnel = spawn(
    process.execPath,
    ['node_modules/tunnelmole/dist/bin/tunnelmole.js', String(server.address().port)],
    {
      cwd: 'scripts/media-deps',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { PATH: process.env.PATH, HOME: process.cwd() + '/.tmp/media/tm' },
    },
  )
  const entry = { tunnel, origin: '', started: Date.now() }
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      tunnel.kill()
      reject(Error('timeout'))
    }, 20000)
    const stop = () => {
      clearTimeout(timeout)
      if (current === entry) current = null
      reject(Error('closed'))
    }
    tunnel.once('error', stop)
    tunnel.once('exit', stop)
    for (const stream of [tunnel.stdout, tunnel.stderr])
      stream.on('data', (chunk) => {
        const origin = chunk.toString().match(/https:\/\/[a-z0-9-]+\.tunnelmole\.net(?=\s|$)/)?.[0]
        if (!origin || entry.origin) return
        clearTimeout(timeout)
        entry.origin = origin
        console.log('Image origin ready')
        resolve(entry)
      })
  })
}
async function acquire() {
  if (starting) return starting
  starting = (async () => {
    if (current) {
      try {
        const r = await fetch(current.origin + '/health', { signal: AbortSignal.timeout(7000), redirect: 'error' })
        if (r.status === 204 && r.headers.get('X-TakeTwo-Media') === 'ready') return current
      } catch {}
    }
    const previous = current
    current = await connect()
    // 不打断已提交任务的图片获取
    if (previous) setTimeout(() => previous.tunnel.kill(), 600000).unref()
    return current
  })()
  try {
    return await starting
  } finally {
    starting = null
  }
}
// 控制端口只在本机监听，禁止通过公网隧道调用。校验一次性随机数和双向签名。
const sign = (value) => createHmac('sha256', secret).update(value).digest('base64url')
const control = createServer(async (req, res) => {
  const nonce = req.headers['x-media-nonce']
  if (
    req.method !== 'GET' ||
    req.url !== '/origin' ||
    !/^[-\w]{36}$/.test(nonce) ||
    req.headers.authorization !== sign('request:' + nonce)
  )
    return res.writeHead(403).end()
  try {
    const { origin } = await acquire()
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ origin, signature: sign('response:' + nonce + ':' + origin) }))
  } catch {
    res.writeHead(503).end()
  }
})
control.listen(48763, '127.0.0.1')
await once(control, 'listening')
console.log('Image bridge ready')
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    current?.tunnel.kill()
    process.exit()
  })
