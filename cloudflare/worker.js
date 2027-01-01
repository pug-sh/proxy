// Passes what Pug's browser SDK sends on to Pug, from a path of your own site such as www.example.com/data.
//
// It lets the SDK's calls and files through and answers 404 to everything else. Your site's cookies and sign-in headers stay
// behind. It stores nothing and logs nothing.

const HOSTED = 'https://api.pugs.dev'
const CDN = 'https://cdn.pugs.dev'

// Before these comes the proxy's own path. /d/ is for other names of the same calls, in case a block list has these.
const CALL = /^(.*)(\/(?:sdk\.[a-z0-9]+|public\.(?:endpoint|protocol))\.v\d+\.\w+\/\w+|\/d\/[\w.-]+)$/
const FILE = /^(.*)(\/v\d+\.\d+\.\d+\/)(main|pug\.min|pug-replay\.min)\.js$/

const TO_PUG =
  /^(accept|accept-.+|connect-.+|content-(type|encoding|language)|user-agent|origin|x-api-key|access-control-request-.+|sec-ch-ua|sec-ch-ua-.+|sec-gpc|dnt)$/
const TO_VISITOR =
  /^(access-control-.+|cache-control|connect-.+|content-(type|encoding|language|length|range)|etag|last-modified|retry-after|vary)$/

// On your site, a page or a picture with a script in it could do whatever the site itself can.
const PAGE = /html|xml/i

// Pug ignores a longer header.
const MAX_HEADER = 1024

const pick = (headers, names) => new Headers([...headers].filter(([name]) => names.test(name)))

const query = said =>
  Object.entries(said)
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join('&')

// Who the visitor is. Without it, Pug would take the proxy for the visitor, and everybody would be where the proxy is.
const describeVisitor = (request, at) => {
  const { asn, continent, country, region, city, postalCode, metroCode, latitude, longitude, timezone } = request.cf ?? {}
  const who = { ip: request.headers.get('CF-Connecting-IP'), asn, by: 'cloudflare/1', at }
  const all = query({ ...who, continent, country, region, city, postalCode, metroCode, latitude, longitude, timezone })
  return all.length > MAX_HEADER ? query(who) : all
}

export default {
  async fetch(request, env) {
    const { host, pathname, search } = new URL(request.url)
    const pug = env.PUG_URL?.replace(/\/+$/, '') || HOSTED
    const { method } = request
    const headers = pick(request.headers, TO_PUG)
    const call = /^(GET|POST|OPTIONS)$/.test(method) && pathname.match(CALL)
    const file = /^(GET|HEAD)$/.test(method) && pathname.match(FILE)

    let target
    if (call) {
      const [, path, name] = call
      target = pug + name + search
      headers.set('X-Pug-Visitor', describeVisitor(request, host + path))
    } else if (file) {
      const [, , version, name] = file
      // A server of your own doesn't have the files, and the CDN has main.js under its real name.
      target = pug === HOSTED ? `${pug}${version}${name}.js` : `${CDN}${version}${name === 'main' ? 'pug.min' : name}.js`
    } else {
      return new Response(null, { status: 404 })
    }

    let answer
    try {
      answer = await fetch(target, { method, headers, body: request.body, redirect: 'manual' })
    } catch {
      return new Response(null, { status: 502 })
    }
    const isPage = PAGE.test(answer.headers.get('Content-Type') ?? '')
    const answered = isPage ? new Headers() : pick(answer.headers, TO_VISITOR)
    answered.set('X-Content-Type-Options', 'nosniff')
    return new Response(isPage ? null : answer.body, { status: answer.status, headers: answered })
  },
}
