<template>
  <div class="container bk-pay">
    <h1 class="bk-pay__title">{{ title }}</h1>

    <div v-if="state === 'loading'" class="bk-pay__wait" role="status"><span class="bk-pay__spin" aria-hidden="true" />{{ t('One moment…') }}</div>

    <p v-else-if="state === 'missing'" class="bk-card bk-muted" role="alert">{{ problem || t('This payment link doesn\'t work. Check the link you got.') }}</p>

    <template v-else-if="v">
      <!-- What's paid for. -->
      <section class="bk-card bk-pay__what" :aria-label="t('Your booking')">
        <div class="bk-pay__biz">{{ v.business }}</div>
        <b class="bk-pay__svc">{{ v.service }}</b>
        <div>{{ whenText }}</div>
        <div v-if="v.name" class="bk-muted">{{ v.name }}</div>
        <div class="bk-pay__sum">
          <span>{{ state === 'paid' ? (v.deposit ? t('Deposit paid') : t('Paid')) : v.deposit ? t('Deposit to pay now') : t('To pay now') }}</span>
          <b>{{ v.money }}</b>
        </div>
        <p v-if="v.deposit" class="bk-muted">{{ t('The full price is {price}. The rest is paid at the visit.', { price: v.price }) }}</p>
      </section>

      <!-- Back from the provider: confirming. -->
      <div v-if="state === 'confirming'" class="bk-card bk-pay__wait" role="status"><span class="bk-pay__spin" aria-hidden="true" />{{ t('Confirming your payment…') }}</div>

      <!-- Paid. -->
      <section v-else-if="state === 'paid'" class="bk-card bk-pay__done" role="status">
        <div class="bk-pay__tick" aria-hidden="true">✓</div>
        <b class="bk-pay__done-h">{{ v.kind === 'pass' ? t('Your package is ready') : v.booking?.status === 'requested' ? t('Paid. Your request was sent') : v.kind === 'link' ? t('Paid. Thank you!') : t('Paid. You\'re booked!') }}</b>
        <p v-if="v.pass" class="bk-muted">{{ t('Your code: {code}. We emailed it to you too.', { code: v.pass.code }) }}</p>
        <router-link v-if="v.pass" :to="v.pass.book" class="bk-btn">{{ t('Book now') }}</router-link>
        <p v-if="v.booking?.status === 'requested'" class="bk-muted">{{ t('The business confirms each booking. You\'ll get an email when it\'s confirmed. If they can\'t, your payment is refunded.') }}</p>
        <p v-else-if="!v.pass" class="bk-muted">{{ t('We emailed you the details.') }}</p>
        <router-link v-if="v.booking" :to="`/booking/${v.booking.id}?k=${v.booking.key}`" class="bk-btn">{{ t('See your booking') }}</router-link>
      </section>

      <!-- Can be paid. -->
      <section v-else-if="state === 'open'" class="bk-card bk-pay__how" :aria-labelledby="'bk-pay-how'">
        <h2 id="bk-pay-how" class="bk-card__h">{{ t('How would you like to pay?') }}</h2>
        <p v-if="back" class="bk-problem" role="alert">{{ t('The payment wasn\'t completed. You can try again.') }}</p>
        <p v-if="v.until" class="bk-muted">{{ t('We\'re keeping your time until {time}.', { time: untilText }) }}</p>
        <p v-if="v.test" class="bk-pay__test">{{ t('Test payment: no real money is charged.') }}</p>
        <div v-if="askWho" class="bk-form">
          <label class="bk-field">
            <span>{{ t('Full name') }}</span>
            <input v-model.trim="who.name" type="text" autocomplete="name" maxlength="120">
          </label>
          <label class="bk-field">
            <span>{{ t('Mobile phone') }}</span>
            <input v-model.trim="who.phone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" maxlength="40">
          </label>
        </div>
        <p v-if="problem" class="bk-problem" role="alert">{{ problem }}</p>
        <div class="bk-pay__methods">
          <button v-for="m in v.methods" :key="m.key" type="button" class="bk-btn bk-pay__method" :disabled="!!busy" @click="pay(m.key)">
            {{ busy === m.key ? t('One moment…') : t('Pay {amount} with {method}', { amount: v.money, method: m.name }) }}
          </button>
        </div>
        <p class="bk-muted bk-pay__secure">{{ t('You\'ll pay on {provider}\'s secure page and come back here.', { provider: v.provider || t('the payment company') }) }}</p>
        <button v-if="v.kind === 'online'" type="button" class="bk-link" :disabled="!!busy" @click="leave">{{ t('Cancel and let the time go') }}</button>
      </section>

      <!-- Not payable any more. -->
      <section v-else class="bk-card" role="status">
        <p class="bk-muted">{{ endText }}</p>
        <div class="bk-row">
          <router-link v-if="v.kind === 'online' || state === 'expired'" to="/" class="bk-btn">{{ t('Pick another time') }}</router-link>
          <button v-if="state === 'unconfirmed'" type="button" class="bk-btn bk-btn--quiet" @click="confirmNow">{{ t('Check again') }}</button>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
/**
 * Openly Bookings phase 3: the payment page (/pay/<id>-<sig>). A paid service booked here, or a payment link the
 * business sent, opens it. The customer picks a way to pay and goes to the business's provider (Grow / Cardcom);
 * the provider sends them back with ?r=ok (we ask the platform until it confirms with the provider) or ?r=back
 * (not paid: an online booking's time goes back). Loads in the browser; the server render is "one moment".
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useMeta } from 'quasar'
import { useRoute, useRouter } from 'vue-router'
import { useI18n, currentLocale } from 'src/i18n/index.js'
import { payApi, payRef } from '../services/bk-pay.js'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
useMeta({ title: t('Payment'), meta: { robots: { name: 'robots', content: 'noindex, nofollow', key: 'robots' } } })

const ref_ = payRef(route.params.ref)
const v = ref(null)
const state = ref('loading')
const problem = ref('')
const busy = ref('')
const back = ref(false)
const askWho = ref(false)
const who = reactive({ name: '', phone: '' })
let timer = 0
let tries = 0
let announced = false

const failText = (res, fallback) => String(res?.data?.message || '') || (res?.status === 0 ? t('No connection. Check your internet and try again.') : fallback)
const title = computed(() => (state.value === 'paid' ? t('Payment received') : t('Payment')))
const untilText = computed(() => {
  try { return new Date(v.value.until).toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit' }) } catch { return '' }
})
// The visit's time in the business's time zone, in the page's language (the platform's text is a fallback).
const whenText = computed(() => {
  try {
    return new Date(v.value.start).toLocaleString(currentLocale(), { timeZone: v.value.tz || undefined, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
  } catch { return v.value?.when || '' }
})
const endText = computed(() => ({
  expired: t('This time isn\'t held for you any more. Please book again.'),
  cancelled: t('The payment wasn\'t completed, so we let the time go. You can pick another time.'),
  refunded: t('Someone else took this time before your payment came in, so your payment was refunded in full.'),
  mismatch: t('We couldn\'t confirm the amount of this payment. The business will contact you.'),
  unconfirmed: t('We haven\'t got the confirmation yet. If you paid, it can take a minute.'),
}[state.value] || t('This payment can\'t be made any more.')))

function show(data) {
  v.value = data
  const st = data?.status || 'missing'
  state.value = ['open', 'started'].includes(st) ? 'open' : ['paid', 'partly_refunded'].includes(st) ? 'paid' : st
  if (!who.name && data?.name) who.name = data.name
  if (!who.phone && data?.phone) who.phone = data.phone
  // Booked and paid: the app's own offers after a booking (alerts, add to home screen; BkAfterBook).
  if (state.value === 'paid' && data.booking && !announced) {
    announced = true
    try { window.dispatchEvent(new CustomEvent('openly:booked', { detail: { id: data.booking.id, key: data.booking.key, status: data.booking.status } })) } catch { /* no window */ }
  }
}

async function load() {
  const res = await payApi.view(ref_)
  if (!res.ok) { state.value = 'missing'; problem.value = failText(res, res.status >= 500 ? t('Something went wrong. Please try again.') : ''); return }
  show(res.data)
}

// Back from the provider's page: ask until the platform has confirmed it with the provider (~30 s).
async function confirmNow() {
  state.value = 'confirming'
  tries = 0
  clearTimeout(timer)
  const step = async () => {
    const res = await payApi.check(ref_)
    if (res.ok) {
      show(res.data)
      if (state.value !== 'open') return
    }
    if (++tries < 12) { state.value = 'confirming'; timer = setTimeout(step, 2500) } else state.value = 'unconfirmed'
  }
  await step()
}

async function leave() {
  busy.value = 'leave'
  const res = await payApi.cancel(ref_)
  busy.value = ''
  if (res.ok) show(res.data)
  else problem.value = failText(res, t('Something went wrong. Please try again.'))
}

async function pay(method) {
  busy.value = method
  problem.value = ''
  const res = await payApi.start(ref_, method, askWho.value ? { name: who.name, phone: who.phone } : {})
  if (res.ok && res.data?.url) {
    window.location.assign(res.data.url)
    return
  }
  busy.value = ''
  problem.value = failText(res, t('The payment page couldn\'t be opened. Please try again.'))
  // The provider wants a first and last name, or an Israeli mobile number: let them correct it here.
  if (['name', 'phone'].includes(res.data?.field)) askWho.value = true
  if (res.status === 410) load()
}

onMounted(async () => {
  if (!ref_) { state.value = 'missing'; return }
  const r = String(route.query.r || '')
  if (r) router.replace({ path: route.path, query: {} }).catch(() => {})
  if (r === 'ok') {
    await load()
    if (state.value === 'open') await confirmNow()
    return
  }
  if (r === 'back') {
    back.value = true
    const res = await payApi.cancel(ref_)
    if (res.ok) show(res.data)
    else await load()
    return
  }
  await load()
})
onBeforeUnmount(() => clearTimeout(timer))
</script>

<style scoped>
.bk-pay { max-width: 560px; margin-block: 40px 64px; padding-inline: 16px; box-sizing: border-box; display: grid; gap: 16px; }
.bk-pay__title { margin: 0; font-size: clamp(26px, 4vw, 34px); line-height: 1.2; }
.bk-pay__wait { display: flex; align-items: center; gap: 10px; }
.bk-pay__spin { width: 18px; height: 18px; flex: none; border-radius: 50%; border: 2px solid currentColor; border-inline-end-color: transparent; animation: bk-pay-spin 0.8s linear infinite; }
@keyframes bk-pay-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .bk-pay__spin { animation: none; } }
.bk-card { border: 1px solid color-mix(in srgb, currentColor 14%, transparent); border-radius: 16px; padding: 16px; display: grid; gap: 8px; }
.bk-card__h { margin: 0; font-size: 1.15em; }
.bk-muted { margin: 0; opacity: 0.78; line-height: 1.5; }
.bk-pay__biz { font-size: 0.9em; opacity: 0.75; }
.bk-pay__svc { font-size: 1.15em; }
.bk-pay__sum { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-top: 6px; padding-top: 10px; border-top: 1px solid color-mix(in srgb, currentColor 12%, transparent); }
.bk-pay__sum b { font-size: 1.35em; }
.bk-pay__test { margin: 0; padding: 8px 12px; border-radius: 10px; background: color-mix(in srgb, #f79009 20%, transparent); font-weight: 600; }
.bk-pay__methods { display: grid; gap: 10px; }
.bk-pay__method { width: 100%; justify-self: stretch; }
.bk-pay__secure { font-size: 0.9em; }
.bk-pay__done { justify-items: start; }
.bk-pay__tick { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; font-size: 22px; background: var(--q-secondary, #2f5bd8); color: var(--q-on-secondary, #fff); }
.bk-pay__done-h { font-size: 1.2em; }
.bk-problem { margin: 0; padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, #d92d20 12%, transparent); }
.bk-form { display: grid; gap: 12px; }
.bk-field { display: grid; gap: 6px; font-weight: 600; }
.bk-field input { font: inherit; font-weight: 400; padding: 11px 12px; border-radius: 10px; border: 1px solid color-mix(in srgb, currentColor 30%, transparent); background: transparent; color: inherit; min-height: 44px; }
.bk-field input:focus-visible { outline: 2px solid var(--q-secondary, #2f5bd8); outline-offset: 2px; }
.bk-btn { display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 10px; padding: 10px 18px; min-height: 48px; font: inherit; font-weight: 600; cursor: pointer; text-decoration: none; background: var(--q-secondary, #2f5bd8); color: var(--q-on-secondary, #fff); justify-self: start; }
.bk-btn:disabled { opacity: 0.7; cursor: default; }
.bk-btn--quiet { background: transparent; color: inherit; box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 30%, transparent); }
.bk-link { border: 0; background: none; padding: 6px 0; font: inherit; color: inherit; text-decoration: underline; cursor: pointer; min-height: 32px; justify-self: start; }
.bk-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
</style>
