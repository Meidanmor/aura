/**
 * One build for every store (QWOO_SHARED=1; the platform copies it to each store's Vercel project). Nothing of
 * any store is inside it: a store's content comes from its backend while it runs, and qwoo-backup.json, which the
 * platform adds to that store's copy, stands in while the backend can't be reached (site-content.js).
 * With neither, a page answers "try again in a minute", never another look.
 */
import { langOf, sendPage } from './demos/pages.js'

/** Files and API calls: only page addresses get the small page. */
const NOT_PAGE_RE = /^\/(assets|wp-json|wp-admin|wp-content|_quasar|js|css|fonts|icons|__site|__pay-return)(\/|$)|\.[a-z0-9]{2,5}$/i
/** The store's published files and the app file: the build has none of its own. */
const CONTENT_RE = /^\/((config|data|sections|homepage-hero|branding|brand-fonts|icons)\/|favicon\.ico$|manifest\.json$)/

export function siteReadyMiddleware() {
  return (req, res, next) => {
    if (globalThis.__QWOO_SITE || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
    if (CONTENT_RE.test(req.path)) {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
      return res.status(503).end()
    }
    if (NOT_PAGE_RE.test(req.path)) return next()
    return sendPage(req, res, 503, 'error', { lang: langOf(req), by: false })
  }
}
