/**
 * Openly's demo stores, one storefront for all of them (QWOO_APP=demos): how the server asks the
 * platform which demos it serves (the platform's qwoo-platform/v1/demos/tenants).
 *
 * Signed: X-Openly-Demos-Time (unix seconds) and X-Openly-Demos-Sig = HMAC-SHA256(DEMOS_APP_SECRET,
 * "openly-demos\n<time>") in hex. The platform answers only to a fresh, correct signature. The answer
 * has no secrets: every demo sub-site checks the same proxy secret, which is this deployment's own env
 * (PROXY_SHARED_SECRET, the shared demos backend's).
 */
import { createHmac } from 'node:crypto'
import { BACKEND_USER_AGENT } from '../uploads.js'

const PLATFORM = String(process.env.PLATFORM_URL || '').replace(/\/+$/, '')
/** The list's address (DEMOS_API_URL overrides it, e.g. a /wp-json/ address on a local platform). */
export const DEMOS_URL = String(process.env.DEMOS_API_URL || (PLATFORM ? `${PLATFORM}/api/qwoo-platform/v1/demos/tenants` : ''))
const SECRET = process.env.DEMOS_APP_SECRET || ''

if (!DEMOS_URL || SECRET.length < 16 || !process.env.PROXY_SHARED_SECRET) {
  // At start-up, where it's obvious, rather than every address answering "no store here".
  throw new Error('Openly demos: set PLATFORM_URL (or DEMOS_API_URL), DEMOS_APP_SECRET (16+ characters) and PROXY_SHARED_SECRET before starting the demos storefront.')
}

/** The signature of a call made at `time` (unix seconds). */
export const sign = (time) => createHmac('sha256', SECRET).update(`openly-demos\n${time}`).digest('hex')

/** { status, data } of the platform's list (data null when the answer isn't JSON). Throws on network errors. */
export async function fetchDemos() {
  const time = Math.floor(Date.now() / 1000)
  const res = await fetch(DEMOS_URL, {
    cache: 'no-store',
    redirect: 'manual',
    headers: {
      'x-openly-demos-time': String(time),
      'x-openly-demos-sig': sign(time),
      'user-agent': BACKEND_USER_AGENT,
      accept: 'application/json',
    },
    signal: AbortSignal.timeout(6000),
  })
  const data = await res.json().catch(() => null)
  return { status: res.status, data }
}

/**
 * The address a visitor asked for, lower case, without its port ('forme.myopenly.com'), or ''.
 * Behind Vercel's edge its forwarded host (Vercel writes it); elsewhere the Host header.
 */
export function hostOf(req) {
  const raw = String((process.env.VERCEL && req.headers['x-forwarded-host']) || req.headers.host || '').split(',')[0].trim().toLowerCase()
  const host = raw.replace(/:\d+$/, '').replace(/\.$/, '')
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host) && host.length <= 253 ? host : ''
}
