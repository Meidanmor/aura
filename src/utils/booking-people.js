/**
 * "Remember my details on this phone" (booking form, 2026-12-11): the people who asked for it, kept only in this
 * browser, for this business's address. No account, nothing sent anywhere until a booking is made. Up to 5 people
 * (a parent booking for the kids), each forgotten a year after they were last used. Never in a store's own code:
 * answers to a business's questions (they can be about health) aren't kept.
 */
const KEY = 'openly_booking_people'
const YEAR = 365 * 24 * 60 * 60 * 1000
export const MAX_PEOPLE = 5

const text = (v, max) => String(v ?? '').trim().slice(0, max)
const clean = (p, at) => ({ name: text(p?.name, 190), email: text(p?.email, 190), phone: text(p?.phone, 40), address: text(p?.address, 255), at })

/** The saved people, last used first. [] when there are none or the browser keeps nothing. */
export function loadPeople() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]')
    const now = Date.now()
    return (Array.isArray(list) ? list : []).filter((p) => p && p.name && now - Number(p.at || 0) < YEAR).slice(0, MAX_PEOPLE).map((p) => clean(p, Number(p.at)))
  } catch { return [] }
}

function store(list) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list))
    else localStorage.removeItem(KEY)
  } catch { /* private window, or storage is full: nothing is remembered */ }
  return list
}

/** Puts a person first (`instead`: the saved one these details replace); the oldest goes when there are too many. */
export function savePerson(list, person, instead = null) {
  const p = clean(person, Date.now())
  if (!p.name) return list
  const same = (a) => a.name.toLowerCase() === p.name.toLowerCase()
  return store([p, ...list.filter((x) => x !== instead && !same(x))].slice(0, MAX_PEOPLE))
}

export const dropPerson = (list, person) => store(list.filter((x) => x !== person))

/** False in a private window that refuses storage: the box isn't offered there. */
export function canRemember() {
  try {
    localStorage.setItem(KEY + '_t', '1')
    localStorage.removeItem(KEY + '_t')
    return true
  } catch { return false }
}
