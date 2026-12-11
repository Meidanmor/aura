<template>
  <div v-if="bp" class="bkp" :class="{ 'bkp--card': d.card === true, 'bkp--wide': d.wide === true }" :style="vars">
    <div v-if="s.loading" class="bkp-wait"><q-spinner color="secondary" size="3em" /></div>

    <div v-else-if="s.error && !b" class="bkp-card">
      <h1 class="text-h5 bkp-title" :class="titleText.class" :style="titleText.style">{{ t('This link doesn\'t work') }}</h1>
      <p :class="bodyText.class" :style="bodyText.style">{{ s.error }}</p>
      <q-btn color="secondary" no-caps :label="storeLabel" to="/" />
    </div>

    <div v-else-if="b" class="bkp-card" :class="bodyText.class" :style="bodyText.style">
      <p class="bkp-status" :class="`is-${b.status}`">{{ bp.statusText.value }}</p>
      <h1 class="text-h5 q-my-sm bkp-title" :class="titleText.class" :style="titleText.style">{{ b.service }}</h1>

      <!-- "Are you coming?": the service asks before the appointment -->
      <div v-if="b.can_answer && on('show_coming') && !s.moving && !s.cancelling" class="bkp-box bkp-ask">
        <template v-if="!s.saying">
          <b class="bkp-ask-title">{{ t('Are you coming?') }}</b>
          <span v-if="bp.answerUntil.value" class="bkp-note">{{ t('Please answer by {when}.', { when: bp.answerUntil.value }) }}</span>
          <div class="bkp-actions">
            <q-btn color="secondary" no-caps unelevated :loading="s.busy" :label="d.coming_label || t('Yes, I\'m coming')" @click="bp.answer('coming')" />
            <q-btn outline color="negative" no-caps :disable="s.busy" :label="t('I can\'t make it')" @click="s.saying = true" />
          </div>
        </template>
        <template v-else>
          <b>{{ t('Cancel this booking?') }}</b>
          <p v-if="b.paid" class="bkp-note">{{ b.refund === 'full' ? t('Your payment is refunded to the card you paid with.') : t('The payment isn\'t refunded.') }}</p>
          <div class="bkp-actions">
            <q-btn color="negative" no-caps unelevated :loading="s.busy" :label="t('Yes, cancel it')" @click="bp.answer('not_coming')" />
            <q-btn flat no-caps :label="t('Back')" @click="s.saying = false" />
          </div>
        </template>
      </div>
      <p v-else-if="b.status === 'confirmed' && b.confirm === 'yes'" class="bkp-note">✓ {{ t('You confirmed you\'re coming.') }}</p>

      <dl class="bkp-rows">
        <template v-for="r in rows" :key="r.kind || r.k">
          <dt>{{ r.k }}</dt>
          <dd>
            <a v-if="r.link" :href="r.v" target="_blank" rel="noopener">{{ r.v }}</a><template v-else>{{ r.v }}</template>
            <a v-if="r.kind === 'place' && mapLink" class="bkp-map" :href="mapLink" target="_blank" rel="noopener">{{ t('Open in Maps') }}</a>
          </dd>
        </template>
      </dl>

      <!-- Phase 6b: the service's form, filled in before the visit (the email's link adds ?form=1). -->
      <div v-if="b.form && !['cancelled', 'expired'].includes(b.status) && !s.moving && !s.cancelling" id="bkp-form" ref="formBox" class="bkp-box bkp-form">
        <p v-if="b.form.done" class="bkp-note bkp-ok">✓ {{ t('"{name}" is signed. Thank you!', { name: b.form.name }) }}</p>
        <template v-else-if="b.form.fields">
          <b>{{ t('Please fill in before your visit') }}</b>
          <BookingFormFill :form="b.form.fields" :busy="s.busy" :problem="s.formError" @submit="bp.sign($event)" />
        </template>
      </div>

      <div v-if="on('show_calendar') && ['confirmed', 'pending'].includes(b.status) && !s.moving && !s.cancelling" class="bkp-adds">
        <span>{{ t('Add to your calendar:') }}</span>
        <a :href="b.google" target="_blank" rel="noopener">Google</a>
        <a :href="b.outlook" target="_blank" rel="noopener">Outlook</a>
        <a v-if="b.ics" :href="b.ics">{{ t('Apple / other') }}</a>
      </div>

      <p v-if="s.notice" class="bkp-notice" role="status">{{ s.notice }}</p>
      <p v-if="s.error" class="bkp-problem" role="alert">{{ s.error }}</p>

      <!-- Move -->
      <div v-if="s.moving" class="bkp-box">
        <b>{{ t('Choose a new time') }}</b>
        <div class="bkp-days">
          <button v-for="day in bp.openDays.value" :key="day" type="button" class="bkp-day" :class="{ on: day === s.date }" :aria-pressed="day === s.date" @click="s.date = day">
            <small>{{ dayPart(day, 'short') }}</small><b>{{ Number(day.slice(8)) }}</b>
          </button>
        </div>
        <p v-if="s.loadingTimes" class="bkp-note">{{ t('Looking for free times…') }}</p>
        <p v-else-if="!bp.openDays.value.length" class="bkp-note">{{ t('No free times in the next weeks. Please contact us.') }}</p>
        <div v-if="s.date" class="bkp-times">
          <button v-for="x in s.days[s.date] || []" :key="x.start" type="button" class="bkp-time" :class="{ on: s.pick === x.start }" :aria-pressed="s.pick === x.start" @click="s.pick = x.start">{{ x.time }}</button>
        </div>
        <div class="bkp-actions">
          <q-btn color="secondary" no-caps unelevated :disable="!s.pick || s.busy" :loading="s.busy" :label="t('Move my booking')" @click="bp.doMove()" />
          <q-btn flat no-caps :label="t('Back')" @click="s.moving = false" />
        </div>
      </div>

      <!-- Cancel -->
      <div v-else-if="s.cancelling" class="bkp-box">
        <b>{{ t('Cancel this booking?') }}</b>
        <p v-if="b.paid" class="bkp-note">{{ b.refund === 'full' ? t('Your payment is refunded to the card you paid with.') : t('The payment isn\'t refunded.') }}</p>
        <div class="bkp-actions">
          <q-btn color="negative" no-caps unelevated :loading="s.busy" :label="t('Yes, cancel it')" @click="bp.doCancel()" />
          <q-btn flat no-caps :label="t('Keep my booking')" @click="s.cancelling = false" />
        </div>
      </div>

      <div v-else-if="['confirmed', 'pending', 'requested'].includes(b.status) && (on('show_move') || on('show_cancel'))" class="bkp-actions">
        <q-btn v-if="b.can_move && on('show_move')" outline color="secondary" no-caps :label="d.move_label || t('Move to another time')" @click="bp.startMove()" />
        <q-btn v-if="b.can_cancel && on('show_cancel')" flat color="negative" no-caps :label="d.cancel_label || t('Cancel booking')" @click="s.cancelling = true" />
        <p v-if="!b.can_cancel" class="bkp-note">{{ t('It\'s less than {n} hours before your booking, so it can\'t be changed online. Please contact us.', { n: b.cancel_hours }) }}</p>
      </div>

      <div v-if="againUrl || on('show_store')" class="bkp-actions q-mt-md">
        <q-btn v-if="againUrl" color="secondary" unelevated no-caps :label="d.again_label || t('Book again')" v-bind="linkProps(againUrl)" />
        <q-btn v-if="on('show_store')" flat no-caps color="secondary" :label="storeLabel" to="/" />
      </div>

      <!-- Phase 6b: "Stop these messages" (the link in a come-back message adds ?care=stop: asked here, never stopped by a link scanner). -->
      <!-- News and offers: the same switch as in My bookings, both ways (engine 1.5.0). -->
      <label v-if="b.news && (b.news.show || b.news.on)" id="bkp-care" class="bkp-box bkp-news">
        <input type="checkbox" role="switch" :checked="b.news.on" :disabled="s.busy" @change="bp.care(b.news.on ? 'optout' : 'news_on')">
        <span>{{ b.news.text }}</span>
      </label>
      <div v-else-if="b.care && (b.care.stopped || careAsk)" id="bkp-care" class="bkp-box bkp-care">
        <template v-if="b.care.stopped">
          <span class="bkp-note">{{ t('You don\'t get our reminders and news.') }}</span>
          <q-btn flat no-caps color="secondary" :loading="s.busy" :label="t('Send them again')" @click="bp.care('optin')" />
        </template>
        <template v-else>
          <b>{{ t('Stop our reminders and news?') }}</b>
          <span class="bkp-note">{{ t('Your booking messages (confirmations, reminders) still come.') }}</span>
          <div class="bkp-actions">
            <q-btn color="secondary" no-caps unelevated :loading="s.busy" :label="t('Yes, stop them')" @click="bp.care('optout')" />
          </div>
        </template>
      </div>

      <p v-if="contactShown" class="bkp-contact">
        {{ t('Questions?') }}
        <a v-if="b.contact.phone" :href="`tel:${b.contact.phone.replace(/[^\d+]/g, '')}`" dir="ltr">{{ b.contact.phone }}</a>
        <template v-if="b.contact.phone && b.contact.email"> · </template>
        <a v-if="b.contact.email" :href="`mailto:${b.contact.email}`" dir="ltr">{{ b.contact.email }}</a>
      </p>
    </div>
  </div>
</template>

<script setup>
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n, currentLocale } from 'src/i18n/index.js'
import BookingFormFill from 'components/booking/BookingFormFill.vue'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { inkOn } from 'src/utils/on-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'

/**
 * "Booking Details" (the booking page, Store builder → Shop pages → Booking page): the booking the page
 * loaded from its email link, in every state (confirmed, waiting for "I'm coming", requested, waiting for
 * payment, moving, cancelled, past). What can be done follows Appointments; the block only chooses
 * which buttons and details show, their texts and the look.
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const bp = inject('bookingPage', null)
const s = bp?.s || {}
const b = computed(() => bp?.s.b || null)
// The switches that are on unless the owner turned them off, and the ones off until turned on.
const OFF_FIRST = ['show_again', 'show_map', 'show_contact']
const on = (key) => (OFF_FIRST.includes(key) ? d.value[key] === true : d.value[key] !== false)

// Phase 6b: ?care=stop asks to stop the come-back messages; ?form=1 scrolls to the form (its own card shows it).
const route = useRoute()
const careAsk = ref(false)
const formBox = ref(null)
onMounted(() => { careAsk.value = route.query.care === 'stop' })
watch(() => !!b.value?.form && !b.value.form.done, (open) => {
  if (open && route.query.form) setTimeout(() => formBox.value?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 150)
})

const rows = computed(() => (b.value?.rows || []).filter((r) => {
  if (r.kind === 'form') return false
  if (r.kind === 'staff' && !on('show_staff')) return false
  if ((r.kind === 'paid' || r.kind === 'rest') && !on('show_price')) return false
  return true
}))
// "Open in Maps": a booking at a place that's still ahead.
const mapLink = computed(() => {
  const x = b.value
  if (!x || !on('show_map') || !x.place || !['business', 'customer'].includes(x.place_type)) return ''
  if (!['confirmed', 'pending', 'requested'].includes(x.status)) return ''
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.place)}`
})
const againUrl = computed(() => {
  const x = b.value
  if (!x || !on('show_again') || !['cancelled', 'done', 'noshow'].includes(x.status)) return ''
  return String(d.value.again_url || x.again || '')
})
const linkProps = (url) => (url.startsWith('/') && !url.startsWith('//') ? { to: url } : { href: url, target: '_blank', rel: 'noopener' })
const contactShown = computed(() => on('show_contact') && !!(b.value?.contact?.phone || b.value?.contact?.email))
const storeLabel = computed(() => d.value.store_label || t('Go to the store'))
const dayPart = (ymd, weekday) => new Date(`${ymd}T12:00:00`).toLocaleDateString(currentLocale(), { weekday })

const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))
const vars = computed(() => {
  const v = {}
  const accent = resolveGlobalColor(d.value.accent || '')
  if (accent) v['--bkp-accent'] = accent
  const ink = d.value.accent ? inkOn(d.value.accent) : ''
  if (ink) v['--bkp-on'] = ink
  return v
})
</script>

<style>
.bkp { display: flex; justify-content: center; --bkp-accent: var(--q-secondary); --bkp-line: rgba(127, 127, 127, .3); --bkp-line: color-mix(in srgb, currentColor 22%, transparent); }
.bkp-wait { padding: 48px 0; display: flex; justify-content: center; width: 100%; }
.bkp-card { width: 100%; max-width: 560px; display: grid; gap: 10px; padding-block: 24px; }
.bkp--wide .bkp-card { max-width: 820px; }
.bkp--card .bkp-card { border: 1px solid var(--bkp-line); border-radius: 16px; padding: 24px; }
.bkp-title { margin-top: 0; }
.bkp-status { margin: 0; font-weight: 600; color: var(--q-secondary); }
.bkp-status.is-cancelled { color: var(--q-negative); }
.bkp-ask { border-color: var(--q-secondary); }
.bkp-ask-title { font-size: 1.15em; }
.bkp-rows { display: grid; grid-template-columns: minmax(90px, 30%) minmax(0, 1fr); gap: 8px 12px; margin: 0; }
.bkp-rows dt { opacity: .7; }
.bkp-rows dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.bkp-map { display: inline-block; margin-inline-start: 8px; font-weight: 400; color: inherit; text-decoration: underline; text-underline-offset: 3px; }
.bkp-adds { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: .9em; }
.bkp-adds a { border: 1px solid var(--bkp-line); border-radius: 8px; padding: 6px 12px; color: inherit; text-decoration: none; font-weight: 600; }
.bkp-box { border: 1px solid var(--bkp-line); border-radius: 14px; padding: 14px; display: grid; gap: 10px; }
.bkp-news { grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 12px; cursor: pointer; line-height: 1.5; margin-top: 16px; }
.bkp-news input { width: 22px; height: 22px; margin: 1px 0 0; accent-color: var(--q-secondary); }
.bkp-days { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; }
.bkp-day { flex: none; width: 54px; border: 1px solid var(--bkp-line); border-radius: 12px; padding: 6px 0; background: transparent; color: inherit; display: grid; font: inherit; cursor: pointer; }
.bkp-day b { font-size: 1.15em; font-variant-numeric: tabular-nums; }
.bkp-day small { font-size: .7em; opacity: .7; }
.bkp-day.on, .bkp-time.on { background: var(--bkp-accent); border-color: var(--bkp-accent); color: var(--bkp-on, var(--q-on-secondary, #fff)); }
.bkp-times { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 6px; }
.bkp-time { border: 1px solid var(--bkp-line); border-radius: 10px; padding: 8px 4px; background: transparent; color: inherit; font: inherit; font-variant-numeric: tabular-nums; cursor: pointer; }
.bkp-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.bkp-note { margin: 0; font-size: .9em; opacity: .75; }
.bkp-notice { margin: 0; font-weight: 600; }
.bkp-problem { margin: 0; color: var(--q-negative); }
.bkp-contact { margin: 4px 0 0; font-size: .9em; opacity: .85; }
.bkp-contact a { color: inherit; font-weight: 600; }
</style>
