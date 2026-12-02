/**
 * Openly's demo stores, one storefront for all of them (the demos build's src-ssr/server.js, QWOO_APP=demos).
 *
 *   1. Which demo: the platform's list (tenant.js) by the request's host. An address no demo has: Openly's
 *      Not found page; no list from the platform yet: "try again".
 *   2. The rest of the request runs inside that demo's store: the store's own middlewares (src-ssr/server.js
 *      storeMiddlewares: its published files, Coming soon, the uploads, the kept API answers and the /wp-json
 *      proxy), each reading the demo's backend from src-ssr/backend.js.
 *   3. A demo whose published version can't be read gets "try again", never the build's sample store files.
 * Then the build's static files and the page render (middlewares/render.js), still inside the demo's store.
 */
import express from 'express'
import compression from 'compression'
import { storeMiddlewares } from '../server.js'
import { demoStore, demoFor } from './tenant.js'
import { hostOf } from './platform.js'
import { langOf, sendPage } from './pages.js'
import { defineSsrCreate } from '#q-app/wrappers'

// The rest is the store's own (listen, close, static files, preload tags).
export { listen, close, serveStaticContent, renderPreloadTag } from '../server.js'

/** Build files: the same for every demo, no demo needed. */
const SKIP_RE = /^\/(assets|_quasar|js|css|fonts)\/|^\/(sw|service-worker)\.js$|^\/workbox-[\w-]+\.js$/
/** The store's published files (site-content.js CONTENT_RE) and the app file: a demo's own, never the build's. */
const CONTENT_RE = /^\/((config|data|sections|homepage-hero|branding|brand-fonts|icons)\/|favicon\.ico$|manifest\.json$)/
/** Not a page: files and API calls. */
const NOT_PAGE_RE = /^\/(assets|wp-json|wp-admin|wp-content|_quasar|js|css|fonts|icons|__site|__pay-return)(\/|$)|\.[a-z0-9]{2,5}$/i

const jsonAnswer = (res, status, body) => {
  res.setHeader('Cache-Control', 'no-store')
  return res.status(status).json(body)
}

/** 1. The demo, then the rest of the request inside its store. */
function demoMiddleware() {
  return async (req, res, next) => {
    if (SKIP_RE.test(req.path)) return next()
    const api = req.path.startsWith('/wp-json')
    const host = hostOf(req)
    const found = host ? await demoFor(host) : { kind: 'unknown' }
    if (found.kind === 'unknown') {
      return api ? jsonAnswer(res, 404, { code: 'demo_unknown_host', message: 'Not found.' }) : sendPage(req, res, 404, 'unknown', { lang: langOf(req) })
    }
    if (found.kind !== 'ok') {
      return api ? jsonAnswer(res, 503, { code: 'demo_unavailable', message: 'Please try again in a minute.' }) : sendPage(req, res, 503, 'error', { lang: langOf(req) })
    }
    // The platform's switch checks that the address reaches this storefront (QP_Job_Demo_Switch).
    res.setHeader('X-Openly-App', 'demos')
    demoStore.run({ host, demo: found.demo, g: {} }, () => next())
  }
}

/** 3. No published version (the backend didn't answer): no page, and none of the build's sample files. */
function siteReadyMiddleware() {
  return (req, res, next) => {
    const ctx = demoStore.getStore()
    if (!ctx?.demo || ctx.g.__QWOO_SITE || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
    if (CONTENT_RE.test(req.path)) {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
      return res.status(503).end()
    }
    if (NOT_PAGE_RE.test(req.path)) return next()
    return sendPage(req, res, 503, 'error', { name: ctx.demo.name, lang: ctx.demo.lang })
  }
}

export const create = defineSsrCreate(({ folders }) => {
  const app = express()
  app.disable('x-powered-by')
  if (process.env.PROD) app.use(compression())

  app.use(demoMiddleware())
  storeMiddlewares(app, { folders })
  app.use(siteReadyMiddleware())
  return app
})
