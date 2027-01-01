import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../cloudflare/worker.js'
import { CALL, IP, PLACE, proxyCases } from './cases.js'

const ADDRESS = `https://www.example.com/data${CALL}`
const accepted = () => new Response('ok', { headers: { 'Content-Type': 'application/proto' } })

// Sends a request through the Worker. Pug's answer is `answer`.
const ask = async (address, { method = 'POST', headers, ip = IP, asn, place, cf = { asn, colo: 'TXL', ...place }, pug, body, answer = accepted } = {}) => {
  const real = globalThis.fetch
  let sent = null
  let init
  globalThis.fetch = async (url, asked) => {
    init = asked
    sent = { method: asked.method, url: String(url), headers: Object.fromEntries(new Headers(asked.headers)) }
    return answer()
  }
  try {
    const request = new Request(address, { method, headers: { ...headers, 'cf-connecting-ip': ip }, body })
    const got = await worker.fetch(Object.assign(request, { cf }), pug === undefined ? {} : { PUG_URL: pug })
    return { got, sent, init, request }
  } finally {
    globalThis.fetch = real
  }
}

proxyCases('cloudflare/1', async (address, { pug, ...options } = {}) => {
  const { got, sent } = await ask(address, pug ? { ...options, pug: `https://${pug}` } : options)
  return { status: got.status, sent }
})

test("hands on the visitor's words and Pug's answer as they are", async () => {
  const { got, init, request } = await ask(ADDRESS, { body: 'events' })
  assert.equal(init.body, request.body)
  assert.deepEqual([got.status, await got.text()], [200, 'ok'])
})

test('says nothing in a 404', async () => {
  const { got } = await ask('https://www.example.com/data/mcp')
  assert.deepEqual([got.status, await got.text()], [404, ''])
})

test('works where Cloudflare says nothing about a visitor', async () => {
  const { sent } = await ask(ADDRESS, { cf: null })
  assert.equal(sent.headers['x-pug-visitor'], `ip=${IP}&by=cloudflare%2F1&at=www.example.com%2Fdata`)
})

test('takes the address of Pug with a slash at its end, or none', async () => {
  for (const [pug, call, file] of [
    ['https://pug.example.com/', 'https://pug.example.com', 'https://cdn.pugs.dev/v0.1.16/pug.min.js'],
    ['', 'https://api.pugs.dev', 'https://api.pugs.dev/v0.1.16/main.js'],
    ['https://api.pugs.dev/', 'https://api.pugs.dev', 'https://api.pugs.dev/v0.1.16/main.js'],
  ]) {
    assert.equal((await ask(ADDRESS, { pug })).sent.url, call + CALL)
    assert.equal((await ask('https://www.example.com/data/v0.1.16/main.js', { pug, method: 'GET' })).sent.url, file)
  }
})

test("passes on what belongs to Pug's answer, and nothing that sets something up on the site", async () => {
  const { got } = await ask(ADDRESS, {
    answer: () => new Response('no', {
      status: 429,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
        'Connect-Content-Encoding': 'gzip',
        'Content-Encoding': 'gzip',
        'Content-Security-Policy': "default-src 'none'",
        'Content-Type': 'application/json',
        ETag: '"1"',
        Location: 'https://evil.example/',
        'Retry-After': '5',
        Server: 'cloudflare',
        'Service-Worker-Allowed': '/',
        'Set-Cookie': 'a=b',
        Vary: 'Origin',
      },
    }),
  })

  assert.deepEqual([got.status, Object.fromEntries(got.headers)], [429, {
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
    'connect-content-encoding': 'gzip',
    'content-encoding': 'gzip',
    'content-type': 'application/json',
    etag: '"1"',
    'retry-after': '5',
    vary: 'Origin',
    'x-content-type-options': 'nosniff',
  }])
})

test('never shows a page of somebody else on the site', async () => {
  for (const type of ['text/html', 'Text/HTML; charset=utf-8', 'application/xhtml+xml', 'image/svg+xml']) {
    const { got } = await ask(ADDRESS, {
      answer: () => new Response('<script>steal()</script>', { status: 403, headers: { 'Content-Type': type } }),
    })
    assert.deepEqual([got.status, await got.text(), got.headers.get('Content-Type')], [403, '', null])
  }
})

test('follows no redirect, and passes on none', async () => {
  const { got, init } = await ask(ADDRESS, {
    answer: () => new Response(null, { status: 302, headers: { Location: 'https://www.example.com/admin' } }),
  })
  assert.deepEqual([init.redirect, got.status, got.headers.get('Location')], ['manual', 302, null])
})

test('says so when Pug does not answer', async () => {
  const { got } = await ask(ADDRESS, {
    answer: () => {
      throw new TypeError('no route to host')
    },
  })
  assert.deepEqual([got.status, await got.text()], [502, ''])
})

test('names places as Cloudflare does', async () => {
  const { sent } = await ask(ADDRESS, { asn: 3320, place: { ...PLACE, continent: 'EU', metroCode: '501' } })
  assert.equal(
    sent.headers['x-pug-visitor'],
    `ip=${IP}&asn=3320&by=cloudflare%2F1&at=www.example.com%2Fdata&continent=EU&country=DE&region=Berlin&city=Berlin` +
      '&postalCode=10115&metroCode=501&latitude=52.53&longitude=13.38&timezone=Europe%2FBerlin',
  )
})
