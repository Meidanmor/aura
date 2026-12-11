/**
 * Openly Bookings: the customer's side of a business's booking app (phase 4). Sign-in without a password
 * (an email link or code, an SMS code when the business turns it on), My bookings, and alerts on this
 * phone. All through the app's own /api/bk/customer/* (src-ssr/book/server.js passes them on to the
 * platform with the business's address; the platform sets the bk sign-in cookie on this address only).
 * Browser only.
 */
import { urlBase64ToUint8Array } from 'src/services/push/shared.js'
import { device, isStandalone } from 'src/services/install.js'

const API = '/api/bk/customer'

async function call(path, options = {}) {
  let res
  try {
    res = await fetch(`${API}/${path}`, { cache: 'no-store', credentials: 'same-origin', ...options })
  } catch {
    return { ok: false, status: 0, data: null }
  }
  const data = await res.json().catch(() => null)
  return { ok: res.ok, status: res.status, data }
}
const post = (path, body = {}) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

let configPromise = null
/** { push_key, push, sms, signed_in } (asked once per page load; signIn / signOut ask again). */
export function customerConfig(fresh = false) {
  if (!configPromise || fresh) {
    configPromise = call('config').then((r) => (r.ok && r.data ? r.data : { push_key: '', push: false, sms: false, signed_in: false }))
  }
  return configPromise
}

export const customerApi = {
  start: (contact) => post('start', contact), // { email } | { phone }
  verify: (body) => post('verify', body), // { token } | { email|phone, code }
  me: () => call('me'),
  // Phase 6a: their packages here (code, sessions left).
  passes: () => call('passes'),
  cancel: (id) => post('booking', { id, action: 'cancel' }),
  // News and offers on or off → { on, text }.
  news: (on, lang = '') => post('news', { on, lang }),
  signOut: (all = false) => post('signout', { all }),
}

/* ---------------- alerts on this phone ---------------- */

/** Whether this browser can get alerts at all (iPhone: only from the app added to the home screen). */
export function pushSupport() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') {
    return device().os === 'ios' && !isStandalone() ? 'install' : 'no'
  }
  if (device().os === 'ios' && !isStandalone()) return 'install'
  return Notification.permission === 'denied' ? 'blocked' : 'yes'
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))])

/** This browser's current subscription (made with the bookings key), or null. */
export async function currentSubscription() {
  try {
    const reg = await withTimeout(navigator.serviceWorker.ready, 4000)
    return (await reg.pushManager.getSubscription()) || null
  } catch {
    return null
  }
}

export async function alertsOn() {
  if (pushSupport() !== 'yes' || Notification.permission !== 'granted') return false
  return !!(await currentSubscription())
}

/**
 * Turns alerts on for this phone. booking { id, key }: right after booking (not signed in); else the
 * signed-in customer. Returns 'on' | 'denied' | 'install' | 'no' | 'failed'.
 */
export async function turnAlertsOn(booking = null) {
  const support = pushSupport()
  if (support !== 'yes') return support === 'blocked' ? 'denied' : support
  const { push_key: key } = await customerConfig()
  if (!key) return 'no'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return 'denied'
  try {
    const reg = await withTimeout(navigator.serviceWorker.ready, 8000)
    const appKey = urlBase64ToUint8Array(key)
    let sub = await reg.pushManager.getSubscription()
    const old = sub?.options?.applicationServerKey
    if (sub && old && btoa(String.fromCharCode(...new Uint8Array(old))) !== btoa(String.fromCharCode(...appKey))) {
      await sub.unsubscribe()
      sub = null
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey })
    let lang = ''
    try { lang = document.documentElement.lang || '' } catch { /* no document */ }
    const res = await post('push', { subscription: sub.toJSON(), lang, ...(booking ? { id: booking.id, k: booking.key } : {}) })
    return res.ok ? 'on' : 'failed'
  } catch {
    return 'failed'
  }
}

export async function turnAlertsOff() {
  const sub = await currentSubscription()
  if (!sub) return
  await post('push-off', { endpoint: sub.endpoint })
  try { await sub.unsubscribe() } catch { /* already gone */ }
}
