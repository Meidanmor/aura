/**
 * Openly Bookings booking page blocks (bk_*, design round 2026-12-03): what they share.
 *
 * The page's live facts come from the booking app's /api/bk/appointments/info (open now, the next free time,
 * the week's hours, the rules, the team, the contact details) and /services, asked once per page in the browser.
 * They depend on the clock, so the server draws the blocks without them and the browser fills them in after
 * mounting (the same HTML on both sides first: no hydration mismatch).
 */
import { computed, onMounted, ref } from 'vue'
import { isEditorMode } from 'src/utils/config-loader.js'

const info = ref(null)
const services = ref(null)
let asked = null

function ask() {
  if (asked || typeof window === 'undefined') return asked
  const get = (path) => fetch(`/api/bk/appointments/${path}`, { cache: 'no-store', credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  asked = Promise.all([get('info'), get('services')]).then(([i, s]) => {
    info.value = i && typeof i === 'object' ? i : null
    services.value = s && Array.isArray(s.services) ? s : null
  })
  return asked
}

export function useBkPage() {
  const mounted = ref(false)
  const editor = ref(false)
  onMounted(() => {
    mounted.value = true
    editor.value = isEditorMode()
    ask()
  })
  const site = computed(() => (mounted.value && typeof window !== 'undefined' ? window.__QWOO_SITE__ || {} : {}))
  return {
    mounted,
    editor,
    info: computed(() => (mounted.value ? info.value : null)),
    services: computed(() => (mounted.value ? services.value : null)),
    // Contact details: the platform's (info) first, then the page's own copy of them.
    contact: computed(() => ({ ...(site.value.contact || {}), ...((mounted.value && info.value?.contact) || {}) })),
    name: computed(() => site.value.name || ''),
  }
}

/** Digits for wa.me ('' when it isn't a number). */
export const waOf = (v) => {
  const s = String(v || '').replace(/\D/g, '')
  return s.length >= 8 ? s : ''
}
/** tel: link ('' when it isn't a number). */
export const telOf = (v) => {
  const s = String(v || '').replace(/[^\d+]/g, '')
  return s.length >= 6 ? `tel:${s}` : ''
}

/** Goes to the booking form (#book), optionally with a service picked there (BookingBlock listens). */
export function goBook(serviceId = 0) {
  if (typeof window === 'undefined') return
  // A picked service: the booking form takes it and moves the page itself (two smooth scrolls at once overshoot).
  if (serviceId) {
    const ev = new CustomEvent('openly:pick-service', { detail: { id: serviceId }, cancelable: true })
    if (!window.dispatchEvent(ev)) return
  }
  const el = document.getElementById('book') || document.querySelector('.qbk')
  if (el) el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
}

/** A weekday's name in the page's language (0 = Sunday). */
export function dayName(day, locale, style = 'long') {
  try { return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + day))) } catch { return String(day) }
}

export const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** "today 14:30", "tomorrow 10:00", "Thursday 09:00" for a date that is in_days away. */
export function whenText(t, locale, date, time, inDays) {
  if (inDays === 0) return t('today {time}', { time })
  if (inDays === 1) return t('tomorrow {time}', { time })
  return `${dayName(new Date(`${date}T12:00:00Z`).getUTCDay(), locale)} ${time}`
}
