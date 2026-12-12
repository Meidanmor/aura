/**
 * Openly's demo stores, one storefront for all of them (QWOO_APP=demos): which demo a request is for.
 *
 * Each demo keeps its own address (forme.myopenly.com…). The platform lists the demos this storefront
 * serves (platform.js): their addresses, their backend (a sub-site of the shared demos WordPress,
 * https://demos.<backend>/<slug>), name and language. The list is kept for a minute.
 *
 * Every request then runs inside an AsyncLocalStorage store ({ host, demo, g }). The server modules read
 * the backend through src-ssr/backend.js (this build: src-ssr/demos/backend.js, from that store), and
 * the globals the store's code shares between the server middlewares and the page render
 * (globalThis.__QWOO_SITE and friends: site-content.js writes them, i18n / site-info / config-loader /
 * render.js read them) are kept in the request's own store: two demos rendering at the same moment never
 * see each other's content.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { fetchDemos } from './platform.js'

export const demoStore = globalThis.__QWOO_DEMO_ALS || (globalThis.__QWOO_DEMO_ALS = new AsyncLocalStorage())

/** The request's { host, demo, g } (null outside a request). */
export const here = () => demoStore.getStore() || null

// Written by site-content.js for each request, read by the render: per request here.
const GLOBALS = ['__QWOO_SITE', '__QWOO_BADGE', '__QWOO_SHOP', '__QWOO_PRODUCT_START', '__QWOO_WEBP', '__QWOO_SUBS']
for (const name of GLOBALS) {
  Object.defineProperty(globalThis, name, {
    get: () => here()?.g?.[name],
    // Outside a request nothing is kept (no value can be left behind for another demo).
    set: (value) => {
      const c = here()
      if (c) c.g[name] = value
    },
    configurable: true,
  })
}

const OK_MS = 60000 // the list is asked for again after a minute
const UNKNOWN_MS = 15000 // an address not on the list: asked again after this long (a demo just switched)
const ERROR_MS = 5000
const STALE_MS = 10 * 60000 // while asking again, the last list keeps answering

let list = null // { at, byHost: Map(host → demo) }
let failedAt = 0
let asking = null

const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/

/** One demo from the platform's answer, checked field by field; null when it can't be served. */
function cleanDemo(d) {
  if (!d || typeof d !== 'object') return null
  const slug = str(d.slug, 63).toLowerCase()
  if (!/^[a-z0-9-]{1,63}$/.test(slug)) return null
  let backend = ''
  try {
    const u = new URL(String(d.backend || ''))
    // https only on Vercel; the local test setup (qwoo-dev) runs its backends on plain http.
    if (u.protocol === 'https:' || (u.protocol === 'http:' && !process.env.VERCEL)) backend = (u.origin + u.pathname).replace(/\/+$/, '')
  } catch { /* none */ }
  if (!backend) return null
  const hosts = (Array.isArray(d.hosts) ? d.hosts : []).map((h) => str(h, 253).toLowerCase()).filter((h) => HOST_RE.test(h))
  if (!hosts.length) return null
  return {
    slug,
    hosts,
    backend,
    name: str(d.name, 120),
    lang: d.lang === 'he' ? 'he' : 'en',
  }
}

async function load() {
  try {
    const { status, data } = await fetchDemos()
    if (status !== 200 || !Array.isArray(data?.demos)) throw new Error(`demos/tenants answered ${status}`)
    const byHost = new Map()
    for (const raw of data.demos) {
      const demo = cleanDemo(raw)
      if (demo) for (const h of demo.hosts) byHost.set(h, demo)
    }
    list = { at: Date.now(), byHost }
    failedAt = 0
  } catch (err) {
    console.error('[demos] the platform did not answer:', err?.message || err)
    failedAt = Date.now()
  }
  return list
}

function ask() {
  if (!asking) asking = load().finally(() => { asking = null })
  return asking
}

/** The demo at an address: { kind: 'ok', demo } | { kind: 'unknown' } | { kind: 'error' } (no list yet). */
export async function demoFor(host) {
  const now = Date.now()
  const age = list ? now - list.at : Infinity
  const recentFail = failedAt && now - failedAt < ERROR_MS
  if (!list) {
    if (!recentFail) await ask()
  } else if (age > OK_MS && !recentFail) {
    // An old list answers at once while a new one is asked for, unless it's very old.
    if (age > STALE_MS) await ask()
    else ask().catch(() => {})
  }
  if (!list) return { kind: 'error' }
  let demo = list.byHost.get(host)
  if (!demo && Date.now() - list.at > UNKNOWN_MS && !(failedAt && Date.now() - failedAt < ERROR_MS)) {
    await ask()
    demo = list?.byHost.get(host)
  }
  return demo ? { kind: 'ok', demo } : { kind: 'unknown' }
}
