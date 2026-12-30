/**
 * Openly Bookings: each business's published site (header, footer, branding, pages), read while the
 * app runs, like a store's (src-ssr/site-content.js, which this replaces in the bookings build: the same
 * exports, so render.js, api-cache.js and custom-code.js work unchanged).
 *
 * The difference: many businesses share this server. Each one's live version is kept in its own entry
 * (by its slug), filled from the platform's bk/site routes (plans/bookings-api.md, endpoint 2):
 *   GET bk/site                  { version }                   which version is live
 *   GET bk/site/m/{version}      { version, json, files }      a version (the store's manifest shape)
 *   GET bk/site/f/{sha}.{ext}    the bytes of a file in it
 * Which version is live is checked at most every CHECK_MS, and only when a page of that business is
 * asked for (so only for businesses with visitors right now). The request's business and site are in
 * the request's store (tenant.js); nothing about one business is kept in module-wide variables that
 * another business's request could read.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { slimConfig } from '../../src/utils/slim-config.js'
import { earlierState, sharedState } from '../shared-state.js'
import { allLangs } from '../../src/i18n/lang.js'
import { bkFetch, bkJson } from './platform.js'
import { BOOKINGS_SHOP, here, mediaPath } from './tenant.js'
import { iconTagMatches } from '../icon-tag.js'

const CHECK_MS = 3000
// The platform answers bk/site from WordPress (~0.3–1 s), not a plain file like a store: a page waits a little longer for a
// due check, so a reload right after a publish shows it. After a quiet spell (no check for STALE_MS) it waits longer still.
const CHECK_WAIT_MS = 1500
const STALE_MS = 60000
const STALE_WAIT_MS = 4000
const NOT_YET_MS = 10000
const FAILED_MS = 30000
const FORGET_MS = 30 * 60000 // a business with no visitors for this long is dropped from memory
const MAX_SITES = 300
const VERSION_RE = /^[a-f0-9]{20,40}$/

/** The published files' folders (the same list as a store's), plus the app icons. */
const CONTENT_RE = /^(config|data|sections|homepage-hero|branding|brand-fonts|icons)\/[^?#]+$|^favicon\.ico$/
const STABLE_RE = /^(sections|branding|homepage-hero)\/\d+-[^/]+$|^brand-fonts\/[a-z0-9.-]+-[a-f0-9]{10}\.woff2$/

const TYPES = {
  json: 'application/json; charset=utf-8', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  avif: 'image/avif', gif: 'image/gif', svg: 'image/svg+xml', ico: 'image/x-icon', mp4: 'video/mp4', webm: 'video/webm',
  txt: 'text/plain; charset=utf-8', xml: 'application/xml; charset=utf-8', woff2: 'font/woff2',
}

/* ---------------- one entry per business ---------------- */

const sites = new Map() // slug -> { pointer, site, raw, checkedAt, nextCheck, checking, seen }

function entryFor(slug) {
  let e = sites.get(slug)
  if (!e) {
    e = { pointer: null, site: null, raw: null, checkedAt: 0, nextCheck: 0, checking: null, seen: 0 }
    sites.set(slug, e)
    // Businesses nobody visited for a while, then the oldest, leave memory.
    const now = Date.now()
    for (const [k, v] of sites) if (now - v.seen > FORGET_MS && k !== slug) sites.delete(k)
    while (sites.size > MAX_SITES) sites.delete(sites.keys().next().value)
  }
  e.seen = Date.now()
  return e
}

const asPointer = (data) => ({
  version: VERSION_RE.test(data?.version || '') ? data.version : null,
  a11y: a11yOf(data?.a11y),
  floating: floatingOf(data?.floating),
})

/**
 * The booking page (Store builder → Booking page): a config of sections is the whole page. src/utils/shop-templates.js
 * uses a config as it is only with `template: 1`; without it the built-in page was drawn and the business's block
 * settings (store_label…) were lost. Marked here, in the version itself (the service worker saves the same copy).
 */
function markTemplates(m) {
  if (!m?.json || typeof m.json !== 'object') return m
  const json = { ...m.json }
  for (const key of Object.keys(json)) {
    const c = json[key]
    if (/^config\/(?:[a-z]{2,3}\/)?booking\.json$/.test(key) && c && typeof c === 'object' && !c.template && Array.isArray(c.sections) && c.sections.length && !c.sections.some((x) => x?.location)) {
      json[key] = { ...c, template: 1 }
    }
  }
  return { ...m, json }
}

function build(data, p) {
  const json = data.json && typeof data.json === 'object' ? { ...data.json } : {}
  for (const key of Object.keys(json)) if (key.startsWith('config/')) json[key] = slimConfig(json[key])
  const files = {}
  for (const [path, f] of Object.entries(data.files && typeof data.files === 'object' ? data.files : {})) {
    if (f && /^[a-f0-9]{20,64}$/.test(f.sha || '') && /^[a-z0-9]{2,5}$/.test(f.ext || '')) files[path] = { sha: f.sha, ext: f.ext }
  }
  // A config file the manifest lists in `json` only is served from there.
  for (const key of Object.keys(json)) if (!files[key]) files[key] = { sha: createHash('sha1').update(JSON.stringify(json[key])).digest('hex'), ext: 'json' }
  const pwa = json['config/pwa.json'] || {}
  const languages = json['config/languages.json']
  return {
    version: p.version,
    json,
    files,
    languages: languages && typeof languages === 'object' ? languages : null,
    name: String(pwa.name || ''),
    description: String(pwa.description || ''),
  }
}

async function refresh(e, host) {
  if (!e.checking) {
    let wait = CHECK_MS
    e.checking = (async () => {
      const { status, data } = await bkJson('site', host)
      if (status !== 200) throw new Error(`bk/site answered ${status}`)
      const p = asPointer(data)
      if (p.version && p.version !== e.site?.version) {
        const res = await bkFetch(`site/m/${p.version}`, host, { timeout: 8000 })
        if (!res.ok) throw new Error(`bk/site/m answered ${res.status}`)
        const m = markTemplates(JSON.parse(Buffer.from(await res.arrayBuffer()).toString('utf-8')))
        if (m?.version !== p.version) throw new Error('the platform sent another version')
        e.site = build(m, p)
        e.raw = Buffer.from(JSON.stringify(m))
      }
      if (!p.version) {
        e.site = null
        e.raw = null
        wait = NOT_YET_MS
      }
      e.pointer = p
    })()
      .catch((err) => {
        wait = FAILED_MS
        console.error('[bk] checking the published version failed for', host, err?.message || err)
      })
      .finally(() => {
        e.checkedAt = Date.now()
        e.nextCheck = e.checkedAt + wait
        e.checking = null
      })
  }
  return e.checking
}

/**
 * The request's business's live site, as the store's code reads it on the server
 * (globalThis.__QWOO_SITE: { version, json, files, languages, name, description }), with the business's
 * own details on top (front, contact, install), or null (nothing published yet). Only the first request
 * for a business waits for the platform; later ones wait at most CHECK_WAIT_MS for a due check.
 */
export async function currentSite() {
  const ctx = here()
  const t = ctx?.tenant
  if (!t) return null
  const e = entryFor(t.slug)
  if (!e.checkedAt) await refresh(e, t.host)
  else if (Date.now() > e.nextCheck) {
    const ms = Date.now() - e.checkedAt > STALE_MS ? STALE_WAIT_MS : CHECK_WAIT_MS
    await Promise.race([refresh(e, t.host), new Promise((resolve) => setTimeout(resolve, ms))])
  }
  if (!e.site) return null
  const app = t.app || {}
  const icons = app.icons || []
  return {
    ...e.site,
    languages: e.site.languages || { main: t.lang, extra: t.langs.filter((c) => c !== t.lang), prefixes: {} },
    name: e.site.name || t.name,
    files: { ...iconFiles(icons), ...e.site.files },
    // Openly Bookings only: the business's main address, its contact details and whether it can be installed.
    front: t.front,
    contact: { phone: t.contact.phone, whatsapp: t.contact.whatsapp },
    install: !!app.installs && hasIcon(icons),
    a11y: e.pointer?.a11y || { on: true },
    floating: e.pointer?.floating || null,
    bk: true,
  }
}

const hasIcon = (icons) => icons.some((i) => /\b(192|512)x/.test(i.sizes))

/**
 * The business's app icon as the files the page head links (render.js siteHead: favicon, apple-touch-icon),
 * served from its media (bk/media). Files the version itself has win.
 */
function iconFiles(icons) {
  if (!icons.length) return {}
  const size = (i) => Number(String(i.sizes).split('x')[0]) || 0
  const sorted = [...icons].sort((a, b) => size(a) - size(b))
  const pick = (want) => sorted.find((i) => size(i) >= want) || sorted[sorted.length - 1]
  const file = (i) => ({ media: i.src.replace('/__media/', ''), ext: i.type === 'image/webp' ? 'webp' : i.type === 'image/svg+xml' ? 'svg' : 'png' })
  return {
    'icons/favicon-32x32.png': file(pick(32)),
    'icons/apple-touch-icon.png': file(pick(180)),
    // The install card's picture (src/components/app/InstallAsk.vue, InstallGuide.vue).
    'icons/icon-128x128.png': file(pick(128)),
  }
}

/* ---------------- what render.js and the others ask (same names as the store's) ---------------- */

/** No tracking or custom code on booking sites yet (custom-code.js). */
export const siteCode = () => null
/** api-cache.js keeps nothing (there's no store API here). */
export const contentTag = () => null
export const sharedAnswers = () => true
/** A template's demo business: the dashboard origin that may frame it (the setup screen's preview), else ''. */
export const siteGallery = () => here()?.tenant?.gallery || ''

export function siteVisibility() {
  const t = here()?.tenant
  return t ? { hidden: !!t.hidden, suspended: false, preview: t.preview || '', name: t.name, lang: t.lang, noindex: !!t.noindex } : null
}

/** The page's view of the live site, for the browser (window.__QWOO_SITE__). */
export function clientSite(s) {
  return s
    ? {
        version: s.version, languages: s.languages, name: s.name, description: s.description, badge: false, shop: BOOKINGS_SHOP, product_start: null, webp: false,
        a11y: s.a11y || { on: true }, floating: s.floating || null, app_icon: s.install, install: s.install, front: s.front, contact: s.contact, bk: true,
      }
    : null
}

/** This site's own address for a request. */
export function originOf(req) {
  const proto = String(req.headers['x-forwarded-proto'] || (process.env.QWOO_DEV_HTTP ? 'http' : 'https')).split(',')[0].trim()
  const host = String((process.env.VERCEL && req.headers['x-forwarded-host']) || req.headers.host || '').split(',')[0].trim()
  return host ? `${proto}://${host}` : ''
}

/* ---------------- serving the files ---------------- */

// Files fetched from the platform, by business and content (they never change).
const bytesCache = new Map()
let bytesCached = 0
const BYTES_LIMIT = 32 * 1024 * 1024

async function fileBytes(slug, host, file) {
  const key = `${slug}/${file.sha}.${file.ext}`
  const hit = bytesCache.get(key)
  if (hit) {
    bytesCache.delete(key)
    bytesCache.set(key, hit)
    return hit
  }
  const res = await bkFetch(`site/f/${file.sha}.${file.ext}`, host, { timeout: 15000, headers: { accept: '*/*' } })
  if (!res.ok) throw new Error(`the platform answered ${res.status} for ${file.sha}.${file.ext}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length < BYTES_LIMIT / 4) {
    bytesCache.set(key, bytes)
    bytesCached += bytes.length
    for (const [k, v] of bytesCache) {
      if (bytesCached <= BYTES_LIMIT) break
      bytesCache.delete(k)
      bytesCached -= v.length
    }
  }
  return bytes
}

function fileHeaders(res, rel, ext) {
  res.setHeader('Content-Type', TYPES[ext] || 'application/octet-stream')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (ext === 'svg') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox")
  if (ext === 'woff2') res.setHeader('Access-Control-Allow-Origin', '*')
  if (STABLE_RE.test(rel)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    res.setHeader('Vercel-CDN-Cache-Control', 'max-age=31536000, immutable')
  } else if (ext === 'json') {
    res.setHeader('Cache-Control', 'no-cache')
  } else {
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
    res.setHeader('Vercel-CDN-Cache-Control', 'max-age=60, stale-while-revalidate=86400')
  }
}

async function serveFile(req, res, s, rel, file) {
  const t = here().tenant
  // An icon asked for with its content tag (?v=, the page head's links) can be kept for good.
  if (file.media) return serveMedia(req, res, file.media, { icon: !iconTagMatches(req, file) })
  const ext = String(file.ext || 'bin')
  const etag = `"${file.sha}"`
  fileHeaders(res, rel, ext)
  res.setHeader('ETag', etag)
  if (req.headers['if-none-match'] === etag) return res.status(304).end()
  let body
  if (Object.prototype.hasOwnProperty.call(s.json, rel)) {
    body = Buffer.from(JSON.stringify(s.json[rel]))
  } else {
    try {
      body = await fileBytes(t.slug, t.host, file)
    } catch (err) {
      console.error('[bk]', err?.message || err)
      res.setHeader('Cache-Control', 'no-store')
      res.removeHeader('Vercel-CDN-Cache-Control')
      return res.status(502).end()
    }
  }
  res.setHeader('Content-Length', body.length)
  return req.method === 'HEAD' ? res.end() : res.end(body)
}

const MEDIA_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', svg: 'image/svg+xml', ico: 'image/x-icon', mp4: 'video/mp4', webm: 'video/webm', woff2: 'font/woff2' }

/**
 * /__media/{file}: the business's pictures (phase 1: its logo, app icon and hero) from the platform
 * (bk/media/{file}). A replaced picture gets a new name, so a found one is kept for a year.
 */
export async function serveMedia(req, res, file, { icon = false } = {}) {
  const t = here()?.tenant
  const ext = (String(file).match(/\.([a-z0-9]{2,5})$/i)?.[1] || '').toLowerCase()
  if (!t || !mediaPath(`/__media/${file}`) || !MEDIA_TYPES[ext]) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(404).end()
  }
  let upstream
  try {
    upstream = await bkFetch(`media/${encodeURIComponent(file)}`, t.host, { timeout: 15000, headers: { accept: '*/*' } })
  } catch (err) {
    console.error('[bk] media', file, err?.message || err)
    upstream = null
  }
  if (!upstream?.ok) {
    res.setHeader('Cache-Control', upstream?.status === 404 ? 'public, max-age=60' : 'no-store')
    return res.status(upstream?.status === 404 ? 404 : 502).end()
  }
  const body = Buffer.from(await upstream.arrayBuffer())
  res.setHeader('Content-Type', MEDIA_TYPES[ext])
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (ext === 'svg') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox")
  if (ext === 'woff2') res.setHeader('Access-Control-Allow-Origin', '*')
  // An icon behind a fixed name (/icons/…, a favicon) can change; a /__media/ name never does.
  if (icon) {
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
    res.setHeader('Vercel-CDN-Cache-Control', 'max-age=60, stale-while-revalidate=86400')
  } else {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    res.setHeader('Vercel-CDN-Cache-Control', 'max-age=31536000, immutable')
  }
  res.setHeader('Content-Length', body.length)
  return req.method === 'HEAD' ? res.end() : res.end(body)
}

/* The installable app's manifest: the built one with the business's name, colours and icons. */
let builtManifest = null
function webManifest(t, publicDir) {
  if (!builtManifest) {
    try {
      builtManifest = JSON.parse(readFileSync(join(publicDir, 'manifest.json'), 'utf-8'))
    } catch {
      builtManifest = { display: 'standalone', icons: [] }
    }
  }
  const app = t.app
  const name = app.name || t.name || 'Bookings'
  const out = {
    ...builtManifest,
    id: '/',
    start_url: '/',
    scope: '/',
    name,
    short_name: app.short_name || name.slice(0, 30),
    description: '',
    lang: t.lang,
    dir: t.dir,
    icons: app.icons,
  }
  if (app.theme_color) out.theme_color = app.theme_color
  if (app.background_color) out.background_color = app.background_color
  // Installs off, or no icon to install with: a plain website to browsers (no install offers).
  if (!app.installs || !hasIcon(app.icons)) {
    out.display = 'browser'
    delete out.display_override
  }
  return out
}

/**
 * Express middleware (after tenant.js put the business in the request's store, before the static
 * files): /__site/* for the browser and the CDN, the published content paths, the app icons and
 * /manifest.json. Every other request continues with the business's site in the request's store
 * (globalThis.__QWOO_SITE for the render).
 */
export function siteContentMiddleware({ publicDir }) {
  return async (req, res, next) => {
    const ctx = here()
    const t = ctx?.tenant
    if (!t || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
    const e = entryFor(t.slug)

    try {
      if (req.path === '/__site/current') {
        await refresh(e, t.host)
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Vercel-CDN-Cache-Control', 'max-age=2')
        return res.json({ version: e.pointer?.version || null })
      }
      const m = req.path.match(/^\/__site\/m\/([a-f0-9]{20,40})$/)
      if (m) {
        let body = e.site?.version === m[1] ? e.raw : null
        if (!body) {
          const upstream = await bkFetch(`site/m/${m[1]}`, t.host, { timeout: 8000 })
          body = upstream.ok ? Buffer.from(await upstream.arrayBuffer()) : null
        }
        if (!body) {
          res.setHeader('Cache-Control', 'no-store')
          return res.status(404).end()
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        res.setHeader('Vercel-CDN-Cache-Control', 'max-age=31536000, immutable')
        return res.end(body)
      }
    } catch (err) {
      console.error('[bk]', err?.message || err)
      res.setHeader('Cache-Control', 'no-store')
      return res.status(502).end()
    }

    if (req.path === '/manifest.json') {
      const json = JSON.stringify(webManifest(t, publicDir))
      const tag = `"${createHash('sha1').update(json).digest('hex').slice(0, 20)}"`
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8')
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
      res.setHeader('ETag', tag)
      if (req.headers['if-none-match'] === tag) return res.status(304).end()
      return res.end(json)
    }

    const s = await currentSite()
    ctx.site = s

    const shared = req.path.match(/^\/__site\/s\/([a-f0-9]{20,40})\/([a-z]{2,3}(?:-[A-Za-z]{2,4})?)\.js$/)
    if (shared) {
      const state = s && allLangs().includes(shared[2]) ? (shared[1] === s.version ? sharedState(s, shared[2]) : earlierState(shared[1], shared[2])) : null
      if (!state) {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
        return res.status(404).end()
      }
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      res.setHeader('Vercel-CDN-Cache-Control', 'max-age=31536000, immutable')
      return req.method === 'HEAD' ? res.end() : res.end(state.script)
    }

    let rel = ''
    try {
      rel = decodeURIComponent(req.path).replace(/^\/+/, '')
    } catch {
      return next()
    }
    // The published files: never the build's own sample files (public/config, icons…) for a business.
    if (CONTENT_RE.test(rel) || req.path.startsWith('/__site/')) {
      const file = s && !rel.includes('..') ? s.files[rel] : null
      if (!file) {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
        return res.status(404).end()
      }
      return serveFile(req, res, s, rel, file)
    }
    return next()
  }
}

/* ---------------- Settings → Accessibility, Floating buttons (as a store's: site-content.js) ---------------- */

const A11Y_FEATURES = ['size', 'spacing', 'font', 'align', 'contrast', 'gray', 'links', 'headings', 'motion', 'cursor', 'reading', 'map', 'profiles']
function a11yOf(v) {
  if (!v || typeof v !== 'object') return { on: true }
  const c = v.contact && typeof v.contact === 'object' ? v.contact : {}
  const str = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '')
  return {
    on: v.on !== false,
    place: ['start', 'end'].includes(v.place) ? v.place : 'auto',
    color: /^#[0-9a-f]{6}$/i.test(v.color || '') ? v.color : '',
    size: v.size === 's' ? 's' : 'm',
    phone: v.phone === 'hide' ? 'hide' : 'show',
    off: Array.isArray(v.off) ? v.off.filter((f) => A11Y_FEATURES.includes(f)) : [],
    contact: { name: str(c.name, 100), phone: str(c.phone, 40), email: str(c.email, 190) },
  }
}

function floatingOf(v) {
  if (!v || typeof v !== 'object') return null
  const n = (x) => (Number.isFinite(+x) ? Math.round(+x) : undefined)
  const buttons = {}
  for (const id of ['contact', 'cookie', 'a11y', 'help']) {
    const b = v.buttons?.[id]
    if (b && typeof b === 'object') buttons[id] = { place: ['start', 'end', 'own'].includes(b.place) ? b.place : undefined, order: n(b.order), move: b.move === true, phone: b.phone !== false }
  }
  return { size: n(v.size), edge: n(v.edge), gap: n(v.gap), align: ['top', 'center', 'bottom'].includes(v.align) ? v.align : undefined, reset: n(v.reset) || 0, buttons }
}
