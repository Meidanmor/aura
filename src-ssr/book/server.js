/**
 * Openly Bookings: the booking app's web server (the bookings build's src-ssr/server.js). One server for
 * every bookings business; the request's address says which one (tenant.js).
 *
 *   1. Which business: the platform's bk/tenant for the request's host (kept a minute). An address no
 *      business has: Openly's Not found page. A paused business: "not taking bookings right now".
 *   2. /api/bk/*: the browser's booking calls, passed on to the platform with the app's secret, the
 *      business's address and the visitor's address and browser (never anything the browser says about
 *      them). Only the routes the booking pages use.
 *   3. /__media/*: the business's pictures; /__site/*, /config/*, /icons/*, /manifest.json: its site
 *      (site-content.js).
 *   4. A business that isn't open yet: "Coming soon", except in its owner's preview browser.
 * Then the build's static files and the page render (middlewares/render.js), inside the request's store.
 */
import express from 'express'
import compression from 'compression'
import { createHash } from 'node:crypto'
import { siteContentMiddleware, serveMedia, currentSite } from './site-content.js'
import { bookBusiness, bookLlms } from './business.js'
import { bkStore, tenantFor } from './tenant.js'
import { bkFetch, hostOf } from './platform.js'
import { langOf, sendPage } from './pages.js'
import {
  defineSsrCreate,
  defineSsrListen,
  defineSsrClose,
  defineSsrServeStaticContent,
  defineSsrRenderPreloadTag
} from '#q-app/wrappers'

/** Build files: the same for every business, no business needed. */
const SKIP_RE = /^\/(assets|_quasar|js|css|fonts)\/|^\/(sw|service-worker)\.js$|^\/workbox-[\w-]+\.js$/
/** Files and API calls: only page addresses get the Coming soon page. */
const NOT_PAGE_RE = /^\/(assets|api|__site|__media|icons|_quasar|js|css|fonts|config|data)\/|\.[a-z0-9]{2,5}$/i

/** The booking routes the browser may call (the platform's bk/appointments/*, plans/bookings-api.md). */
const API_RE = /^\/appointments\/(services|times|hold|release|details|book|manage|ics|feed|mine|waitlist|claim|prefill|pass|pass\/start|info|news|news\/join)$/
/** Phase 4: the customer's sign-in, My bookings and phone alerts (the platform's bk/customer/*). */
const CUSTOMER_RE = /^\/customer\/(config|start|verify|me|booking|signout|push|push-off|passes|news)$/
/** Phase 3: the payment page (the platform's bk/pay/*; the providers' notices go to the platform itself). */
const PAY_RE = /^\/pay\/(view|start|check|cancel)$/
const API_TIMEOUT_MS = 15000
/** Cookies the platform may set for its own customer sign-in (phase 4) and get back. */
const BK_COOKIE_RE = /^(__Host-)?bk[\w-]*$/
const PASS_HEADERS = ['content-type', 'content-disposition', 'retry-after', 'x-robots-tag']

const PREVIEW_COOKIE = 'qwoo_preview'
const KEY_RE = /^[a-f0-9]{32}$/
const sha = (value) => createHash('sha256').update(value).digest('hex')

function cookieOf(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=')
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim()
  }
  return ''
}

const jsonAnswer = (res, status, body) => {
  res.setHeader('Cache-Control', 'no-store')
  return res.status(status).json(body)
}

/** 1. The business, then the rest of the request inside its store. */
function tenantMiddleware() {
  return async (req, res, next) => {
    if (SKIP_RE.test(req.path)) return next()
    const api = req.path.startsWith('/api/')
    const host = hostOf(req)
    const t = host ? await tenantFor(host) : { kind: 'unknown' }
    if (t.kind === 'unknown') {
      return api ? jsonAnswer(res, 404, { code: 'bk_unknown_host', message: 'Not found.' }) : sendPage(req, res, 404, 'unknown', { lang: langOf(req) })
    }
    if (t.kind === 'paused') {
      return api ? jsonAnswer(res, 403, { code: 'bk_paused', message: 'Not taking bookings right now.' }) : sendPage(req, res, 503, 'paused', t.data)
    }
    if (t.kind !== 'ok') {
      return api ? jsonAnswer(res, 503, { code: 'bk_unavailable', message: 'Please try again in a minute.' }) : sendPage(req, res, 503, 'error', { lang: langOf(req) })
    }
    bkStore.run({ host, tenant: t.data, site: null }, () => next())
  }
}

/** 2. The browser's booking calls, passed on to the platform. */
function apiProxy() {
  const body = express.raw({ type: () => true, limit: '64kb' })
  return (req, res) => body(req, res, async (err) => {
    if (err) return jsonAnswer(res, err.status || 400, { code: 'bk_bad_request', message: 'Bad request.' })
    const t = bkStore.getStore()?.tenant
    if (!t || !(API_RE.test(req.path) || CUSTOMER_RE.test(req.path) || PAY_RE.test(req.path)) || !['GET', 'POST', 'HEAD'].includes(req.method)) return jsonAnswer(res, 404, { code: 'rest_no_route', message: 'Not found.' })
    const query = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : ''
    const headers = {}
    if (req.method === 'POST') headers['content-type'] = 'application/json'
    const cookies = String(req.headers.cookie || '').split(';').map((c) => c.trim()).filter((c) => BK_COOKIE_RE.test(c.split('=')[0]))
    if (cookies.length) headers.cookie = cookies.join('; ')
    let upstream
    try {
      upstream = await bkFetch(`${req.path.slice(1)}${query}`, t.host, {
        req,
        method: req.method,
        headers,
        body: req.method === 'POST' && Buffer.isBuffer(req.body) && req.body.length ? req.body : req.method === 'POST' ? '{}' : undefined,
        timeout: API_TIMEOUT_MS,
      })
    } catch (e) {
      console.error('[bk] api', req.path, e?.message || e)
      return jsonAnswer(res, 502, { code: 'bk_unavailable', message: 'Please try again in a minute.' })
    }
    for (const name of PASS_HEADERS) {
      const v = upstream.headers.get(name)
      if (v) res.setHeader(name, v)
    }
    // The platform's own sign-in cookie for this business's address only (no Domain: host-only).
    const setCookies = typeof upstream.headers.getSetCookie === 'function' ? upstream.headers.getSetCookie() : []
    const own = setCookies.filter((c) => BK_COOKIE_RE.test(c.split('=')[0].trim())).map((c) => c.replace(/;\s*domain=[^;]*/i, ''))
    if (own.length) res.setHeader('Set-Cookie', own)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    // Anything that isn't JSON (a calendar file) can't run as a page here.
    if (!/^application\/(?:[\w.+-]*\+)?json\b/i.test(upstream.headers.get('content-type') || '')) res.setHeader('Content-Security-Policy', 'sandbox')
    const bytes = Buffer.from(await upstream.arrayBuffer())
    res.status(upstream.status)
    return req.method === 'HEAD' ? res.end() : res.end(bytes)
  })
}

/** 4. A business that isn't open yet: "Coming soon", except with its owner's preview key. */
function hiddenMiddleware() {
  return (req, res, next) => {
    const t = bkStore.getStore()?.tenant
    if (!t?.hidden || (req.method !== 'GET' && req.method !== 'HEAD') || NOT_PAGE_RE.test(req.path)) return next()
    const key = typeof req.query.preview === 'string' ? req.query.preview : ''
    if (t.preview && KEY_RE.test(key) && sha(key) === t.preview) {
      const secure = String(req.headers['x-forwarded-proto'] || '').startsWith('https') || req.secure
      res.setHeader('Set-Cookie', `${PREVIEW_COOKIE}=${key}; Path=/; Max-Age=${60 * 60 * 24 * 30}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`)
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Robots-Tag', 'noindex')
      if (req.query.qwoo_editor) return next()
      const params = new URLSearchParams(req.query)
      params.delete('preview')
      const rest = params.toString()
      return res.redirect(302, '/' + req.path.replace(/^[/\\]+/, '') + (rest ? `?${rest}` : ''))
    }
    const own = cookieOf(req, PREVIEW_COOKIE)
    if (t.preview && KEY_RE.test(own) && sha(own) === t.preview) {
      res.setHeader('X-Robots-Tag', 'noindex')
      res.setHeader('Cache-Control', 'no-store')
      return next()
    }
    return sendPage(req, res, 200, 'soon', { name: t.name, lang: t.lang })
  }
}

/**
 * /llms.txt for AI tools (api/llms.js asks for /__llms on this address): the business's details, opening hours and
 * services (business.js). Nothing for a business that isn't open yet or is kept out of search engines.
 */
function llmsRoute() {
  return async (req, res) => {
    const ctx = bkStore.getStore()
    const t = ctx?.tenant
    res.setHeader('Cache-Control', 'no-store')
    if (!t || t.hidden || t.noindex) return res.status(404).type('text/plain').send('Not found.\n')
    if (!ctx.site) ctx.site = await currentSite().catch(() => null)
    if (!ctx.site) return res.status(503).type('text/plain').send('Please try again in a minute.\n')
    res.type('text/markdown; charset=utf-8').status(200).send(await bookLlms(req))
  }
}

/** The homepage: its business details for the page's schema.org data (opening hours, services, address). */
function homeBusinessMiddleware() {
  return async (req, res, next) => {
    const ctx = bkStore.getStore()
    if (ctx?.site && req.method === 'GET' && /^\/([a-z]{2}\/?)?$/.test(req.path)) ctx.business = await bookBusiness().catch(() => null)
    next()
  }
}

/** Pages need a published site: a business whose first version isn't there yet gets "Coming soon". */
function siteReadyMiddleware() {
  return (req, res, next) => {
    const ctx = bkStore.getStore()
    if (!ctx?.tenant || ctx.site || (req.method !== 'GET' && req.method !== 'HEAD') || NOT_PAGE_RE.test(req.path)) return next()
    return sendPage(req, res, 503, 'soon', { name: ctx.tenant.name, lang: ctx.tenant.lang })
  }
}

export const create = defineSsrCreate(({ folders }) => {
  const app = express()
  app.disable('x-powered-by')
  if (process.env.PROD) app.use(compression())

  app.use(tenantMiddleware())
  app.get('/__llms', llmsRoute())
  app.use('/api/bk', apiProxy())
  app.use('/__media', (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    return serveMedia(req, res, req.path.replace(/^\/+/, ''))
  })
  app.use(hiddenMiddleware())
  app.use(siteContentMiddleware({ publicDir: folders?.public || '' }))
  app.use(siteReadyMiddleware())
  app.use(homeBusinessMiddleware())
  return app
})

export const listen = defineSsrListen(async ({ app, devHttpsApp, port }) => {
  // Vercel: no port to listen on, the app itself is the handler (api/server.js).
  if (process.env.PROD) return { app }
  const server = devHttpsApp || app
  return server.listen(port, () => {})
})

export const close = defineSsrClose(({ listenResult }) => {
  return listenResult.close()
})

// "assets/IndexPage-C3Q_Mkj-.js": Vite's hashed build files.
const hashedRE = /[\\/]assets[\\/][^\\/]+-[\w-]{8}\.(js|css|woff2?|png|jpe?g|svg|webp)$/
const maxAge = process.env.DEV ? 0 : 1000 * 60 * 60 * 24 * 30

export const serveStaticContent = defineSsrServeStaticContent(({ app, resolve }) => {
  return ({ urlPath = '/', pathToServe = '.', opts = {} }) => {
    const serveFn = express.static(resolve.public(pathToServe), {
      maxAge,
      setHeaders: (res, filePath) => {
        if (!process.env.DEV && hashedRE.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      },
      ...opts
    })
    app.use(resolve.urlPath(urlPath), serveFn)
  }
})

const jsRE = /\.js$/
const cssRE = /\.css$/
const woffRE = /\.woff$/
const woff2RE = /\.woff2$/

export const renderPreloadTag = defineSsrRenderPreloadTag((file) => {
  if (jsRE.test(file)) return `<link rel="modulepreload" href="${file}" crossorigin>`
  if (cssRE.test(file)) return `<link rel="stylesheet" href="${file}" crossorigin>`
  if (woffRE.test(file)) return `<link rel="preload" href="${file}" as="font" type="font/woff" crossorigin>`
  if (woff2RE.test(file)) return `<link rel="preload" href="${file}" as="font" type="font/woff2" crossorigin>`
  return ''
})
