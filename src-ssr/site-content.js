/**
 * The store's published files (configs, pages, section and branding images,
 * icons, the products backup), read while the storefront runs instead of
 * being built in. Publishing writes them on the store (qwoo-core's
 * Qwoo_Site_Content) and they're live within seconds: no build, no GitHub.
 *
 * How it stays fast:
 *   - The live version (all config files in one download) is kept in memory.
 *     Nothing waits for the store once a server instance has it.
 *   - Which version is live is checked at most every CHECK_MS (a request
 *     waits up to CHECK_WAIT_MS for it), through this site's own CDN
 *     (/__site/current, cached 2 seconds), so the store itself is asked about
 *     once per few seconds whatever the traffic.
 *   - A version (/__site/m/{version}) and images named by attachment
 *     (/branding/12-logo.png) never change: the CDN keeps them for a year.
 *
 * A store that hasn't published here yet (an older store plugin) answers
 * { version: null }: then nothing changes, and the files built into the
 * deployment are served as before.
 *
 * The store can't be reached and this server has no version yet: the backup the platform put in the store's copy of
 * the build (qwoo-backup.json, see backupSite), else the files built in.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHmac } from 'node:crypto'
import { slimConfig } from '../src/utils/slim-config.js'
import { BACKEND_USER_AGENT } from './uploads.js'
import { earlierState, sharedState } from './shared-state.js'
import { allLangs } from '../src/i18n/lang.js'
// The backend and its secret, read when needed (one store per deployment; per request in the demos build).
import { PER_REQUEST, backendUrl, proxySecret, tenantKey, fallbackName } from './backend.js'
import { iconHref, iconTagMatches } from './icon-tag.js'

/** Tells the store this storefront reads its published files (it switches publishing over). */
const STOREFRONT_VERSION = '2'
const CHECK_MS = 3000
/** With the store's pointer file (a plain file, a few ms): checked more often. */
const FILE_CHECK_MS = 1000
const CHECK_WAIT_MS = 500
/** No version yet (the starter look), or no check for this long: the check is waited for, up to STALE_WAIT_MS. */
const STALE_MS = 3 * 60000
const STALE_WAIT_MS = 4000
/** Even with the pointer file, the store itself is asked this often (in the background): see refresh(). */
const ROUTE_MS = 60000
const NOT_YET_MS = 10000
const FAILED_MS = 60000
const TIMEOUT_MS = 5000
const VERSION_RE = /^[a-f0-9]{20,40}$/

/** Folders and root files of the store's content (the same list as the store's). */
const CONTENT_RE = /^(config|data|sections|homepage-hero|branding|brand-fonts|icons)\/[^?#]+$|^favicon\.ico$/
/**
 * Named after their attachment ("12-logo.png") or their content (brand fonts,
 * "inter-latin-300-800-1a2b3c4d5e.woff2"): a new file is a new address.
 */
const STABLE_RE = /^(sections|branding|homepage-hero)\/\d+-[^/]+$|^brand-fonts\/[a-z0-9.-]+-[a-f0-9]{10}\.woff2$/
/** Requests that never need the published files. */
const SKIP_RE = /^\/(assets|wp-json|wp-admin|wp-content|_quasar|js|css|fonts)\/|^\/(sw|service-worker)\.js$/

const TYPES = {
  json: 'application/json; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  webm: 'video/webm',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  woff2: 'font/woff2',
}

/**
 * What this server knows about the store's live content. One set per store: the store build has one
 * (tenantKey() is always ''); the demos build one per demo, so nothing one demo published is ever served
 * for another.
 */
const fresh = () => ({
  pointer: null, // { version, manifest, files }; version null: nothing published on the store yet
  checkedAt: 0,
  nextCheck: 0,
  checking: null,
  routeAt: 0, // the last answer from the store itself (not its pointer file)
  routeChecking: null,
  fileFails: 0,
  fileOff: false, // the pointer file came through a CDN cache: never trusted again by this instance
  site: null, // the live version (see build())
  code: null, // tracking & custom code (custom-code.js): { stamp, … } from qwoo/v1/site/code
  backup: undefined, // { site, pointer } from the copy of the build, or null (see backupOf())
  uploads: undefined, // the backend's uploads address as a pattern (see uploadsRe())
})
const stores = new Map()
/** The request's store (the one store, in the store build). */
function T() {
  const key = tenantKey()
  let t = stores.get(key)
  if (!t) {
    t = fresh()
    stores.set(key, t)
  }
  return t
}

/* ---------------- the live version ---------------- */

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  return res.json()
}

const httpUrl = (value) => (typeof value === 'string' && /^https?:\/\//.test(value) ? value : '')

/** Which version is live, from the store itself. */
async function pointerFromStore() {
  const secret = proxySecret()
  const data = await getJson(`${backendUrl()}/wp-json/qwoo/v1/site`, {
    'x-proxy-secret': secret,
    'x-qwoo-storefront': STOREFRONT_VERSION,
    // Proves the version comes from this storefront (the store checks it with the same secret).
    'x-qwoo-storefront-sig': createHmac('sha256', secret).update('qwoo-storefront').digest('hex'),
  })
  return asPointer(data)
}

/** CDN cache states that mean the answer may be old (Hostinger's CDN on *.hostingersite.com backends). */
const CACHED_RE = /^(hit|stale|updating|revalidated)$/i

/**
 * Which version is live, from the store's pointer file (uploads/qwoo-site/current.json, written by
 * the store whenever it changes): a plain file, so no WordPress start-up (a few ms instead of a
 * few hundred). Its address comes from qwoo/v1/site.
 */
async function pointerFromFile(t, url) {
  const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store', headers: { 'user-agent': BACKEND_USER_AGENT }, signal: AbortSignal.timeout(2000) })
  if (!res.ok) throw new Error(`the pointer file answered ${res.status}`)
  if (CACHED_RE.test(res.headers.get('x-hcdn-cache-status') || '')) {
    t.fileOff = true
    throw new Error('the pointer file came from a CDN cache: asking the store instead')
  }
  return asPointer(await res.json(), url)
}

// The store's uploads address (https://<backend>/wp-content/uploads/): files picked from the media
// library (videos, files) keep it in the published designs, so shoppers loaded them from the backend
// (a third-party host to PageSpeed, no CDN). They go through this domain instead (server.js proxies
// /wp-content/uploads with a year at the CDN), like the store's API answers already do.
// A demo sub-site's backend has a folder (https://demos.<backend>/forme): its files are under that folder too.
function uploadsRe(t) {
  if (t.uploads !== undefined) return t.uploads
  try {
    const url = new URL(backendUrl())
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    t.uploads = new RegExp(`https?://${esc(url.host)}${esc(url.pathname.replace(/\/+$/, ''))}/wp-content/uploads/`, 'g')
  } catch { t.uploads = null }
  return t.uploads
}
function ownUploads(value, re) {
  if (!re) return value
  if (typeof value === 'string') return value.includes('/wp-content/uploads/') ? value.replace(re, '/wp-content/uploads/') : value
  if (Array.isArray(value)) return value.map((v) => ownUploads(v, re))
  if (value && typeof value === 'object') {
    const out = {}
    for (const k of Object.keys(value)) out[k] = ownUploads(value[k], re)
    return out
  }
  return value
}

function build(t, data, p) {
  const json = data.json && typeof data.json === 'object' ? { ...data.json } : {}
  // Store builder configs without their empty style fields (slim-config.js): smaller pages.
  for (const key of Object.keys(json)) if (key.startsWith('config/')) json[key] = slimConfig(json[key])
  const re = uploadsRe(t)
  for (const key of Object.keys(json)) if (key.startsWith('config/') && key !== 'config/pwa.json') json[key] = ownUploads(json[key], re)
  const pwa = json['config/pwa.json'] || {}
  const languages = json['config/languages.json']
  return {
    version: p.version,
    filesBase: p.files,
    files: data.files && typeof data.files === 'object' ? data.files : {},
    json,
    languages: languages && typeof languages === 'object' ? languages : null,
    // The app name, else its short name, else the demo's name (the demos build): page titles end with it.
    name: String(pwa.name || pwa.short_name || fallbackName() || ''),
    description: String(pwa.description || ''),
  }
}

const A11Y_FEATURES = ['size', 'spacing', 'font', 'align', 'contrast', 'gray', 'links', 'headings', 'motion', 'cursor', 'reading', 'map', 'profiles']
/** Settings → Accessibility, cleaned (on by default: a store that never saved it has the tool). */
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

/** Store builder → Floating buttons (src/utils/floating-dock.js checks each value again); null: the defaults. */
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

/** The store's shop switches, cleaned (only while one of them is off). */
function shopOf(v) {
  if (!v || typeof v !== 'object') return null
  const closed = {}
  for (const [lang, text] of Object.entries(v.closed && typeof v.closed === 'object' ? v.closed : {})) {
    if (/^[a-z]{2}$/.test(lang) && typeof text === 'string') closed[lang] = text.slice(0, 200)
  }
  return {
    sell: v.sell !== false,
    products: v.products === 'hide' ? 'hide' : 'catalog',
    addr: ['home', 'closed', 'notfound'].includes(v.addr) ? v.addr : 'home',
    accounts: v.accounts !== false,
    closed,
  }
}

const asPointer = (data, file = '') => ({
  version: VERSION_RE.test(data?.version || '') ? data.version : null,
  // The pointer file's address (qwoo/v1/site says it; older stores have none).
  file: httpUrl(data?.pointer) || httpUrl(data?.file) || file,
  // Changes when anything shoppers see changes (api-cache.js keeps the store's answers until then).
  stamp: /^[a-f0-9]{6,40}$/.test(data?.stamp || '') ? data.stamp : '',
  // false: product answers depend on the shopper (taxes by address), never shared between visitors.
  shared: data?.shared !== false,
  manifest: httpUrl(data?.manifest),
  files: httpUrl(data?.files),
  // Tracking & custom code changed when this does (a hash of its stamp).
  code: /^[a-f0-9]{8,40}$/.test(data?.code || '') ? data.code : '',
  // A hidden store ("Coming soon", see coming-soon.js): a hash of its preview key, never the key.
  ...(data?.hidden === true && /^[a-f0-9]{64}$/.test(data?.preview || '')
    ? { hidden: true, preview: data.preview, name: String(data.name || '').slice(0, 120), lang: data.lang === 'he' ? 'he' : 'en' }
    : {}),
  // The Free plan: "Made with Openly" in the footer (MadeWithBadge.vue).
  free: data?.free === true,
  // Sell online / Shopper accounts off (src/utils/shop-mode.js); null while both are on.
  shop: shopOf(data?.shop),
  // Marketing → Cashback on: its percent (Product Price block "You'll get ₪X back").
  // Subscription products on sale: the footer's "Cancel a subscription" link (Qwoo_Subscriptions::site_fields).
  subs: data?.subs === true,
  cashback: Number(data?.cashback?.percent) > 0 && Number(data.cashback.percent) <= 100 ? { percent: Number(data.cashback.percent) } : null,
  // Products → Product settings → Product options ('none' | 'first').
  product_start: ['none', 'first'].includes(data?.product_start) ? data.product_start : null,
  // Settings → General → Faster pictures: offer the store's WebP copies (src/utils/webp.js).
  webp: data?.webp === true,
  // Settings → Accessibility: the accessibility tool (A11yButton.vue).
  a11y: a11yOf(data?.a11y),
  // Store builder → Floating buttons: one layout for Contact, cookie, Accessibility and Help.
  floating: floatingOf(data?.floating),
  // Notifications → Settings → Home screen off: the app file offers no install (webManifest).
  app: data?.app !== false,
  // A template's demo store (qwoo-core Qwoo_Gallery_Demo): the platform's dashboard origin that may frame it.
  gallery: galleryOf(data?.gallery),
  // One of Openly's demo stores (qwoo-core Qwoo_Demo_Store): the checkout shows "This is a demo store · Build yours".
  demo: data?.demo && typeof data.demo === 'object' ? { build_url: /^https:\/\/[^\s"'<>]{4,300}$/.test(data.demo.build_url || '') ? data.demo.build_url : '' } : null,
  // Suspended by the platform: "This store is unavailable" for everyone (coming-soon.js).
  ...(data?.suspended === true
    ? { suspended: true, name: String(data.name || '').slice(0, 120), lang: data.lang === 'he' ? 'he' : 'en' }
    : {}),
})

/**
 * Through this site's CDN, else from the store. race: ask both at once and
 * take the first answer (a new server instance's first request waits for it).
 */
async function viaCdn(cdnUrl, storeCall, race) {
  if (!cdnUrl) return storeCall()
  const cdn = getJson(cdnUrl)
  if (race) return Promise.any([cdn, storeCall()])
  try {
    return await cdn
  } catch {
    return storeCall()
  }
}

async function loadVersion(t, p, origin, race) {
  const check = (data) => {
    if (data?.version !== p.version) throw new Error('the store sent another version')
    return data
  }
  const data = await viaCdn(
    origin ? `${origin}/__site/m/${p.version}` : '',
    async () => check(await getJson(p.manifest)),
    race,
  ).then(check)
  t.site = build(t, data, p)
}

/**
 * The version that was live when this copy of the build was made (QP_Storefront_Build::backup on the platform):
 * { backend, pointer: the answer of qwoo/v1/site, manifest: that version }. Only this store's own (its backend must
 * match). A store that was hidden or suspended then has none: "try again" shows instead of its pages.
 */
function backupOf(t) {
  if (t.backup !== undefined) return t.backup
  t.backup = null
  if (PER_REQUEST) return null
  try {
    const data = JSON.parse(readFileSync(join(process.cwd(), 'qwoo-backup.json'), 'utf-8'))
    const pointer = asPointer(data.pointer)
    if (String(data.backend || '').replace(/\/+$/, '') !== backendUrl()) throw new Error('it belongs to another store')
    if (pointer.version && data.manifest?.version === pointer.version && !pointer.hidden && !pointer.suspended) {
      t.backup = { site: { ...build(t, data.manifest, pointer), backup: true }, pointer }
    }
  } catch (err) {
    if (err?.code !== 'ENOENT') console.error('[site] the backup can\'t be used:', err?.message || err)
  }
  return t.backup
}

/** What pages are drawn with: the live pointer, else the backup's. */
const pointerOf = (t) => t.pointer || t.backup?.pointer || null

/** Makes a pointer the live one (its version and custom code loaded first). */
async function apply(t, p, origin, race) {
  if (p.version && p.version !== t.site?.version) await loadVersion(t, p, origin, race)
  if (p.code !== t.code?.hash) await loadCode(t, p.code)
  // A pointer file's answer lists no file address: keep the one the store gave.
  t.pointer = p.file || !t.pointer?.file ? p : { ...p, file: t.pointer.file }
}

/**
 * The store itself, once a minute, while the pointer file answers the frequent checks: its answer
 * is the truth (it rewrites a file that missed a change), and it keeps WordPress's own timed jobs
 * (scheduled sales and posts) running on a store whose pages all come from api-cache.js.
 * In the background: never holds a page.
 */
function routeCheck(t, origin) {
  if (t.routeChecking) return
  t.routeAt = Date.now()
  t.routeChecking = pointerFromStore()
    .then((p) => apply(t, p, origin, false))
    .catch((err) => console.error('[site] asking the store failed:', err?.message || err))
    .finally(() => { t.routeChecking = null })
}

function refresh(t, origin) {
  if (!t.checking) {
    const race = !t.checkedAt
    let wait = CHECK_MS
    t.checking = (async () => {
      let p = null
      if (t.pointer?.file && !t.fileOff) {
        try {
          p = await pointerFromFile(t, t.pointer.file)
          t.fileFails = 0
          wait = FILE_CHECK_MS
        } catch (err) {
          // Missing or slow: the store answers this time; after three in a row, for good.
          if (++t.fileFails >= 3) t.fileOff = true
          console.error('[site] reading the pointer file failed:', err?.message || err)
        }
        if (p && Date.now() - t.routeAt > ROUTE_MS) routeCheck(t, origin)
      }
      if (!p) {
        p = asPointer(await viaCdn(origin ? `${origin}/__site/current` : '', pointerFromStore, race))
        t.routeAt = Date.now()
      }
      await apply(t, p, origin, race)
      // Nothing published on the store yet: no need to ask as often.
      if (!p.version) wait = NOT_YET_MS
    })()
      .catch((err) => {
        // An older store plugin (no such route), or the store is down: ask again in a minute; sooner while this
        // server has nothing of the store yet (its pages come from the backup, or say "try again").
        wait = t.site ? FAILED_MS : NOT_YET_MS
        console.error('[site] checking the published version failed:', err?.message || err)
      })
      .finally(() => {
        t.checkedAt = Date.now()
        t.nextCheck = t.checkedAt + wait
        t.checking = null
      })
  }
  return t.checking
}

/**
 * The live version, or null (nothing published on the store: the built-in
 * files are used). Only the very first request of a server instance waits.
 */
export async function currentSite(origin = '') {
  if (!backendUrl()) return null
  const t = T()
  if (!t.checkedAt) await refresh(t, origin)
  // Due for a check: wait for it briefly (the pointer file, or a CDN hit), so a page right
  // after a publish or a change shows it; a slow answer finishes in the background.
  // This instance still holds the starter (nothing published when it last asked) or hasn't
  // asked for minutes: a first publish (or several) may have happened since, so wait longer
  // (a brand-new backend can be slow) rather than draw the old look once.
  else if (Date.now() > t.nextCheck) {
    const unsure = !(t.pointer?.version && t.site) || Date.now() - t.checkedAt > STALE_MS
    const ms = unsure ? STALE_WAIT_MS : CHECK_WAIT_MS
    await Promise.race([refresh(t, origin), new Promise((resolve) => setTimeout(resolve, ms))])
  }
  if (t.pointer?.version && t.site) return t.site
  // It answered "nothing published": no backup either.
  return t.pointer ? null : backupOf(t)?.site || null
}

/**
 * Tracking & custom code, straight from the store (never through the CDN:
 * it holds Testing code). Signed with the proxy secret, which the browser
 * never has (it can reach qwoo routes through the proxy, not sign them).
 */
async function loadCode(t, hash) {
  if (!hash) {
    t.code = null
    return
  }
  try {
    const secret = proxySecret()
    const data = await getJson(`${backendUrl()}/wp-json/qwoo/v1/site/code`, {
      'x-proxy-secret': secret,
      'x-qwoo-code-sig': createHmac('sha256', secret).update('qwoo-site-code').digest('hex'),
    })
    t.code = data && typeof data === 'object' ? { ...data, hash } : null
  } catch (err) {
    // Keep what we had (asked again on the next check).
    console.error('[site] loading the custom code failed:', err?.message || err)
  }
}

/** Tracking & custom code from the last check, or null (none set up, or an older store). */
export function siteCode() {
  return T().code
}

/**
 * What the store's public answers are valid for (api-cache.js): the live version and the content
 * stamp. null: an older store (no stamp), nothing is kept.
 */
export function contentTag() {
  const pointer = T().pointer
  return pointer?.stamp ? `${pointer.version || '-'}|${pointer.stamp}` : null
}

/** Whether product answers are the same for every shopper (see asPointer). */
export function sharedAnswers() {
  return T().pointer?.shared !== false
}

/** An https origin from the store's pointer, else ''. */
function galleryOf(value) {
  if (typeof value !== 'string' || !/^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(value)) return ''
  try { return new URL(value).origin } catch { return '' }
}

/**
 * The dashboard origin that may show this store in a frame because it is a template's demo (set live by
 * the platform, owner 2026-11-26: no build to turn it on or off), or '' (before the first check too).
 */
export function siteGallery() {
  return T().pointer?.gallery || ''
}

/** Whether the store is hidden or suspended, from the last check (null before the first one). */
export function siteVisibility() {
  const pointer = T().pointer
  return pointer ? { hidden: !!pointer.hidden, suspended: !!pointer.suspended, preview: pointer.preview || '', name: pointer.name || '', lang: pointer.lang || 'en' } : null
}

/** The page's view of the live version, for the browser (window.__QWOO_SITE__). */
export function clientSite(s) {
  const pointer = pointerOf(T())
  return s ? { version: s.version, languages: s.languages, name: s.name || fallbackName(), description: s.description, badge: !!pointer?.free, shop: pointer?.shop || null, product_start: pointer?.product_start || null, cashback: pointer?.cashback || null, subs: !!pointer?.subs, webp: !!pointer?.webp, a11y: pointer?.a11y || { on: true }, floating: pointer?.floating || null, app_icon: hasAppIcon(s), ...(pointer?.demo ? { demo: pointer.demo } : {}) } : null
}

/**
 * Whether the published files have an app icon browsers can install with (192 or 512 px, from
 * config/icons.json). Without one Chrome can't install the store, so the storefront asks no one to
 * add it to their home screen (src/services/install.js, 2026-11-20).
 */
function hasAppIcon(s) {
  const own = s.json['config/icons.json']?.icons
  if (!Array.isArray(own)) return false
  return own.some((icon) => !!s.files[String(icon?.src || '').replace(/^\//, '')] && /\b(192|512)x/.test(String(icon?.sizes || '')))
}

/* ---------------- serving the files ---------------- */

// Files already fetched from the store (by content: they never change).
const bytesCache = new Map()
let bytesCached = 0
const BYTES_LIMIT = 32 * 1024 * 1024

async function fileBytes(s, file) {
  const key = `${file.sha}.${file.ext}`
  const hit = bytesCache.get(key)
  if (hit) {
    bytesCache.delete(key)
    bytesCache.set(key, hit) // most recently used last
    return hit
  }
  const res = await fetch(`${s.filesBase}${key}`, { signal: AbortSignal.timeout(15000) })
  if (!res.ok) throw new Error(`the store answered ${res.status} for ${key}`)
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

function cacheHeaders(res, rel, ext, tagged = false) {
  // A name that changes with the file, or an icon asked for with its content tag (?v=, icon-tag.js).
  if (STABLE_RE.test(rel) || tagged) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    res.setHeader('Vercel-CDN-Cache-Control', 'max-age=31536000, immutable')
  } else if (ext === 'json') {
    // Always asked again (the answer is quick, from memory); the ETag saves the download.
    res.setHeader('Cache-Control', 'no-cache')
  } else {
    // Icons and the favicon keep their names when they change.
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
    res.setHeader('Vercel-CDN-Cache-Control', 'max-age=60, stale-while-revalidate=86400')
  }
}

async function serveFile(req, res, s, rel, file) {
  const ext = String(file.ext || 'bin')
  const etag = `"${file.sha}"`
  res.setHeader('Content-Type', TYPES[ext] || 'application/octet-stream')
  res.setHeader('ETag', etag)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  // An SVG opened on its own never runs anything (as an <img> nothing changes).
  if (ext === 'svg') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox")
  // Fonts are always fetched with CORS (the native app loads them from this address).
  if (ext === 'woff2') res.setHeader('Access-Control-Allow-Origin', '*')
  cacheHeaders(res, rel, ext, ext !== 'json' && iconTagMatches(req, file))

  if (req.headers['if-none-match'] === etag) return res.status(304).end()

  let body
  if (Object.prototype.hasOwnProperty.call(s.json, rel)) {
    body = Buffer.from(JSON.stringify(s.json[rel]))
  } else {
    try {
      body = await fileBytes(s, file)
    } catch (err) {
      console.error('[site]', err?.message || err)
      res.setHeader('Cache-Control', 'no-store')
      res.removeHeader('Vercel-CDN-Cache-Control')
      return res.status(502).end()
    }
  }
  res.setHeader('Content-Length', body.length)
  return req.method === 'HEAD' ? res.end() : res.end(body)
}

/* The installable app's manifest: the built one with the store's name, colours and icons. */
let builtManifest = null
function webManifest(pointer, s, publicDir) {
  if (!builtManifest) {
    try {
      builtManifest = JSON.parse(readFileSync(join(publicDir, 'manifest.json'), 'utf-8'))
    } catch {
      builtManifest = { display: 'standalone', icons: [] }
    }
  }
  const out = { ...builtManifest }
  for (const [key, value] of Object.entries(s.json['config/pwa.json'] || {})) {
    if (value !== undefined && value !== null && value !== '') out[key] = value
  }
  // No name in the store's app settings: its own name, never the build's sample one (the demos build
  // has no store of its own: every demo would be "QWoo App").
  const pwa = s.json['config/pwa.json'] || {}
  const storeName = String(s.name || fallbackName() || '').trim()
  if (storeName && !String(pwa.name || '').trim()) out.name = storeName
  if (storeName && !String(pwa.short_name || pwa.name || '').trim()) out.short_name = storeName.slice(0, 30)
  const fileOf = (src) => s.files[String(src || '').replace(/^\//, '').replace(/\?.*$/, '')]
  const own = s.json['config/icons.json']?.icons
  const icons = Array.isArray(own) && own.length ? own : builtManifest.icons || []
  // Each icon's address carries its content tag: a new icon is a new address (icon-tag.js).
  out.icons = icons
    .filter((icon) => fileOf(icon.src))
    .map((icon) => ({ ...icon, src: iconHref(`/${String(icon.src).replace(/^\//, '').replace(/\?.*$/, '')}`, fileOf(icon.src)) }))
  // The owner turned "add to home screen" off: a plain website to the browsers, so Chrome, Edge and
  // Samsung Internet stop offering to install it, and iPhones add a bookmark that opens in Safari.
  // The service worker and push on Android and computers don't need it.
  if (pointer && pointer.app === false) {
    out.display = 'browser'
    delete out.display_override
  }
  return out
}

/** This site's own address for a request (behind Vercel's edge: its forwarded host). */
export function originOf(req) {
  // QWOO_DEV_HTTP: the local test setup (qwoo-dev) serves the dev server on plain http.
  const proto = String(req.headers['x-forwarded-proto'] || (process.env.QWOO_DEV_HTTP ? 'http' : 'https')).split(',')[0].trim()
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim()
  return host ? `${proto}://${host}` : ''
}

/**
 * Express middleware (before the static files): /__site/* for the CDN, the
 * store's content paths, and /manifest.json. Every other request continues,
 * with the live version in globalThis.__QWOO_SITE for the page render
 * (config-loader.js, i18n, render.js).
 */
export function siteContentMiddleware({ publicDir }) {
  return async (req, res, next) => {
    if (!backendUrl() || (req.method !== 'GET' && req.method !== 'HEAD') || SKIP_RE.test(req.path)) return next()
    const t = T()

    try {
      // Which version is live: cached by the CDN for a few seconds.
      if (req.path === '/__site/current') {
        let p = null
        const file = t.pointer?.file
        if (file && !t.fileOff) p = await pointerFromFile(t, file).then((x) => ({ ...x, file })).catch(() => null)
        if (!p) p = await pointerFromStore()
        res.setHeader('Cache-Control', 'no-store')
        // Never an older answer than that (no stale-while-revalidate): a publish shows within seconds.
        res.setHeader('Vercel-CDN-Cache-Control', 'max-age=2')
        return res.json(p)
      }
      // A version never changes: cached for good.
      const m = req.path.match(/^\/__site\/m\/([a-f0-9]{20,40})$/)
      if (m) {
        if (!t.pointer?.manifest) await refresh(t, '')
        const pointer = t.pointer
        const url = pointer?.manifest ? pointer.manifest.replace(/[a-f0-9]{20,40}\.json$/, `${m[1]}.json`) : ''
        const upstream = url ? await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) }) : null
        if (!upstream?.ok) {
          res.setHeader('Cache-Control', 'no-store')
          return res.status(404).end()
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        res.setHeader('Vercel-CDN-Cache-Control', 'max-age=31536000, immutable')
        return res.end(Buffer.from(await upstream.arrayBuffer()))
      }
    } catch (err) {
      console.error('[site]', err?.message || err)
      res.setHeader('Cache-Control', 'no-store')
      return res.status(502).end()
    }

    const s = await currentSite(originOf(req))
    const pointer = pointerOf(t)
    // From the backup: nothing of it is ever kept (a later header here, for files that never change, still wins).
    if (s?.backup) {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
    }
    // One store per deployment: the render reads it from here. (The demos build makes these globals
    // per request: src-ssr/demos/tenant.js.)
    globalThis.__QWOO_SITE = s
    // The same answer as window.__QWOO_SITE__.badge (clientSite), so the server and browser draw the same footer.
    globalThis.__QWOO_BADGE = !!(s && pointer?.free)
    // The same answer as window.__QWOO_SITE__.shop (src/utils/shop-mode.js).
    globalThis.__QWOO_SHOP = s ? pointer?.shop || null : null
    // Product settings → Product options (the same as window.__QWOO_SITE__.product_start).
    globalThis.__QWOO_PRODUCT_START = s ? pointer?.product_start || null : null
    // Faster pictures (the same as window.__QWOO_SITE__.webp, src/utils/webp.js).
    globalThis.__QWOO_WEBP = !!(s && pointer?.webp)
    // The footer's "Cancel a subscription" link (the same as window.__QWOO_SITE__.subs, src/utils/site-info.js).
    globalThis.__QWOO_SUBS = !!(s && pointer?.subs)

    // The header, footer and branding configs pages link instead of carrying (shared-state.js).
    const shared = req.path.match(/^\/__site\/s\/([a-f0-9]{20,40})\/([a-z]{2,3}(?:-[A-Za-z]{2,4})?)\.js$/)
    if (shared) {
      const state = s && allLangs().includes(shared[2]) ? (shared[1] === s.version ? sharedState(s, shared[2]) : earlierState(shared[1], shared[2])) : null
      if (!state) {
        // Another version (this server instance hasn't caught up, or a very old page): never kept,
        // the browser asks for the configs itself (src/boot/shared-state.js).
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

    if (!s) {
      // The store couldn't be reached (a cold start at a slow moment…): the
      // build's copy answers, but must never be kept. It used to go out with
      // the static files' 30-day cache, so Vercel's CDN served that old copy
      // to every visitor for hours after the store was back (found 2026-10-11).
      if (req.path === '/manifest.json' || CONTENT_RE.test(req.path.replace(/^\/+/, ''))) {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
      }
      return next()
    }

    if (req.path === '/manifest.json') {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8')
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
      // -3: icon addresses with their content tag + the name fallback (2026-12-02; a cached copy is asked again once).
      const tag = `"${s.version}-3${pointer?.app === false ? '-b' : ''}"`
      res.setHeader('ETag', tag)
      if (req.headers['if-none-match'] === tag) return res.status(304).end()
      return res.end(JSON.stringify(webManifest(pointer, s, publicDir)))
    }

    let rel = ''
    try {
      rel = decodeURIComponent(req.path).replace(/^\/+/, '')
    } catch {
      return next()
    }
    if (!CONTENT_RE.test(rel) || rel.includes('..')) return next()
    const file = s.files[rel]
    if (!file) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(404).end()
    }
    return serveFile(req, res, s, rel, file)
  }
}
