// What every proxy has to do, whichever cloud it runs in.
import assert from 'node:assert/strict'
import { test } from 'node:test'

export const CALL = '/sdk.events.v1.EventsService/BatchCreate'
export const IP = '203.0.113.7'
export const PLACE = {
  country: 'DE',
  region: 'Berlin',
  city: 'Berlin',
  postalCode: '10115',
  latitude: '52.53',
  longitude: '13.38',
  timezone: 'Europe/Berlin',
}

const at = path => `https://www.example.com/data${path}`

// `by` is the name that the proxy gives itself. `ask(address, { method, headers, ip, asn, place, pug })` sends a request
// through it, for a visitor whose cloud says this about them, and returns the answer's status and what went on to Pug, if
// anything did: { status, sent: { method, url, headers } }. `more` is what else the cloud knows about everybody's place.
export const proxyCases = (by, ask) => {
  const visitorOf = ({ sent }) => Object.fromEntries(new URLSearchParams(sent.headers['x-pug-visitor']))

  test('a call goes to Pug, and says who the visitor is and where the proxy runs', async () => {
    const passed = await ask(at(`${CALL}?key=pub_1&x=%20`), { asn: 3320, place: PLACE })

    assert.deepEqual([passed.sent.method, passed.sent.url], ['POST', `https://api.pugs.dev${CALL}?key=pub_1&x=%20`])
    assert.deepEqual(visitorOf(passed), { ip: IP, asn: '3320', by, at: 'www.example.com/data', ...PLACE })
  })

  for (const [name, method, path] of [
    ['a preflight', 'OPTIONS', CALL],
    ['a call by GET', 'GET', '/public.protocol.v1.ProtocolService/CheckCompatibility'],
    ["Pug's own check", 'POST', '/public.endpoint.v1.EndpointService/Check'],
    ['a call of another version', 'POST', '/sdk.recordings.v12.RecordingsService/Append2'],
    ['a call under a later name', 'POST', '/d/e'],
  ]) {
    test(`${name} goes to Pug`, async () => {
      const { sent } = await ask(at(path), { method })
      assert.deepEqual([sent.method, sent.url], [method, `https://api.pugs.dev${path}`])
    })
  }

  for (const [name, path, method = 'POST'] of [
    ["the dashboard's sign-in", '/data/public.auth.v1.AuthService/SignInWithEmail'],
    ['a shared dashboard', '/data/public.dashboards.v1.SharedDashboardsService/Unlock'],
    ["the dashboard's calls", '/data/dashboard.orgs.v1.OrgsService/List'],
    ['the calls of assistants', '/data/mcp'],
    ['more after a call', `/data${CALL}/x`],
    ['a call with an encoded slash', '/data/sdk.events.v1.EventsService%2FBatchCreate'],
    ['more after a later name', '/data/d/e/x'],
    ['no later name', '/data/d/'],
    ['the path alone', '/data', 'GET'],
    ['another file', '/data/v0.1.16/pug.min.js.map', 'GET'],
    ['a file of no version', '/data/latest/pug.min.js', 'GET'],
    ['a call by DELETE', `/data${CALL}`, 'DELETE'],
    ['a file by POST', '/data/v0.1.16/main.js'],
  ]) {
    test(`${name} is a 404 that Pug never hears of`, async () => {
      assert.deepEqual(await ask(`https://www.example.com${path}`, { method }), { status: 404, sent: null })
    })
  }

  test('knows where it runs, whatever its path', async () => {
    for (const where of ['www.example.com/data', 'shop.example.com:8443/a/b-c', 'example.com/d', 'example.com']) {
      for (const path of [CALL, '/d/e']) {
        const passed = await ask(`https://${where}${path}`)
        assert.deepEqual([passed.sent.url, visitorOf(passed).at], [`https://api.pugs.dev${path}`, where])
      }
    }
  })

  test("keeps the site's cookies and sign-in, and what others say about the visitor", async () => {
    const passed = await ask(at(CALL), {
      place: PLACE,
      headers: {
        accept: '*/*',
        'accept-encoding': 'br',
        'accept-language': 'de',
        authorization: 'Bearer secret',
        'cf-connecting-ip': IP,
        'cf-ipcountry': 'DE',
        'connect-protocol-version': '1',
        'content-type': 'application/proto',
        cookie: 'session=secret',
        dnt: '1',
        origin: 'https://www.example.com',
        referer: 'https://www.example.com/private?token=1',
        'sec-ch-ua-mobile': '?0',
        'sec-gpc': '1',
        'true-client-ip': IP,
        'user-agent': 'Firefox',
        'x-api-key': 'pub_1',
        'x-forwarded-for': IP,
        'x-pug-visitor': 'ip=198.51.100.9&country=US',
        'x-session': 'secret',
      },
    })

    const { 'x-pug-visitor': _, ...headers } = passed.sent.headers
    assert.deepEqual(headers, {
      accept: '*/*',
      'accept-encoding': 'br',
      'accept-language': 'de',
      'connect-protocol-version': '1',
      'content-type': 'application/proto',
      dnt: '1',
      origin: 'https://www.example.com',
      'sec-ch-ua-mobile': '?0',
      'sec-gpc': '1',
      'user-agent': 'Firefox',
      'x-api-key': 'pub_1',
    })
    assert.deepEqual([visitorOf(passed).ip, visitorOf(passed).country], [IP, 'DE'])
  })

  test('says a place with accents and an address of IPv6 so that a header can hold them', async () => {
    const place = { country: 'BR', region: 'São Paulo', city: 'São Paulo & 100% more' }
    const passed = await ask(at(CALL), { ip: '2001:db8::7', place })

    assert.match(passed.sent.headers['x-pug-visitor'], /^[\x21-\x7e]+$/)
    assert.deepEqual(visitorOf(passed), { ip: '2001:db8::7', by, at: 'www.example.com/data', ...place })
  })

  test('leaves out what the cloud does not know', async () => {
    for (const place of [undefined, {}, { country: undefined, city: '' }]) {
      assert.deepEqual(visitorOf(await ask(at(CALL), { place })), { ip: IP, by, at: 'www.example.com/data' })
    }
  })

  test('keeps to the length that Pug reads, at the expense of the place', async () => {
    const header = async city => (await ask(at(CALL), { asn: 1, place: { city } })).sent.headers['x-pug-visitor']
    const rest = `ip=${IP}&asn=1&by=${encodeURIComponent(by)}&at=www.example.com%2Fdata`

    const room = 1024 - rest.length - '&city='.length
    assert.equal(await header('x'.repeat(room)), `${rest}&city=${'x'.repeat(room)}`)
    assert.equal(await header('x'.repeat(room + 1)), rest)
  })

  test("the SDK's files come from Pug, without a word on the visitor", async () => {
    for (const path of ['/v0.1.16/main.js', '/v0.1.16/pug.min.js', '/v10.20.30/pug-replay.min.js']) {
      for (const method of ['GET', 'HEAD']) {
        const { sent } = await ask(at(path), { method, place: PLACE, headers: { 'accept-encoding': 'br', cookie: 'a=b' } })
        assert.deepEqual(sent, { method, url: `https://api.pugs.dev${path}`, headers: { 'accept-encoding': 'br' } })
      }
    }
  })

  test("a Pug of one's own gets the calls, and the files come from Pug's CDN", async () => {
    const pug = 'pug.example.com'
    assert.equal((await ask(at(`${CALL}?a=b`), { pug })).sent.url, `https://pug.example.com${CALL}?a=b`)
    for (const [asked, name] of [['main', 'pug.min'], ['pug.min', 'pug.min'], ['pug-replay.min', 'pug-replay.min']]) {
      const { sent } = await ask(at(`/v0.1.16/${asked}.js`), { pug, method: 'GET' })
      assert.equal(sent.url, `https://cdn.pugs.dev/v0.1.16/${name}.js`)
    }
  })
}
