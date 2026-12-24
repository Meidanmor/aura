// shared
import { siteEnv } from 'src/utils/site-env.js'

function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.random() * 16 | 0
        return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16)
    })
}

export function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4)
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
    const rawData = atob(base64)
    return Uint8Array.from(rawData, c => c.charCodeAt(0))
}

export function getDeviceId() {
    let deviceId = localStorage.getItem('pwa_device_id')
    if (!deviceId) {
        deviceId = generateUUID()
        localStorage.setItem('pwa_device_id', deviceId)
    }
    return deviceId
}
const SUBSCRIBED_KEY = 'pwa_push_subscribed'
const ENDPOINT_KEY = 'pwa_push_endpoint'

/* ---------------------------------------------------------------------
   This device's push address (the web push endpoint, or the native app's
   token). The store asks for it with every device call, so a device id
   alone can't change another device's row.
   --------------------------------------------------------------------- */
function keepEndpoint(endpoint) {
    try { if (endpoint) localStorage.setItem(ENDPOINT_KEY, String(endpoint)) } catch { /* ignore */ }
}
function storedEndpoint() {
    try { return localStorage.getItem(ENDPOINT_KEY) || '' } catch { return '' }
}
/** The kept endpoint, else the browser's current subscription (devices subscribed before it was kept). */
export async function pushEndpoint() {
    const kept = storedEndpoint()
    if (kept) return kept
    try {
        if (typeof navigator === 'undefined' || !navigator.serviceWorker) return ''
        const registration = await navigator.serviceWorker.getRegistration()
        const sub = await registration?.pushManager?.getSubscription()
        keepEndpoint(sub?.endpoint)
        return sub?.endpoint || ''
    } catch {
        return ''
    }
}

/* ---------------------------------------------------------------------
   The store's push settings (dashboard → Notifications): its public push
   key, when and how to ask shoppers, and whether "Notify me" is on.
   Asked once per page load; older stores answer 404 → the build's key.
   --------------------------------------------------------------------- */
let configPromise = null
export function getPushConfig() {
    if (!configPromise) {
        configPromise = fetch('/wp-json/qwoo/v1/pwa/config')
            .then((res) => (res.ok ? res.json() : null))
            .catch(() => null)
            .then((cfg) => ({
                // push false: the Free plan, no push at all (not even the build's key).
                key: cfg?.push === false ? '' : (cfg?.key || siteEnv('push', import.meta.env.VITE_VAPID_APP_PUBLIC_KEY)),
                ask: cfg?.ask || { when: 'views', views: 3, seconds: 20, texts: null },
                notifyMe: !!cfg?.notify_me,
                // The sold-out form (BackInStockForm): shown at all, and whether push can be offered.
                // Older stores only send notify_me (push only, no email).
                backForm: cfg ? !!(cfg.back_form ?? cfg.notify_me) : false,
                backPush: cfg ? !!(cfg.back_push ?? cfg.notify_me) : false,
                backEmail: !!cfg && 'back_form' in cfg,
                // WhatsApp / SMS on the sold-out form (off unless the owner turned them on).
                backWa: !!cfg?.back_wa,
                backSms: !!cfg?.back_sms,
                // Asking to add the store to the home screen (older stores: off).
                install: cfg?.install || { on: false },
            }))
    }
    return configPromise
}

/* Items in the cart and saved products go with the device, so the store can
   remind about a cart and announce sales of saved products. Set from the
   stores at boot (no import here: stores import this file). */
let readCartCount = () => null
let readWishlist = () => []
export function setPushSources({ cartCount, wishlist } = {}) {
    if (cartCount) readCartCount = cartCount
    if (wishlist) readWishlist = wishlist
}

export async function saveSubscription(payload) {
    payload = { wishlist: readWishlist(), ...payload }
    keepEndpoint(payload.subscription?.endpoint)
    const res = await fetch('/wp-json/qwoo/v1/pwa/save-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    })
    const json = await res.json()
    // Remember that this device has a subscription row on the server —
    // cart-token syncing is pointless (and skipped) until it does.
    if (res.ok && json?.success) {
        try { localStorage.setItem(SUBSCRIBED_KEY, '1') } catch { /* ignore */ }
    }
    return json
}

/**
 * Whether this device can receive push notifications, i.e. whether the
 * server has a subscription row whose cart token is worth keeping fresh.
 * Web users who subscribed before the flag existed are covered by the
 * granted-permission check.
 */
function isPushSubscribed() {
    try {
        if (localStorage.getItem(SUBSCRIBED_KEY) === '1') return true
    } catch { /* ignore */ }
    return typeof Notification !== 'undefined' && Notification.permission === 'granted'
}

/* ---------------------------------------------------------------------
   Cart-token sync (abandoned-cart reminders)

   The server needs two facts: "the app went to the background with this
   cart" (hidden → start the abandoned-cart clock) and "the user is back"
   (active → cancel it). Browsers fire several events for one real change
   (visibilitychange + focus + pageshow), so this only sends *transitions*:
     - nothing at all for devices without a push subscription;
     - "hidden" immediately (the page may be killed right after), and only
       if the state or cart token differs from what was last sent;
     - "active" after a short settle delay that swallows duplicate events,
       and only if the server was last told "hidden" (or this session
       hasn't told it anything yet).
   A failed request forgets the last-sent state so the next event retries.
   --------------------------------------------------------------------- */

const LAST_SENT_KEY = 'pwa_cart_sync_last'
const ACTIVE_SETTLE_MS = 800
let activeTimer = null

function readLastSent() {
    try { return JSON.parse(sessionStorage.getItem(LAST_SENT_KEY) || 'null') } catch { return null }
}
function writeLastSent(value) {
    try {
        if (value) sessionStorage.setItem(LAST_SENT_KEY, JSON.stringify(value))
        else sessionStorage.removeItem(LAST_SENT_KEY)
    } catch { /* ignore */ }
}

async function sendCartState(status, cartToken, items) {
    const sent = { status, token: cartToken || null, items }
    writeLastSent(sent)
    const endpoint = storedEndpoint() || await pushEndpoint()
    const body = { device_id: getDeviceId(), endpoint, cart_token: cartToken, status }
    if (Number.isFinite(items)) body.items = items
    return fetch('/wp-json/qwoo/v1/pwa/update-cart-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify(body)
    }).then((res) => {
        if (!res.ok) writeLastSent(null)
    }).catch((err) => {
        writeLastSent(null)
        console.error('❌ Failed to sync cart token:', err)
    })
}

/** Call on every visibility / app-state event; it decides whether to send. */
export function queueCartTokenSync(status = 'hidden') {
    if (!isPushSubscribed()) return

    let cartToken = null
    try { cartToken = localStorage.getItem('wc_cart_token') } catch { /* ignore */ }
    const last = readLastSent()
    const count = readCartCount()
    const items = Number.isFinite(count) ? count : undefined

    if (status === 'hidden') {
        clearTimeout(activeTimer)
        activeTimer = null
        if (!cartToken) return
        if (last?.status === 'hidden' && last.token === cartToken && last.items === items) return
        sendCartState('hidden', cartToken, items)
        return
    }

    // 'active'
    clearTimeout(activeTimer)
    activeTimer = setTimeout(() => {
        activeTimer = null
        if (readLastSent()?.status === 'active') return
        sendCartState('active', cartToken, items)
    }, ACTIVE_SETTLE_MS)
}

/* ---------------------------------------------------------------------
   Saved products and language, kept fresh for the store (sale alerts go
   to shoppers who saved the product). Only for subscribed devices; a
   short pause groups quick changes into one call.
   --------------------------------------------------------------------- */
let syncTimer = null
export function queueDeviceSync() {
    if (typeof window === 'undefined' || !isPushSubscribed()) return
    clearTimeout(syncTimer)
    syncTimer = setTimeout(async () => {
        const endpoint = await pushEndpoint()
        fetch('/wp-json/qwoo/v1/pwa/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            keepalive: true,
            body: JSON.stringify({ device_id: getDeviceId(), endpoint, wishlist: readWishlist() })
        }).catch(() => { /* next change retries */ })
    }, 1500)
}

/* ---------------------------------------------------------------------
   "Notify me when it's back" on a sold-out product. Remembered on the
   device so the button shows the request was made.
   --------------------------------------------------------------------- */
const WANTS_KEY = 'qwoo_push_wants'
export function wantsBack(productId) {
    try { return (JSON.parse(localStorage.getItem(WANTS_KEY) || '[]') || []).includes(Number(productId)) } catch { return false }
}
/** WhatsApp / SMS (channel 'wa' | 'sms'): { ok, message }. */
export async function requestBackInStockPhone(productId, phone, channel, website = '') {
    try {
        const res = await fetch('/wp-json/qwoo/v1/back-in-stock/phone', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ product_id: Number(productId), phone, channel, website })
        })
        const body = await res.json().catch(() => ({}))
        return { ok: res.ok && body?.success !== false, message: body?.message || '' }
    } catch {
        return { ok: false, message: '' }
    }
}
/** The email way (after push couldn't work): { ok, message }. website = the hidden field bots fill. */
export async function requestBackInStockEmail(productId, email, website = '') {
    try {
        const res = await fetch('/wp-json/qwoo/v1/back-in-stock/email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ product_id: Number(productId), email, website })
        })
        const body = await res.json().catch(() => ({}))
        return { ok: res.ok && body?.success !== false, message: body?.message || '' }
    } catch {
        return { ok: false, message: '' }
    }
}
export async function requestBackInStock(productId) {
    const res = await fetch('/wp-json/qwoo/v1/pwa/notify-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_id: getDeviceId(), endpoint: await pushEndpoint(), product_id: Number(productId), on: true })
    })
    if (!res.ok) return false
    try {
        const list = (JSON.parse(localStorage.getItem(WANTS_KEY) || '[]') || []).filter((id) => id !== Number(productId))
        localStorage.setItem(WANTS_KEY, JSON.stringify([...list, Number(productId)].slice(-50)))
    } catch { /* private mode */ }
    return true
}