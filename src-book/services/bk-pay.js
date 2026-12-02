/**
 * Openly Bookings phase 3: the payment page's calls, through the booking app's own /api/bk/pay/* (the app's
 * server passes them to the platform with its secret and the business's address: src-ssr/book/server.js).
 * The page only knows the payment's id and signature (/pay/<id>-<sig>); the amount always comes from the platform.
 */
const API = '/api/bk/pay'

async function call(path, options) {
  let res
  try {
    res = await fetch(`${API}/${path}`, { cache: 'no-store', credentials: 'same-origin', ...options })
  } catch {
    return { ok: false, status: 0, data: null }
  }
  const data = await res.json().catch(() => null)
  return { ok: res.ok, status: res.status, data }
}
const post = (path, body) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** "123-<32 hex>" → { p, k } (null when it isn't one). */
export function payRef(ref) {
  const m = /^(\d+)-([a-f0-9]{32})$/.exec(String(ref || ''))
  return m ? { p: m[1], k: m[2] } : null
}

export const payApi = {
  view: (ref) => call(`view?${new URLSearchParams(ref).toString()}`, { method: 'GET' }),
  start: (ref, method, who = {}) => post('start', { ...ref, method, ...who }),
  check: (ref) => post('check', ref),
  cancel: (ref) => post('cancel', ref),
}
