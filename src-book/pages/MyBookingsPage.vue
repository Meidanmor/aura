<template>
  <div class="container bk-mine">
    <h1 class="bk-mine__title">{{ t('My bookings') }}</h1>

    <div v-if="!ready" class="bk-mine__wait" role="status"><span class="bk-mine__spin" aria-hidden="true" />{{ t('One moment…') }}</div>

    <!-- Signed out: an email link / code, or an SMS code when the business offers it. -->
    <section v-else-if="!me" class="bk-card bk-sign" aria-labelledby="bk-sign-h">
      <h2 id="bk-sign-h" class="bk-card__h">{{ step === 'code' ? t('Enter your code') : t('See your bookings') }}</h2>
      <p v-if="problem" class="bk-problem" role="alert">{{ problem }}</p>
      <form v-if="step === 'contact'" class="bk-form" @submit.prevent="send">
        <div v-if="cfg.sms" class="bk-tabs" role="radiogroup" :aria-label="t('Sign in with')">
          <button type="button" role="radio" :aria-checked="via === 'email'" :class="{ on: via === 'email' }" @click="via = 'email'">{{ t('Email') }}</button>
          <button type="button" role="radio" :aria-checked="via === 'sms'" :class="{ on: via === 'sms' }" @click="via = 'sms'">{{ t('Text message') }}</button>
        </div>
        <p class="bk-muted">{{ via === 'sms' ? t('We\'ll text a code to the phone number you booked with.') : t('We\'ll email a link and a code to the address you booked with. No password needed.') }}</p>
        <label v-if="via === 'email'" class="bk-field">
          <span>{{ t('Email') }}</span>
          <input v-model.trim="email" type="email" inputmode="email" autocomplete="email" dir="ltr" required>
        </label>
        <label v-else class="bk-field">
          <span>{{ t('Phone') }}</span>
          <input v-model.trim="phone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" required>
        </label>
        <button type="submit" class="bk-btn" :disabled="busy">{{ busy ? t('One moment…') : via === 'sms' ? t('Text me a code') : t('Email me a link') }}</button>
      </form>
      <form v-else class="bk-form" @submit.prevent="verifyCode">
        <p class="bk-muted">{{ via === 'sms' ? t('If {who} booked with us, a code is on its way. It works for 10 minutes.', { who: phone }) : t('If {who} booked with us, an email is on its way. Press its button, or type the code here.', { who: email }) }}</p>
        <label class="bk-field">
          <span>{{ t('6-digit code') }}</span>
          <input v-model="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*" maxlength="7" dir="ltr" class="bk-code" required>
        </label>
        <button type="submit" class="bk-btn" :disabled="busy">{{ busy ? t('One moment…') : t('Continue') }}</button>
        <div class="bk-row">
          <button type="button" class="bk-link" :disabled="busy" @click="send">{{ t('Send again') }}</button>
          <button type="button" class="bk-link" @click="step = 'contact'; problem = ''">{{ via === 'sms' ? t('Use another number') : t('Use another email') }}</button>
        </div>
      </form>
    </section>

    <!-- Signed in. -->
    <template v-else>
      <p class="bk-muted bk-hello">{{ t('Signed in as {who}', { who: me.customer.email || me.customer.phone }) }}</p>
      <p v-if="problem" class="bk-problem" role="alert">{{ problem }}</p>

      <!-- Phase 6a: their packages (punch cards). -->
      <section v-if="passes.length" class="bk-sec" aria-labelledby="bk-pass-h">
        <h2 id="bk-pass-h" class="bk-sec__h">{{ t('Your packages') }}</h2>
        <ul class="bk-list">
          <li v-for="p in passes" :key="p.id" class="bk-card bk-item">
            <div class="bk-item__top">
              <b class="bk-item__svc">{{ p.package }}</b>
              <span class="bk-pill is-confirmed">{{ tn('{n} session left', '{n} sessions left', p.left) }}</span>
            </div>
            <div class="bk-muted">{{ t('Code') }}: <b dir="ltr" class="bk-code">{{ p.code }}</b></div>
            <div v-if="p.expires" class="bk-muted">{{ t('Good until {date}', { date: new Date(p.expires + 'T12:00:00').toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) }) }}</div>
            <router-link :to="`/?pass=${encodeURIComponent(p.code)}#book`" class="bk-link">{{ t('Book with it') }}</router-link>
          </li>
        </ul>
      </section>

      <section class="bk-sec" aria-labelledby="bk-up-h">
        <h2 id="bk-up-h" class="bk-sec__h">{{ t('Coming up') }}</h2>
        <p v-if="!me.upcoming.length" class="bk-muted">{{ t('Nothing booked right now.') }} <router-link to="/" class="bk-link">{{ t('Book an appointment') }}</router-link></p>
        <ul v-else class="bk-list">
          <li v-for="b in me.upcoming" :key="b.id" class="bk-card bk-item">
            <div class="bk-item__top">
              <b class="bk-item__svc">{{ b.service }}</b>
              <span class="bk-pill" :class="`is-${b.status}`">{{ statusText(b) }}</span>
            </div>
            <div class="bk-item__when">{{ whenText(b) }}</div>
            <div v-if="b.staff" class="bk-muted">{{ t('With {name}', { name: b.staff }) }}</div>
            <div v-if="b.place" class="bk-muted">{{ b.place }}</div>
            <div v-if="b.video" class="bk-muted"><a :href="b.video" target="_blank" rel="noopener" class="bk-link">{{ t('Join the video call') }}</a></div>
            <div class="bk-adds">
              <span>{{ t('Add to your calendar:') }}</span>
              <a v-if="b.google" :href="b.google" target="_blank" rel="noopener">Google</a>
              <a v-if="b.outlook" :href="b.outlook" target="_blank" rel="noopener">Outlook</a>
              <a v-if="b.ics" :href="b.ics">{{ t('Apple / other') }}</a>
            </div>
            <div v-if="asking !== b.id" class="bk-row">
              <router-link v-if="b.can_move && b.manage" :to="b.manage" class="bk-btn bk-btn--quiet">{{ t('Change time') }}</router-link>
              <button v-if="b.can_cancel" type="button" class="bk-btn bk-btn--quiet" @click="asking = b.id">{{ t('Cancel') }}</button>
              <span v-if="!b.can_cancel && !b.can_move" class="bk-muted">{{ t('To change this booking, please contact us.') }}</span>
            </div>
            <div v-else class="bk-confirm" role="group" :aria-label="t('Cancel this booking?')">
              <span>{{ t('Cancel this booking?') }}</span>
              <button type="button" class="bk-btn bk-btn--danger" :disabled="busy" @click="cancel(b)">{{ busy ? t('One moment…') : t('Yes, cancel') }}</button>
              <button type="button" class="bk-link" @click="asking = 0">{{ t('Keep it') }}</button>
            </div>
          </li>
        </ul>
      </section>

      <!-- News and offers: on or off at once, for SMS and email together (0.292.0). -->
      <label v-if="me.news" class="bk-card bk-news">
        <input type="checkbox" role="switch" :checked="me.news.on" :disabled="busy" @change="setNews">
        <span>{{ me.news.text }}</span>
      </label>

      <!-- Alerts on this phone. -->
      <section v-if="cfg.push && pushState !== 'no'" class="bk-card bk-alerts" aria-labelledby="bk-al-h">
        <h2 id="bk-al-h" class="bk-card__h">{{ t('Alerts on this phone') }}</h2>
        <template v-if="pushState === 'install'">
          <p class="bk-muted">{{ t('On iPhone, alerts work once you add us to your home screen. Open My bookings from there and turn them on.') }}</p>
          <button v-if="installable" type="button" class="bk-btn" @click="startInstall">{{ t('Add to home screen') }}</button>
        </template>
        <template v-else-if="pushState === 'blocked'">
          <p class="bk-muted">{{ t('Alerts are blocked for this site. You can allow them in your browser\'s settings.') }}</p>
        </template>
        <template v-else>
          <p class="bk-muted">{{ alertsAreOn ? t('On. We\'ll send a reminder before each visit, and let you know if anything changes.') : t('Get a reminder before each visit, and news if anything changes.') }}</p>
          <button type="button" class="bk-btn" :class="{ 'bk-btn--quiet': alertsAreOn }" :disabled="busy" @click="toggleAlerts">{{ alertsAreOn ? t('Turn off') : t('Turn on alerts') }}</button>
        </template>
      </section>
      <InstallAsk v-else place="account" :allowed="true" />

      <section v-if="me.past.length" class="bk-sec" aria-labelledby="bk-past-h">
        <h2 id="bk-past-h" class="bk-sec__h">{{ t('Past bookings') }}</h2>
        <ul class="bk-list bk-list--past">
          <li v-for="b in me.past" :key="b.id" class="bk-past">
            <div>
              <b>{{ b.service }}</b>
              <div class="bk-muted">{{ whenText(b) }} · {{ statusText(b) }}</div>
            </div>
            <a v-if="b.book_again" :href="b.book_again" class="bk-btn bk-btn--quiet">{{ t('Book again') }}</a>
          </li>
        </ul>
      </section>

      <div class="bk-row bk-out">
        <button type="button" class="bk-link" @click="signOut(false)">{{ t('Sign out') }}</button>
        <button type="button" class="bk-link" @click="signOut(true)">{{ t('Sign out on every device') }}</button>
      </div>
    </template>
  </div>
</template>

<script setup>
/**
 * Openly Bookings: "My bookings" (/my-bookings), phase 4. No password: the customer signs in with the link or
 * code we email (or an SMS code when the business offers it), then sees what's coming up and what's past,
 * cancels by the business's rules, changes the time on the booking page, adds visits to a calendar, books
 * the same service again, and turns on alerts on this phone. Everything loads in the browser (the page's
 * server render is the "one moment" line).
 */
import { onMounted, ref } from 'vue'
import { useMeta } from 'quasar'
import { useRoute, useRouter } from 'vue-router'
import { useI18n, currentLocale } from 'src/i18n/index.js'
import InstallAsk from 'src/components/app/InstallAsk.vue'
import { canInstall, startInstall } from 'src/services/install.js'
import { dropBooking, noteBooking } from 'src/utils/booking-mine.js'
import { customerApi, customerConfig, pushSupport, alertsOn, turnAlertsOn, turnAlertsOff } from '../services/bk-customer.js'

const { t, tn } = useI18n()
const route = useRoute()
const router = useRouter()
useMeta({ title: t('My bookings'), meta: { robots: { name: 'robots', content: 'noindex, nofollow', key: 'robots' } } })

const ready = ref(false)
const me = ref(null)
const cfg = ref({ sms: false, push: false })
const step = ref('contact')
const via = ref('email')
const email = ref('')
const phone = ref('')
const code = ref('')
const busy = ref(false)
const problem = ref('')
const asking = ref(0)
const pushState = ref('no')
const alertsAreOn = ref(false)
const installable = ref(false)

const failText = (res, fallback) => String(res?.data?.message || '') || (res?.status === 0 ? t('No connection. Check your internet and try again.') : fallback)

const passes = ref([])
async function load() {
  const res = await customerApi.me()
  me.value = res.ok && res.data?.customer ? res.data : null
  // Going on to book from here: the booking form asks whether to move one of these instead (this tab only).
  for (const b of [...(me.value?.upcoming || [])].reverse()) if (b.key) noteBooking(b.id, b.key)
  if (me.value) customerApi.passes().then((r) => { passes.value = r.ok ? (r.data?.passes || []) : [] })
  if (res.ok && res.data && 'sms' in res.data) cfg.value = { ...cfg.value, sms: !!res.data.sms }
  if (me.value) {
    pushState.value = pushSupport()
    alertsAreOn.value = await alertsOn()
    installable.value = canInstall()
  }
}

onMounted(async () => {
  cfg.value = await customerConfig()
  const token = typeof route.query.signin === 'string' ? route.query.signin : ''
  if (token) {
    // The email's button: one use; the address loses the token right away.
    router.replace({ path: route.path, query: {} }).catch(() => {})
    const res = await customerApi.verify({ token })
    if (!res.ok) problem.value = failText(res, res.status >= 500 ? t('Something went wrong. Please try again.') : t('This link has expired. Ask for a new one.'))
  }
  await load()
  ready.value = true
})

async function send() {
  busy.value = true
  problem.value = ''
  const res = await customerApi.start(via.value === 'sms' ? { phone: phone.value } : { email: email.value })
  busy.value = false
  if (!res.ok) { problem.value = failText(res, t('Something went wrong. Please try again.')); return }
  code.value = ''
  step.value = 'code'
}

async function verifyCode() {
  busy.value = true
  problem.value = ''
  const res = await customerApi.verify({ ...(via.value === 'sms' ? { phone: phone.value } : { email: email.value }), code: code.value.replace(/\D/g, '') })
  if (!res.ok) { busy.value = false; problem.value = failText(res, t('That code isn\'t right. Check it and try again.')); return }
  await load()
  busy.value = false
  step.value = 'contact'
}

async function cancel(b) {
  busy.value = true
  problem.value = ''
  const res = await customerApi.cancel(b.id)
  busy.value = false
  asking.value = 0
  if (res.status === 401) { me.value = null; return }
  if (!res.ok) { problem.value = failText(res, t('Something went wrong. Please try again.')); return }
  me.value = res.data
}

async function setNews(e) {
  busy.value = true
  problem.value = ''
  const want = !me.value.news.on
  const res = await customerApi.news(want, document.documentElement.lang || '')
  busy.value = false
  if (res.status === 401) { me.value = null; return }
  if (res.ok && res.data?.text) me.value = { ...me.value, news: res.data }
  else problem.value = failText(res, t('Something went wrong. Please try again.'))
  // The box shows what was saved, whatever was clicked.
  if (e?.target && me.value) e.target.checked = !!me.value.news.on
}

async function toggleAlerts() {
  busy.value = true
  problem.value = ''
  if (alertsAreOn.value) {
    await turnAlertsOff()
    alertsAreOn.value = false
  } else {
    const r = await turnAlertsOn()
    if (r === 'on') alertsAreOn.value = true
    else if (r === 'denied') pushState.value = 'blocked'
    else problem.value = t('Alerts couldn\'t be turned on here. Please try again later.')
  }
  busy.value = false
}

async function signOut(all) {
  await customerApi.signOut(all)
  dropBooking()
  me.value = null
  step.value = 'contact'
}

const STATUS = { confirmed: 'Booked', requested: 'Waiting for approval', pending: 'Waiting for payment', cancelled: 'Cancelled', done: 'Done', noshow: 'Missed' }
const statusText = (b) => t(STATUS[b.status] || 'Booked')
function whenText(b) {
  try {
    return new Intl.DateTimeFormat(currentLocale() || undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: b.tz || undefined }).format(new Date(b.start))
  } catch {
    return b.local
  }
}
</script>

<style scoped>
.bk-mine { max-width: 672px; margin-block: 40px 64px; margin-inline: auto; padding-inline: 16px; box-sizing: border-box; width: 100%; display: grid; gap: 18px; }
.bk-mine__title { margin: 0; font-size: clamp(26px, 4vw, 36px); line-height: 1.2; }
.bk-mine__wait { display: flex; align-items: center; gap: 10px; opacity: 0.75; }
.bk-mine__spin { width: 18px; height: 18px; border-radius: 50%; border: 2px solid currentColor; border-inline-end-color: transparent; animation: bk-spin 0.8s linear infinite; }
@keyframes bk-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .bk-mine__spin { animation: none; } }
.bk-card { border: 1px solid color-mix(in srgb, currentColor 14%, transparent); border-radius: 16px; padding: 16px; display: grid; gap: 10px; }
.bk-card__h, .bk-sec__h { margin: 0; font-size: 1.15em; }
.bk-sec { display: grid; gap: 10px; padding: 0; margin: 0; }
.bk-card { margin: 0; }
.bk-news { display: flex; align-items: flex-start; gap: 12px; cursor: pointer; line-height: 1.5; }
.bk-news input { width: 22px; height: 22px; flex: none; margin: 1px 0 0; accent-color: var(--q-secondary, #2f5bd8); }
.bk-muted { margin: 0; opacity: 0.78; line-height: 1.5; }
.bk-hello { font-size: 0.95em; }
.bk-problem { margin: 0; padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, #d92d20 12%, transparent); }
.bk-form { display: grid; gap: 12px; }
.bk-field { display: grid; gap: 6px; font-weight: 600; }
.bk-field input { font: inherit; font-weight: 400; padding: 11px 12px; border-radius: 10px; border: 1px solid color-mix(in srgb, currentColor 30%, transparent); background: transparent; color: inherit; min-height: 44px; }
.bk-field input:focus-visible { outline: 2px solid var(--q-secondary, #2f5bd8); outline-offset: 2px; }
.bk-code { letter-spacing: 0.3em; font-size: 1.3em !important; max-width: 12em; }
.bk-tabs { display: inline-flex; gap: 4px; padding: 4px; border-radius: 12px; background: color-mix(in srgb, currentColor 7%, transparent); justify-self: start; }
.bk-tabs button { border: 0; background: none; color: inherit; font: inherit; padding: 8px 14px; border-radius: 9px; cursor: pointer; min-height: 40px; }
.bk-tabs button.on { background: var(--q-primary, #fff); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15); font-weight: 600; }
.bk-btn { display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 10px; padding: 10px 18px; min-height: 44px; font: inherit; font-weight: 600; cursor: pointer; text-decoration: none; background: var(--q-secondary, #2f5bd8); color: var(--q-on-secondary, #fff); justify-self: start; }
.bk-btn:disabled { opacity: 0.7; cursor: default; }
.bk-past .bk-btn { white-space: nowrap; flex: none; }
.bk-btn--quiet { background: transparent; color: inherit; box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 30%, transparent); }
.bk-btn--danger { background: #b42318; color: #fff; }
.bk-link { border: 0; background: none; padding: 6px 0; font: inherit; color: inherit; text-decoration: underline; cursor: pointer; min-height: 32px; }
.bk-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
.bk-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.bk-item__top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.bk-item__svc { font-size: 1.08em; }
.bk-item__when { font-weight: 600; }
.bk-pill { font-size: 0.82em; padding: 3px 10px; border-radius: 999px; background: color-mix(in srgb, currentColor 9%, transparent); }
.bk-pill.is-requested, .bk-pill.is-pending { background: color-mix(in srgb, #f79009 22%, transparent); }
.bk-adds { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 0.93em; }
.bk-adds a { color: inherit; font-weight: 600; }
.bk-confirm { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, currentColor 6%, transparent); }
.bk-list--past { gap: 0; }
.bk-past { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; }
.bk-past + .bk-past { border-top: 1px solid color-mix(in srgb, currentColor 12%, transparent); }
.bk-out { margin-top: 8px; }
</style>
