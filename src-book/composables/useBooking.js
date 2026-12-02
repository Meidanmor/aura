/**
 * Openly Bookings: the same booking calls as src/composables/useBooking.js (which this replaces in the
 * bookings build), against the booking app's own /api/bk/appointments. The app's server passes them on
 * to the platform with its secret and the business's address (src-ssr/book/server.js); the platform
 * answers with the same shapes as a store's /qwoo/v1/appointments routes (plans/bookings-api.md).
 */
export { shopperZone, ymdIn, moneyText, failText } from 'src/composables/useBooking.js'

const API = '/api/bk/appointments'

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
const get = (path, params = {}) => call(`${path}?${new URLSearchParams(params).toString()}`, { method: 'GET' })
const post = (path, body) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export const bookingApi = {
  services: (id = 0) => get('services', id ? { id } : {}),
  times: (service, from, to, seats = 1, staff = 0, taken = false) => get('times', { service, from, to, seats, staff, ...(taken ? { taken: 1 } : {}) }),
  hold: (service, start, seats = 1, staff = 0) => post('hold', { service, start, seats, staff }),
  release: (hold) => post('release', { hold }),
  details: (hold, form) => post('details', { hold, ...form }),
  book: (hold, form) => post('book', { hold, ...form }),
  manage: (id, k) => get('manage', { id, k }),
  act: (id, k, action, start = '') => post('manage', { id, k, action, start }),
  // My bookings (phase 4: signed in by an email link or an SMS code).
  mine: () => get('mine'),
}
