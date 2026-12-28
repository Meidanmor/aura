/**
 * Bookings this browser knows of, for the question before a second booking ("You already have an appointment… move it
 * or book another?", 2026-12-27: a client who wanted to move her appointment booked a second one).
 *
 * Only a booking's number and its key are kept (what its link in the emails has): never a name, a phone or a time. The
 * times come from the server each time. Kept until the tab is closed; on this phone for longer only when the customer
 * chose "Remember my details on this phone", and it goes when they press "Forget on this phone".
 * A phone or an email typed into the form never brings up a booking: anyone could type someone else's.
 */
const KEY = 'openly_my_bookings'
const MAX = 5

const read = (store) => {
  try {
    const list = JSON.parse(store().getItem(KEY) || '[]')
    return (Array.isArray(list) ? list : []).filter((x) => x && Number(x.id) > 0 && /^[A-Za-z0-9_-]{8,128}$/.test(String(x.k || ''))).map((x) => ({ id: Number(x.id), k: String(x.k) }))
  } catch { return [] }
}
const write = (store, list) => {
  try {
    if (list.length) store().setItem(KEY, JSON.stringify(list.slice(0, MAX)))
    else store().removeItem(KEY)
  } catch { /* no storage: nothing is kept */ }
}
const tab = () => sessionStorage
const phone = () => localStorage

/** After booking, or when a booking's own page opens. keep: on this phone too, not only in this tab. */
export function noteBooking(id, k, keep = false) {
  const item = { id: Number(id), k: String(k || '') }
  if (!item.id || !item.k) return
  const add = (store) => write(store, [item, ...read(store).filter((x) => x.id !== item.id)])
  add(tab)
  if (keep) add(phone)
}

/** Every booking known here, each once. */
export function knownBookings() {
  const seen = new Set()
  return [...read(tab), ...read(phone)].filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, MAX)
}

/** One that is over, cancelled or whose link stopped working; no id: all of them ("Forget on this phone"). */
export function dropBooking(id = 0) {
  for (const store of [tab, phone]) write(store, id ? read(store).filter((x) => x.id !== id) : [])
}
