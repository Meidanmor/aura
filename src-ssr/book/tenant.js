/**
 * Openly Bookings: which business a request is for.
 *
 * One server serves every bookings business, each at its own address ({slug}.myopenly.com, later its
 * own domain). The platform says which business an address belongs to (bk/tenant), kept here for a
 * minute. Each request then runs inside an AsyncLocalStorage store ({ host, tenant, site }), and the
 * globals the store's code reads on the server (globalThis.__QWOO_SITE and friends: i18n, site-info,
 * config-loader, render.js) become getters that read that store, so two businesses rendering at the
 * same moment never see each other's content.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { bkJson } from './platform.js'

export const bkStore = globalThis.__QWOO_BK_ALS || (globalThis.__QWOO_BK_ALS = new AsyncLocalStorage())

/** The request's { host, tenant, site } (null outside a request). */
export const here = () => bkStore.getStore() || null

/** A booking site as src/utils/shop-mode.js sees it (the same in window.__QWOO_SITE__.shop). */
export const BOOKINGS_SHOP = Object.freeze({ sell: false, products: 'hide', addr: 'notfound', accounts: false, closed: {} })

// The store build sets these per deployment (src-ssr/site-content.js); here they follow the request.
const GLOBALS = {
  __QWOO_SITE: () => here()?.site || null,
  __QWOO_BADGE: () => false,
  // No shop and no shopper accounts (src/utils/shop-mode.js): Not found pages offer no products, shop blocks stay off.
  __QWOO_SHOP: () => (here()?.site ? BOOKINGS_SHOP : null),
  __QWOO_PRODUCT_START: () => null,
  __QWOO_WEBP: () => false,
  __QWOO_SUBS: () => false,
  // The homepage's business details for its schema.org data (business.js; render.js structuredData).
  __QWOO_BUSINESS: () => here()?.business || null,
}
for (const [name, get] of Object.entries(GLOBALS)) {
  // A setter that does nothing: code that still assigns one can't overwrite another request's value.
  Object.defineProperty(globalThis, name, { get, set() {}, configurable: true })
}

const OK_MS = 60000 // a business's details are asked for again after a minute
const UNKNOWN_MS = 30000
const ERROR_MS = 5000
const STALE_MS = 10 * 60000 // while asking again, a known business keeps answering from its last details
const MAX_TENANTS = 2000

const tenants = new Map() // host -> { kind: 'ok' | 'unknown' | 'paused' | 'error', data, at }
const asking = new Map() // host -> Promise

const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const LANGS = ['en', 'he']
const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i
const MEDIA = /^\/__media\/[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/

/** A media address the app serves itself ('/__media/<file>'), else ''. */
export const mediaPath = (v) => (typeof v === 'string' && MEDIA.test(v) ? v : '')

/** An https origin (or http on this computer, for qwoo-dev), else ''. */
function galleryOrigin(v) {
  try {
    const u = new URL(String(v || ''))
    if (u.protocol === 'https:' || (u.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(u.hostname))) return u.origin
  } catch { /* none */ }
  return ''
}

/** The platform's answer, checked field by field (plans/bookings-api.md, endpoint 1). */
function cleanTenant(d, host) {
  const lang = LANGS.includes(d.lang) ? d.lang : 'en'
  const brand = d.brand && typeof d.brand === 'object' ? d.brand : {}
  const contact = d.contact && typeof d.contact === 'object' ? d.contact : {}
  const app = d.app && typeof d.app === 'object' ? d.app : {}
  const color = (v) => (typeof v === 'string' && COLOR.test(v.trim()) ? v.trim() : '')
  let front = ''
  try {
    const u = new URL(String(d.front || ''))
    if (u.protocol === 'https:' || u.protocol === 'http:') front = u.origin
  } catch { /* none */ }
  const icons = (Array.isArray(app.icons) ? app.icons : [])
    .map((i) => ({ src: mediaPath(i?.src), sizes: /^\d{2,4}x\d{2,4}$/.test(i?.sizes || '') ? i.sizes : '', type: /^image\/(png|webp|svg\+xml|jpeg)$/.test(i?.type || '') ? i.type : 'image/png', ...(i?.purpose === 'maskable' || i?.purpose === 'any maskable' ? { purpose: i.purpose } : {}) }))
    .filter((i) => i.src && i.sizes)
  return {
    host,
    slug: str(d.slug, 63).toLowerCase(),
    name: str(d.name, 120),
    lang,
    langs: (Array.isArray(d.langs) ? d.langs : []).filter((c) => LANGS.includes(c)),
    dir: lang === 'he' ? 'rtl' : 'ltr',
    tz: str(d.tz, 64),
    currency: /^[A-Z]{3}$/.test(d.currency || '') ? d.currency : '',
    country: /^[A-Z]{2}$/.test(d.country || '') ? d.country : '',
    brand: {
      primary: color(brand.primary), secondary: color(brand.secondary), accent: color(brand.accent), text: color(brand.text),
      logo: mediaPath(brand.logo), icon: mediaPath(brand.icon),
      heading_font: str(brand.heading_font, 60), body_font: str(brand.body_font, 60),
    },
    contact: { phone: str(contact.phone, 40), whatsapp: str(contact.whatsapp, 40), email: str(contact.email, 190), address: str(contact.address, 300) },
    front: front || `https://${host}`,
    version: /^[a-f0-9]{20,40}$/.test(d.site?.version || '') ? d.site.version : null,
    app: {
      installs: app.installs !== false,
      name: str(app.name, 60) || str(d.name, 60),
      short_name: str(app.short_name, 30),
      theme_color: color(app.theme_color),
      background_color: color(app.background_color),
      icons,
    },
    hidden: d.hidden === true,
    // A template's demo business (design round 2026-12-03): the dashboard that may show it in a frame, and no search engines.
    gallery: galleryOrigin(d.gallery),
    noindex: d.noindex === true,
    // A hidden business: a hash of the owner's preview key (the key itself never leaves the platform).
    preview: d.hidden === true && /^[a-f0-9]{64}$/.test(d.preview || '') ? d.preview : '',
  }
}

async function load(host) {
  let entry
  try {
    const { status, data } = await bkJson('tenant', host)
    if (status === 200 && data && /^[a-z0-9-]{1,63}$/.test(String(data.slug || ''))) entry = { kind: 'ok', data: cleanTenant(data, host) }
    else if (status === 404) entry = { kind: 'unknown', data: null }
    else if (status === 403 && data?.code === 'bk_paused') entry = { kind: 'paused', data: { name: str(data.name, 120), lang: LANGS.includes(data.lang) ? data.lang : 'en' } }
    else throw new Error(`bk/tenant answered ${status}`)
  } catch (err) {
    console.error('[bk] the platform did not answer for', host, err?.message || err)
    const old = tenants.get(host)
    // The platform is slow or down: a business seen recently keeps working; asked again in a few seconds.
    if (old && old.kind !== 'error' && Date.now() - old.at < STALE_MS) {
      old.retry = Date.now() + ERROR_MS
      return old
    }
    entry = { kind: 'error', data: null }
  }
  entry.at = Date.now()
  tenants.delete(host)
  tenants.set(host, entry)
  // Least recently loaded first: past the limit, the oldest go.
  while (tenants.size > MAX_TENANTS) tenants.delete(tenants.keys().next().value)
  return entry
}

const ttl = (e) => (e.kind === 'ok' || e.kind === 'paused' ? OK_MS : e.kind === 'unknown' ? UNKNOWN_MS : ERROR_MS)

/** The business at an address: { kind, data } (data: the cleaned bk/tenant answer when kind is 'ok'). */
export async function tenantFor(host) {
  const e = tenants.get(host)
  const age = e ? Date.now() - e.at : Infinity
  if (e && age < ttl(e) && !(e.retry && Date.now() > e.retry)) return e
  if (!asking.has(host)) asking.set(host, load(host).finally(() => asking.delete(host)))
  const pending = asking.get(host)
  // A known business doesn't wait for its details to be asked again.
  if (e && e.kind !== 'error' && age < STALE_MS) {
    pending.catch(() => {})
    return e
  }
  return pending
}
