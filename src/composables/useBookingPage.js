/**
 * The booking page (/booking/<id>?k=<key>, Store builder → Shop pages → Booking page): the booking
 * from its email link and what the customer can do with it. BookingPage.vue makes one and provides
 * it ('bookingPage'); the Booking Details and Message For This Service blocks draw it.
 *
 * Browser only (free times change every minute, and the key is in the address). In the Store
 * builder's preview there's no real booking: `sample` makes one up from the dashboard's choice of
 * service and state (config.preview_booking), and the buttons only change that sample.
 */
import { computed, reactive, watch } from 'vue'
import { bookingApi, failText, ymdIn } from 'src/composables/useBooking.js'
import { currentLocale, t as i18nT } from 'src/i18n/index.js'
import { noteBooking } from 'src/utils/booking-mine.js'

const STATUS = {
  requested: 'Your request is waiting for the store',
  confirmed: 'Your booking is confirmed',
  pending: 'Waiting for your payment',
  done: 'This booking has passed',
  noshow: 'This booking has passed',
  cancelled: 'This booking was cancelled',
}

export function useBookingPage() {
  const s = reactive({
    b: null, loading: true, error: '', notice: '', busy: false,
    sample: false,
    // The customer's steps on the page: answering "Are you coming?", moving, cancelling.
    saying: false, moving: false, cancelling: false,
    // Phase 6b: the form's own problem line.
    formError: '',
    days: {}, date: '', pick: '', loadingTimes: false,
  })
  let id = 0
  let key = ''
  const t = (text, vars) => i18nT(text, vars)

  async function load(bookingId, bookingKey) {
    id = Number(bookingId) || 0
    key = String(bookingKey || '')
    s.loading = true
    const res = await bookingApi.manage(id, key)
    s.b = res.ok ? res.data : null
    // Going on to book from here: the form asks whether to move this one instead (this tab only).
    if (res.ok) noteBooking(id, key)
    if (!res.ok) s.error = failText(res, res.status === 0 || res.status >= 500 ? t('Something went wrong. Please try again.') : t('This link doesn\'t open a booking. Check the link in your email.'))
    s.loading = false
  }

  /* ---------- the preview's made-up booking ---------- */
  function showSample(preview = {}) {
    s.sample = true
    s.loading = false
    s.error = ''
    s.notice = ''
    s.saying = false
    s.cancelling = false
    const state = preview.state || 'confirmed'
    const svc = preview.service || {}
    const minutes = Number(svc.duration) || 60
    const day = new Date()
    day.setDate(day.getDate() + (state === 'past' ? -9 : 5))
    day.setHours(10, 30, 0, 0)
    const when = day.toLocaleDateString(currentLocale(), { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + day.toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit' })
    const rows = [
      { kind: 'service', k: t('Service'), v: svc.name || t('Sample service') },
      { kind: 'when', k: t('When'), v: `${when} (${t('{n} minutes', { n: minutes })})` },
      { kind: 'staff', k: t('With'), v: svc.staff_name || t('Noa') },
      ...(svc.place === 'video' ? [] : [{ kind: 'place', k: t('Where'), v: t('12 Herzl St, Tel Aviv') }]),
      ...(Number(svc.price) > 0 ? [{ kind: 'paid', k: t('Paid'), v: String(svc.price_text || svc.price) }] : []),
    ]
    const status = { confirmed: 'confirmed', ask: 'confirmed', moving: 'confirmed', cancelled: 'cancelled', past: 'done' }[state] || 'confirmed'
    const live = status === 'confirmed'
    s.b = {
      id: 1048, sample: true, status, service: svc.name || t('Sample service'), service_id: Number(svc.id) || 0, staff_id: Number(svc.staff?.[0]) || 0,
      rows, confirm: state === 'confirmed' && svc.confirm ? 'yes' : '', can_answer: state === 'ask', answer_until: '',
      can_move: live, can_cancel: live, cancel_hours: 24, paid: Number(svc.price) > 0, refund: 'full',
      google: '#', outlook: '#', ics: '#', page_message: String(svc.page_message || ''), place_type: svc.place || 'business',
      place: svc.place === 'video' ? '' : t('12 Herzl St, Tel Aviv'), contact: { phone: '03-555-0142', email: 'hello@example.com' },
      again: '/', tz: '', seats: 1,
    }
    s.moving = false
    if (state === 'moving') sampleMove()
  }
  function sampleMove() {
    const days = {}
    const now = new Date()
    for (let i = 1; i <= 8; i++) {
      const d = new Date(now.getTime() + i * 86400000)
      if (i % 4 === 0) continue
      days[ymdIn(d, '')] = ['09:00', '10:30', '12:00', '14:30', '16:00'].map((time) => ({ start: `${ymdIn(d, '')}T${time}`, time }))
    }
    s.days = days
    s.date = Object.keys(days)[0] || ''
    s.pick = ''
    s.moving = true
  }

  /* ---------- what the customer does ---------- */
  const statusText = computed(() => t(STATUS[s.b?.status] || 'Your booking'))
  const answerUntil = computed(() => (s.b?.answer_until ? new Date(s.b.answer_until).toLocaleString(currentLocale(), { timeZone: s.b.tz || undefined, weekday: 'long', hour: '2-digit', minute: '2-digit' }) : ''))
  const openDays = computed(() => Object.keys(s.days).filter((k) => s.days[k]?.length))
  watch(() => s.date, () => { s.pick = '' })

  function sampleDone(status, notice) {
    s.b = { ...s.b, status, can_answer: false, can_move: status === 'confirmed', can_cancel: status === 'confirmed', confirm: notice === 'coming' ? 'yes' : s.b.confirm }
    s.notice = notice === 'coming' ? t('Thanks! See you then.') : notice === 'moved' ? t('Done. We emailed you the new time.') : t('Your booking is cancelled.')
    s.saying = false
    s.moving = false
    s.cancelling = false
  }

  async function answer(action) {
    if (s.sample) return sampleDone(action === 'coming' ? 'confirmed' : 'cancelled', action === 'coming' ? 'coming' : 'cancelled')
    s.busy = true
    s.error = ''
    const res = await bookingApi.act(id, key, action)
    s.busy = false
    if (!res.ok) { s.error = failText(res, t('Something went wrong. Please try again.')); return }
    s.b = res.data
    s.saying = false
    s.notice = action === 'coming' ? t('Thanks! See you then.') : t('Your booking is cancelled.')
  }

  async function startMove() {
    s.error = ''
    if (s.sample) return sampleMove()
    s.moving = true
    s.loadingTimes = true
    const from = ymdIn(new Date(), s.b.tz)
    const to = ymdIn(new Date(Date.now() + 27 * 86400000), s.b.tz)
    const res = await bookingApi.times(s.b.service_id, from, to, s.b.seats)
    s.days = res.ok ? (res.data?.days || {}) : {}
    s.date = openDays.value[0] || ''
    s.loadingTimes = false
  }

  async function doMove() {
    if (s.sample) return sampleDone('confirmed', 'moved')
    s.busy = true
    s.error = ''
    const res = await bookingApi.act(id, key, 'move', s.pick)
    s.busy = false
    if (!res.ok) { s.error = failText(res, t('Something went wrong. Please try again.')); return }
    s.b = res.data
    s.moving = false
    s.notice = t('Done. We emailed you the new time.')
  }

  async function doCancel() {
    if (s.sample) return sampleDone('cancelled', 'cancelled')
    s.busy = true
    s.error = ''
    const res = await bookingApi.act(id, key, 'cancel')
    s.busy = false
    if (!res.ok) { s.error = failText(res, t('Something went wrong. Please try again.')); return }
    s.b = res.data
    s.cancelling = false
    s.notice = t('Your booking is cancelled.')
  }

  /* ---------- phase 6b: the form before the visit, the come-back messages ---------- */
  async function sign(form) {
    if (s.sample) { s.b = { ...s.b, form: { ...(s.b.form || {}), done: true, fields: null } }; s.notice = t('Thank you! Your form was sent.'); return }
    s.busy = true
    s.formError = ''
    const res = await bookingApi.sign(id, key, form)
    s.busy = false
    if (!res.ok) { s.formError = failText(res, t('Something went wrong. Please try again.')); return }
    s.b = res.data
    s.notice = t('Thank you! Your form was sent.')
  }
  async function care(action) {
    if (s.sample) return
    s.busy = true
    s.error = ''
    let lang = ''
    try { lang = document.documentElement.lang || '' } catch { /* no document */ }
    const res = await bookingApi.care(id, key, action, lang)
    s.busy = false
    if (!res.ok) { s.error = failText(res, t('Something went wrong. Please try again.')); return }
    s.b = res.data
    s.notice = action === 'news_on' ? t('We\'ll tell you when there\'s something new.') : action === 'optout' ? t('Done. We won\'t send you these messages any more.') : t('Done. You\'ll get our messages again.')
  }

  return { s, load, showSample, statusText, answerUntil, openDays, answer, startMove, doMove, doCancel, sign, care }
}
