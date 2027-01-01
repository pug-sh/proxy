# Pug proxy

Sends your site's analytics to [Pug](https://pug.sh) through a path of your own site, such as `www.example.com/data`. Browsers and ad blockers then see your site talking to itself.

The proxy passes on what Pug's browser SDK sends and the SDK's own files, and answers 404 to everything else. Your site's cookies and sign-in headers never leave your site. It stores nothing and logs nothing.

It also tells Pug each visitor's address, network and place, because to Pug every request comes from the proxy. **Pug believes that only for the proxies you have entered** under Settings, Project, Your own domain. Start there: the page has the steps with your own address filled in, and tells you when it works.

## Cloudflare

For a site that runs through Cloudflare. Its free plan covers 100,000 requests a day.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/pug-sh/proxy/tree/main/cloudflare)

1. Click the button. There is nothing to fill in.
2. Open the new Worker, go to Settings, Domains & Routes, and add the route `www.example.com/data/*`. Set its failure mode to "Fail open", so that your site answers itself once the day's free requests are used up, and browsers send to Pug directly.

No GitHub account? Create a Worker in Cloudflare's dashboard and paste [`cloudflare/worker.js`](cloudflare/worker.js) into it.

## If you run Pug yourself

Tell the proxy your server's address: enter it in the Worker's variable `PUG_URL`, such as `https://pug.example.com`. The SDK's files then come from `cdn.pugs.dev`, because your server doesn't have them.

## What the proxy tells Pug

```
X-Pug-Visitor: ip=203.0.113.7&asn=3320&by=cloudflare/1&at=www.example.com/data&country=DE&city=Berlin
```

`ip` is all that a proxy of your own has to send. Pug skips names that it doesn't know. [All of them](https://github.com/pug-sh/pug/blob/main/docs/architecture/own-domain.md)

## Development

`node --test` runs the tests. There are no dependencies.
