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
  // lang: the language the news box's sentence comes in (the record keeps what the customer saw).
  services: (id = 0, lang = '') => get('services', { ...(id ? { id } : {}), ...(lang ? { lang } : {}) }),
  times: (service, from, to, seats = 1, staff = 0, taken = false, parts = '') => get('times', { service, from, to, seats, staff, ...(taken ? { taken: 1 } : {}), ...(parts ? { parts } : {}) }),
  hold: (service, start, seats = 1, staff = 0, parts = []) => post('hold', { service, start, seats, staff, parts }),
  release: (hold) => post('release', { hold }),
  details: (hold, form) => post('details', { hold, ...form }),
  // Booked: BkAfterBook (phase 4) offers alerts on this phone and adding the app (openly:booked { id, key }).
  // `leaving`: called before the page goes to the payment page (this call never answers then).
  book: (hold, form, leaving) => post('book', { hold, ...form }).then((res) => {
    // Phase 3: a paid service goes on to the payment page (/pay/<id>-<sig>; the time waits there for 60 minutes).
    // The block keeps showing "One moment…" while the page loads.
    if (res.ok && res.data?.pay_url && typeof window !== 'undefined' && /^\/pay\/\d+-[a-f0-9]{32}$/.test(res.data.pay_url)) {
      leaving?.()
      window.location.assign(res.data.pay_url)
      return new Promise(() => {})
    }
    if (res.ok && res.data?.id && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('openly:booked', { detail: { id: res.data.id, key: res.data.key || '', status: res.data.status || '' } }))
    return res
  }),
  manage: (id, k) => get('manage', { id, k }),
  act: (id, k, action, start = '') => post('manage', { id, k, action, start }),
  // Phase 6b: sign the form before the visit; stop / start the come-back messages.
  sign: (id, k, form) => post('manage', { id, k, action: 'form', form }),
  care: (id, k, action, lang = '') => post('manage', { id, k, action, ...(lang ? { lang } : {}) }),
  // /n/<token>: the stop link of an ad, or a sign-up to confirm.
  newsLink: (t) => get('news', { t }),
  newsAct: (t, action) => post('news', { t, action }),
  // The sign-up block: its sentence, then an email to confirm.
  newsJoin: (lang = '') => get('news/join', lang ? { lang } : {}),
  newsAsk: (form) => post('news/join', form),
  // My bookings (phase 4: signed in by an email link or an SMS code).
  mine: () => get('mine'),
  // Phase 6a: the waitlist, its kept-time link, packages (check a code; buy one → the payment page).
  waitlist: (form) => post('waitlist', form),
  claim: (token) => get('claim', { token }),
  passCheck: (code, service, email = '', invite = '') => get('pass', { code, service, email, ...(invite ? { invite } : {}) }),
  // /?c=<token>: who the business's personal link is for (masked details).
  prefill: (c) => get('prefill', { c }),
  passStart: (form) => post('pass/start', form).then((res) => {
    if (res.ok && res.data?.pay_url && typeof window !== 'undefined' && /^\/pay\/\d+-[a-f0-9]{32}$/.test(res.data.pay_url)) {
      window.location.assign(res.data.pay_url)
      return new Promise(() => {})
    }
    return res
  }),
}
