/**
 * Openly Bookings: how the booking app's server talks to the platform (plans/bookings-api.md).
 *
 * Every call carries the app's secret (X-Bk-Secret, Vercel env BK_APP_SECRET) and the address the
 * visitor asked for (X-Bk-Host): the platform finds the business from its own list of verified
 * addresses. A business id never comes from the browser. Browsers never reach the platform: they
 * call this server's /api/bk/*, which passes the call on (server.js).
 */
import { BACKEND_USER_AGENT, clientIp } from '../uploads.js'

const PLATFORM = String(process.env.PLATFORM_URL || '').replace(/\/+$/, '')
/** The platform's bookings API (BK_API_BASE overrides it, e.g. a /wp-json/ base on a local platform). */
export const BK_BASE = String(process.env.BK_API_BASE || (PLATFORM ? `${PLATFORM}/api/qwoo-platform/v1/bk` : '')).replace(/\/+$/, '')
const SECRET = process.env.BK_APP_SECRET || ''

if (!BK_BASE || !SECRET) {
  // Fail at start-up, where it's obvious, rather than with every page answering "unknown business".
  throw new Error('Openly Bookings: set PLATFORM_URL (or BK_API_BASE) and BK_APP_SECRET before starting the booking app.')
}

/**
 * The address a visitor asked for, lower case, without its port ('dana.myopenly.com'), or ''.
 * Behind Vercel's edge its forwarded host (Vercel writes it); elsewhere the Host header.
 */
export function hostOf(req) {
  const raw = String((process.env.VERCEL && req.headers['x-forwarded-host']) || req.headers.host || '').split(',')[0].trim().toLowerCase()
  const host = raw.replace(/:\d+$/, '').replace(/\.$/, '')
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host) && host.length <= 253 ? host : ''
}

/** The headers of a call for the business at `host` (with the visitor's address and browser for rate limits). */
export function bkHeaders(host, req = null) {
  const headers = {
    'x-bk-secret': SECRET,
    'x-bk-host': host,
    // Hostinger slows down requests that look like one browser asking a lot (see uploads.js).
    'user-agent': BACKEND_USER_AGENT,
    accept: 'application/json',
  }
  if (req) {
    const ip = clientIp(req)
    if (ip) headers['x-forwarded-for'] = ip
    const ua = req.headers['user-agent']
    if (ua) headers['x-qwoo-client-ua'] = String(ua).slice(0, 512)
  }
  return headers
}

/** A call to the platform's bookings API ('tenant', 'site/m/…', 'appointments/times?…'). */
export function bkFetch(path, host, { req = null, timeout = 5000, headers = {}, ...init } = {}) {
  return fetch(`${BK_BASE}/${String(path).replace(/^\/+/, '')}`, {
    cache: 'no-store',
    redirect: 'manual',
    ...init,
    headers: { ...bkHeaders(host, req), ...headers },
    signal: AbortSignal.timeout(timeout),
  })
}

/** { status, data } of a JSON call (data null when the answer isn't JSON). Throws on network errors. */
export async function bkJson(path, host, options) {
  const res = await bkFetch(path, host, options)
  const data = await res.json().catch(() => null)
  return { status: res.status, data }
}
