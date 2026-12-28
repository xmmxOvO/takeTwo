import { parseEnv } from 'node:util'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import assert from 'node:assert/strict'
const { SESSION_SECRET: key } = parseEnv(readFileSync('.dev.vars', 'utf8'))
const local = 'http://localhost:3000'
const get = (url, init = {}) =>
  fetch(url, {
    ...init,
    headers: { connection: 'close', ...init.headers },
    redirect: 'error',
    signal: AbortSignal.timeout(25000),
  })
const config = (await (await get(local + '/api/me')).json()).config
assert(config.devLogin)
const login = await get(local + '/api/auth/dev-login', {
  method: 'POST',
  headers: { origin: local, 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'media-check@example.com' }),
})
assert(login.ok)
const cookie = login.headers
  .getSetCookie()
  .map((s) => s.split(';')[0])
  .join('; ')
const samples = []
for (const file of ['public/demo/ai1.jpg', 'public/demo/ai2.jpg']) {
  const data = readFileSync(file)
  const bytes = Buffer.concat([data, Buffer.alloc((samples.length ? 1283546 : 893862) - data.length)])
  const form = new FormData()
  form.append('file', new Blob([bytes], { type: 'image/jpeg' }), 'demo.jpg')
  const upload = await get(local + '/api/uploads', { method: 'POST', headers: { origin: local, cookie }, body: form })
  assert.equal(upload.status, 201)
  const {
    upload: { id },
  } = await upload.json()
  samples.push({ file, bytes, id })
}
const start = Date.now()
const preflight = await fetch(local + '/api/dev/check-images', {
  method: 'POST',
  headers: { origin: local, cookie, 'Content-Type': 'application/json' },
  body: JSON.stringify({ ids: samples.map((s) => s.id) }),
  signal: AbortSignal.timeout(80000),
})
console.log('Worker preflight', preflight.status, Date.now() - start, 'ms')
assert(preflight.ok)
const { origin } = await preflight.json()
assert.match(origin, /^https:\/\/[a-z0-9-]+\.tunnelmole\.net$/)
for (const { file, bytes, id } of samples) {
  function signed(ttl) {
    const exp = Math.floor(Date.now() / 1000) + ttl
    const sig = createHmac('sha256', key)
      .update('upload:' + id + ':' + exp)
      .digest('base64url')
    return origin + '/media/uploads/' + id + '?exp=' + exp + '&sig=' + sig
  }
  const url = signed(7200)
  const r = await get(url)
  const received = Buffer.from(await r.arrayBuffer())
  console.log(file, r.status, r.headers.get('content-type'), received.length, bytes.equals(received))
  assert.equal(r.status, 200)
  assert(bytes.equals(received))
  assert.equal((await get(url, { method: 'HEAD' })).status, 200)
  assert.equal((await get(signed(-60))).status, 403)
  assert.equal((await get(url.replace(/sig=./, (s) => (s === 'sig=a' ? 'sig=b' : 'sig=a')))).status, 403)
  assert.equal((await get(url.split('?')[0])).status, 404)
  console.log('HEAD, expired, tampered and unsigned checks passed')
}
for (const path of ['/', '/api/me', '/admin', '/.dev.vars']) {
  const r = await get(origin + path)
  console.log(path, r.status)
  assert.equal(r.status, 404)
}
