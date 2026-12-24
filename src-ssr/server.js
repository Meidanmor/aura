/**
 * More info about this file:
 * https://v2.quasar.dev/quasar-cli-vite/developing-ssr/ssr-webserver
 *
 * Runs in Node context.
 */

/**
 * Make sure to yarn add / npm install (in your project root)
 * anything you import here (except for express and compression).
 */
import express from 'express'
import compression from 'compression'
import { createProxyMiddleware } from 'http-proxy-middleware'
import { siteContentMiddleware } from './site-content.js'
import { comingSoonMiddleware } from './coming-soon.js'
import { payReturnMiddleware } from './pay-return.js'
import { codeTestMiddleware } from './custom-code.js'
import { uploadsHandler, BACKEND_USER_AGENT, SPOOFABLE_IP_HEADERS, clientIp } from './uploads.js'
import { apiCacheMiddleware } from './api-cache.js'
// The backend: one per deployment, or each request's demo in the demos build (src-ssr/backend.js).
import { PER_REQUEST, backendUrl, proxySecret } from './backend.js'
import { siteReadyMiddleware } from './shared-build.js'
import {
  defineSsrCreate,
  defineSsrListen,
  defineSsrClose,
  defineSsrServeStaticContent,
  defineSsrRenderPreloadTag
} from '#q-app/wrappers'

/**
 * Create your webserver and return its instance.
 * If needed, prepare your webserver to receive
 * connect-like middlewares.
 *
 * Can be async: defineSsrCreate(async ({ ... }) => { ... })
 */

// wc-ajax actions the storefront calls through the proxy (pathname "/").
const WC_AJAX_ACTIONS = ['wc_stripe_verify_intent']

export const create = defineSsrCreate(({ folders }) => {
  const app = express()
  app.disable('x-powered-by')

  if (process.env.PROD) {
    app.use(compression())
  }

  storeMiddlewares(app, { folders })
  // One build for every store: no store files of its own to fall back to (shared-build.js).
  if (process.env.QWOO_SHARED) app.use(siteReadyMiddleware())
  return app
})

/**
 * Everything a store's storefront answers before the static files and the page render. The demos
 * build (src-ssr/demos/server.js) puts its "which demo is this" step first, then calls this.
 */
export function storeMiddlewares(app, { folders } = {}) {
  // The store's published files, read while running (before the built-in
  // static files, which they replace). See site-content.js.
  app.use(siteContentMiddleware({ publicDir: folders?.public || '' }))
  // A payment page inside the checkout (Cardcom) hands the window back here (pay-return.js).
  app.use(payReturnMiddleware())
  // A hidden store: pages answer "Coming soon", except for its preview link.
  app.use(comingSoonMiddleware())
  // The owner's private link for custom code in Testing (custom-code.js).
  app.use(codeTestMiddleware())

  // server-only env var, no VITE_ prefix (src-ssr/backend.js). The demos build: each request's own.
  const backendTarget = backendUrl()

  if (backendTarget || PER_REQUEST) {
    const secret = proxySecret()

    // Without this, every proxied request to a protected route (wc/store,
    // qwoo) silently goes out with no X-Proxy-Secret header (or the literal
    // string "undefined") and gets rejected by the backend — which looks
    // like a mysterious outage rather than the misconfiguration it is.
    // Fail at startup instead, where it's obvious what's wrong.
    if (!secret) {
      throw new Error(
        'PROXY_SHARED_SECRET is not set but WP_BACKEND_URL is configured. ' +
        'Set PROXY_SHARED_SECRET (copied from Technical Settings → CORS & Frontend Domain ' +
        'in the qwoo-core plugin) before starting the server.'
      )
    }

    app.use(uploadsHandler(PER_REQUEST ? backendUrl : backendTarget))
    // The store's public answers (products, SEO, blog…), kept until something changes (api-cache.js).
    app.use(apiCacheMiddleware())

    app.use(createProxyMiddleware({
      // The demos build: a placeholder target, the request's demo backend comes from router().
      target: backendTarget || 'http://127.0.0.1',
      ...(PER_REQUEST ? { router: () => backendUrl() } : {}),
      changeOrigin: true,
      secure: true,
      // Only what the storefront calls: the REST API, and Stripe's card check after 3-D Secure
      // (src/payments/adapters/stripe.js). No wp-admin, no other wc-ajax actions.
      pathFilter: (pathname, req) => {
        return (
            pathname === '/wp-json' || pathname.startsWith('/wp-json/') ||
            (pathname === '/' && WC_AJAX_ACTIONS.includes(req.query['wc-ajax']))
        )
      },
      cookieDomainRewrite: PER_REQUEST ? { '*': '' } : {
        [new URL(backendTarget).hostname]: ''
      },
      on: {
        proxyReq: (proxyReq, req) => {
          proxyReq.setHeader('X-Proxy-Secret', secret)
          proxyReq.setHeader('User-Agent', BACKEND_USER_AGENT) // see uploads.js
          // The shopper's real address for the store's rate limits; never one the browser wrote.
          for (const name of SPOOFABLE_IP_HEADERS) proxyReq.removeHeader(name)
          const ip = clientIp(req)
          if (ip) proxyReq.setHeader('X-Qwoo-Client-IP', ip)
          // The shopper's own browser name, for the store (orders, trackers):
          // it puts it back only on requests carrying the proxy secret. A page
          // render's own calls already carry the visitor's (render.js).
          const clientUa = req.headers['x-qwoo-client-ua'] || req.headers['user-agent']
          if (clientUa) proxyReq.setHeader('X-Qwoo-Client-UA', String(clientUa).slice(0, 512))
          else proxyReq.removeHeader('X-Qwoo-Client-UA')
          // This storefront serves the uploads folder (below): the store's
          // answers then give photo addresses on this domain.
          if (req.url?.startsWith('/wp-json')) proxyReq.setHeader('X-Qwoo-Uploads', '1')
        },
        // Hosts like Hostinger stamp every response with a week-long public
        // cache (Cache-Control: public, max-age=604800) — REST answers
        // included, errors too — so browsers kept serving old products.
        // API answers must always be asked for again.
        proxyRes: (proxyRes, req) => {
          // An answer that isn't JSON (an HTML page, an SVG…) can't run as this store's page:
          // no type guessing, and sandboxed unless the store sent its own policy.
          if (!/^application\/(?:[\w.+-]*\+)?json\b/i.test(String(proxyRes.headers['content-type'] || ''))) {
            proxyRes.headers['x-content-type-options'] = 'nosniff'
            if (!proxyRes.headers['content-security-policy']) proxyRes.headers['content-security-policy'] = 'sandbox'
          }
          if (!req.url?.startsWith('/wp-json')) return
          proxyRes.headers['cache-control'] = 'private, no-cache, max-age=0'
          delete proxyRes.headers['expires']
        }
      }
    }))
  }
}
/**
 * You need to make the server listen to the indicated port
 * and return the listening instance or whatever you need to
 * close the server with.
 *
 * The "listenResult" param for the "close()" definition below
 * is what you return here.
 *
 * For production, you can instead export your
 * handler for serverless use or whatever else fits your needs.
 *
 * Can be async: defineSsrListen(async ({ app, devHttpsApp, port }) => { ... })
 */
export const listen = defineSsrListen(async ({ app, devHttpsApp, port }) => {
  if (process.env.PROD) {
    // Vercel serverless: no port to listen on — export the app itself,
    // since Express apps are valid (req, res) => {} handlers.
    return { app }
  }

  // Local dev: behave exactly as before
  const server = devHttpsApp || app
  return server.listen(port, () => {})
})

/**
 * Should close the server and free up any resources.
 * Will be used on development only when the server needs
 * to be rebooted.
 *
 * Should you need the result of the "listen()" call above,
 * you can use the "listenResult" param.
 *
 * Can be async: defineSsrClose(async ({ listenResult }) => { ... })
 */
export const close = defineSsrClose(({ listenResult }) => {
  return listenResult.close()
})

// "assets/IndexPage-C3Q_Mkj-.js": Vite's hashed build files.
const hashedRE = /[\\/]assets[\\/][^\\/]+-[\w-]{8}\.(js|css|woff2?|png|jpe?g|svg|webp)$/

const maxAge = process.env.DEV
  ? 0
  : 1000 * 60 * 60 * 24 * 30

/**
 * Should return a function that will be used to configure the webserver
 * to serve static content at "urlPath" from "pathToServe" folder/file.
 *
 * Notice resolve.urlPath(urlPath) and resolve.public(pathToServe) usages.
 *
 * Can be async: defineSsrServeStaticContent(async ({ app, resolve }) => {
 * Can return an async function: return async ({ urlPath = '/', pathToServe = '.', opts = {} }) => {
 */
export const serveStaticContent = defineSsrServeStaticContent(({ app, resolve }) => {
  return ({ urlPath = '/', pathToServe = '.', opts = {} }) => {
    const serveFn = express.static(resolve.public(pathToServe), {
      maxAge,
      // Build files carry a hash in their name (a change is a new file): keep them for good.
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
const gifRE = /\.gif$/
const jpgRE = /\.jpe?g$/
const pngRE = /\.png$/

/**
 * Should return a String with HTML output
 * (if any) for preloading indicated file
 */
export const renderPreloadTag = defineSsrRenderPreloadTag((file/* , { ssrContext } */) => {
  if (jsRE.test(file) === true) {
    return `<link rel="modulepreload" href="${file}" crossorigin>`
  }

  if (cssRE.test(file) === true) {
    return `<link rel="stylesheet" href="${file}" crossorigin>`
  }

  if (woffRE.test(file) === true) {
    return `<link rel="preload" href="${file}" as="font" type="font/woff" crossorigin>`
  }

  if (woff2RE.test(file) === true) {
    return `<link rel="preload" href="${file}" as="font" type="font/woff2" crossorigin>`
  }

  if (gifRE.test(file) === true) {
    return `<link rel="preload" href="${file}" as="image" type="image/gif" crossorigin>`
  }

  if (jpgRE.test(file) === true) {
    return `<link rel="preload" href="${file}" as="image" type="image/jpeg" crossorigin>`
  }

  if (pngRE.test(file) === true) {
    return `<link rel="preload" href="${file}" as="image" type="image/png" crossorigin>`
  }

  return ''
})