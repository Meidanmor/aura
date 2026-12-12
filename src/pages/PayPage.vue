<template>
  <div class="container payp">
    <div v-if="!ready" class="payp__wait" role="status">{{ t('One moment…') }}</div>

    <template v-else-if="!order">
      <h1 class="payp__h">{{ t('This link doesn\'t work') }}</h1>
      <p>{{ problem || t('Please open it again from the email.') }}</p>
    </template>

    <template v-else-if="paid || !order.payable">
      <h1 class="payp__h" role="status">{{ paid || order.paid ? t('Paid. Thank you!') : t('This order has nothing to pay.') }}</h1>
      <p v-if="order.subscription">{{ t('Your subscription continues as usual.') }}</p>
      <router-link to="/my-account/subscriptions" class="payp__link">{{ t('My subscriptions') }}</router-link>
    </template>

    <template v-else>
      <h1 class="payp__h">{{ t('Pay for order #{n}', { n: order.number }) }}</h1>
      <ul class="payp__items">
        <li v-for="(i, k) in order.items" :key="k"><span>{{ i.name }}<template v-if="i.qty > 1"> × {{ i.qty }}</template></span><bdi>{{ i.total }}</bdi></li>
        <li class="payp__total"><b>{{ t('Total') }}</b><b><bdi>{{ order.total }}</bdi></b></li>
      </ul>
      <p v-if="order.subscription" class="payp__note">{{ t('Subscription: {amount} {period}. Paying keeps it going.', { amount: order.subscription.amount_text, period: order.subscription.period_text }) }}</p>

      <p v-if="!order.methods.length" class="payp__bad" role="alert">{{ t('This store has no way to pay online right now. Please contact the store.') }}</p>
      <div v-else class="payp__methods" role="radiogroup" :aria-label="t('Payment method')">
        <label v-for="m in order.methods" :key="m.id" class="payp__method" :class="{ on: method === m.id }">
          <input v-model="method" type="radio" name="payp-method" :value="m.id" :disabled="busy || stripeOpen"> <span>{{ m.title }}</span>
        </label>
      </div>

      <div v-show="stripeOpen" ref="stripeEl" class="payp__stripe" />
      <p v-if="problem" class="payp__bad" role="alert">{{ problem }}</p>
      <button v-if="order.methods.length" type="button" class="payp__btn" :disabled="busy || !method" @click="pay">{{ busy ? t('One moment…') : t('Pay {amount}', { amount: order.total }) }}</button>
      <p v-if="order.subscription" class="payp__fine">{{ t('The card you pay with is saved for the next charges of this subscription.') }}</p>
    </template>
  </div>
</template>

<script setup>
/**
 * Pay for an order from a link (/pay/<order>?key=<order key>): a subscription renewal waiting for payment, sent by
 * email (Qwoo_Subscriptions) or from My account → Subscriptions. The order key proves it's the shopper's, also signed
 * out. Stripe opens its card form here (the card is kept for the next renewals); Cardcom / Grow open their own page.
 * Browser only: nothing is drawn on the server.
 */
import { onMounted, ref } from 'vue'
import { useMeta } from 'quasar'
import { useRoute } from 'vue-router'
import { useI18n } from 'src/i18n/index.js'
import { fetchWithToken } from 'src/composables/useApiFetch.js'

const { t } = useI18n()
const route = useRoute()
useMeta({ title: t('Pay for your order'), meta: { robots: { name: 'robots', content: 'noindex, nofollow', key: 'robots' } } })

const ready = ref(false)
const busy = ref(false)
const order = ref(null)
const problem = ref('')
const method = ref('')
const paid = ref(false)
const stripeOpen = ref(false)
const stripeEl = ref(null)
let stripe = null
let elements = null

const ids = () => ({ order: String(route.params.id || ''), key: String(route.query.key || '') })
const url = (path = '') => `/wp-json/qwoo/v1/pay-order${path}`

async function call(path, body = null) {
  const q = new URLSearchParams(ids()).toString()
  const res = await fetchWithToken(body ? url(path) : `${url(path)}?${q}`, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...ids(), ...body }) }
    : {})
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.message || t('Something went wrong. Please try again.'))
  return data
}

onMounted(async () => {
  try {
    order.value = await call()
    method.value = order.value.methods?.[0]?.id || ''
  } catch (e) {
    problem.value = e.message
  }
  ready.value = true
})

async function pay() {
  problem.value = ''
  busy.value = true
  try {
    if (stripeOpen.value) return await confirmStripe()
    const r = await call('', { method: method.value })
    if (r.redirect) {
      window.location.assign(r.redirect)
      return
    }
    if (r.stripe?.client_secret) {
      const { loadStripe } = await import('@stripe/stripe-js/pure')
      stripe = await loadStripe(r.stripe.publishable)
      elements = stripe.elements({ clientSecret: r.stripe.client_secret })
      elements.create('payment').mount(stripeEl.value)
      stripeOpen.value = true
    }
  } catch (e) {
    problem.value = e.message
  } finally {
    busy.value = false
  }
}

async function confirmStripe() {
  const { error } = await stripe.confirmPayment({ elements, redirect: 'if_required' })
  if (error) throw new Error(error.message || t('The payment didn\'t go through. Try again or use another card.'))
  // The store checks the payment with Stripe before it marks the order paid.
  for (let i = 0; i < 4; i++) {
    const r = await call('/stripe-done', {})
    if (r.paid) {
      paid.value = true
      return
    }
    await new Promise((ok) => setTimeout(ok, 1500))
  }
  throw new Error(t('We\'re still checking the payment. Refresh this page in a minute.'))
}
</script>

<style scoped>
.payp { max-width: 560px; margin-inline: auto; padding: 48px 16px 72px; display: grid; gap: 14px; box-sizing: border-box; width: 100%; line-height: 1.55; }
.payp p { margin: 0; }
.payp__h { margin: 0; font-size: clamp(22px, 4vw, 30px); line-height: 1.25; overflow-wrap: anywhere; }
.payp__wait, .payp__note, .payp__fine { opacity: .75; }
.payp__fine { font-size: 13px; }
.payp__items { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.payp__items li { display: flex; justify-content: space-between; gap: 12px; }
.payp__total { padding-top: 8px; border-top: 1px solid color-mix(in srgb, currentColor 18%, transparent); }
.payp__methods { display: grid; gap: 8px; }
.payp__method { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 14px; border-radius: 10px; border: 1px solid color-mix(in srgb, currentColor 20%, transparent); cursor: pointer; }
.payp__method.on { border-color: var(--q-secondary, currentColor); }
.payp__stripe { padding: 12px 0; }
.payp__btn { justify-self: start; border: 0; border-radius: 10px; padding: 12px 24px; min-height: 48px; font: inherit; font-weight: 600; cursor: pointer; background: var(--q-secondary, #2f5bd8); color: var(--q-on-secondary, #fff); }
.payp__btn:disabled { opacity: .7; cursor: default; }
.payp__bad { padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, #d92d20 12%, transparent); }
.payp__link { color: inherit; text-decoration: underline; }
</style>
