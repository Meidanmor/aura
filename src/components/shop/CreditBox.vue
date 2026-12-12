<template>
  <!-- Always here (empty when another box draws): it tells whether this place is on screen. -->
  <div ref="spot" class="credit-box-spot">
  <div v-if="owner && info" class="credit-box">
    <!-- Visitors: the store's note, {login} as the link to sign in or make an account. -->
    <!-- A totals block's "Show What This Order Gives Back": the amount this cart gives back. -->
    <p v-if="amountLine" class="credit-box__amount" :class="mine.look?.class" :style="mine.look?.style">
      <span>{{ amountLine.before }}</span><component :is="loginLink.is" v-if="amountLine.login" v-bind="loginLink.attrs" class="credit-box__login">{{ t('Sign in or create an account') }}</component><span v-if="amountLine.after">{{ amountLine.after }}</span>
    </p>
    <p v-else-if="!info.signed_in && info.notice" class="credit-box__notice">
      <span>{{ noticeParts[0] }}</span><component :is="loginLink.is" v-if="noticeParts.length > 1" v-bind="loginLink.attrs" class="credit-box__login">{{ t('Sign in or create an account') }}</component><span v-if="noticeParts.length > 1">{{ noticeParts[1] }}</span>
    </p>
    <template v-else-if="info.signed_in">
      <q-checkbox v-if="Number(info.balance) > 0" :model-value="!!info.use" dense color="secondary" class="credit-box__use" :disable="saving"
        :label="t('Use my credit ({amount})', { amount: formatCurrency(info.balance) })" @update:model-value="toggle" />
      <p v-if="Number(info.earn) > 0 && !amountLine" class="credit-box__earn">{{ t('You\'ll get {amount} credit for this order, once it\'s completed.', { amount: formatCurrency(info.earn) }) }}</p>
    </template>
    <div v-if="error" class="text-negative text-caption">{{ error }}</div>
  </div>
  </div>
</template>

<script>
import { reactive } from 'vue'
// Shared by every CreditBox on the page: the first mounted one draws (cart and checkout pages
// can have several totals blocks; the note and the tick must show once). One with a block's
// cashback options (opts) goes first, and one that is on this screen before one hidden on it (a phone-only
// Order Summary before the desktop one: store 78 showed the line only on phones).
const claims = reactive([])
let next = 0
</script>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import cart from 'src/stores/cart'
import { formatCurrency } from 'src/utils/formatters.js'
import { t } from 'src/i18n/index.js'
import { signInLink } from 'src/utils/sign-in-link.js'

/**
 * Cashback by the totals (the store's extensions.qwoo_giftcard.credit, Qwoo_Cashback):
 * visitors see the store's note with a sign-in link; signed-in shoppers tick "Use my credit"
 * and see what this order earns. Drawn in the browser only (own mount flag): the cart's
 * extensions aren't in the server HTML.
 */
const props = defineProps({ opts: { type: Object, default: null } })
const me = ++next
const spot = ref(null)
// Hidden on this screen size (its block or section is off here): no boxes from the layout.
const shown = () => !!spot.value && spot.value.getClientRects().length > 0
let frame = 0
function look() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    const c = claims.find((x) => x.me === me)
    if (c && c.vis !== shown()) c.vis = shown()
  })
}
onMounted(() => {
  claims.push({ me, pri: props.opts ? 1 : 0, vis: shown() })
  window.addEventListener('resize', look, { passive: true })
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', look)
  cancelAnimationFrame(frame)
  const i = claims.findIndex((c) => c.me === me)
  if (i >= 0) claims.splice(i, 1)
})
const owner = computed(() => {
  const score = (c) => (c.vis ? 2 : 0) + c.pri
  const best = claims.reduce((a, c) => (!a || score(c) > score(a) ? c : a), null)
  return best?.me === me
})
const mine = computed(() => props.opts || {})

const info = computed(() => cart.state.cart_array?.extensions?.qwoo_giftcard?.credit || null)
const noticeParts = computed(() => String(info.value?.notice || '').split('{login}'))
const loginLink = computed(() => signInLink(props.opts?.link))
// "You'll get ₪X back as credit": signed in = what this order earns; visitors = what signing in would give.
const amountLine = computed(() => {
  const i = info.value
  if (!props.opts || !i?.on) return null
  const minor = Number(i.signed_in ? i.earn : i.could_earn) || 0
  if (minor <= 0) return null
  const money = formatCurrency(String(minor))
  const own = String(props.opts.text || '').trim()
  if (i.signed_in) return { before: (own || t('{amount} will be added to your credit.')).replace('{amount}', money) }
  if (own) return { before: own.replace('{amount}', money) + ' ', login: true }
  const parts = t('{login} and get {amount} back as credit for this order.').replace('{amount}', money).split('{login}')
  return { before: parts[0], login: true, after: parts[1] || '' }
})
const saving = ref(false)
const error = ref('')
async function toggle(on) {
  saving.value = true
  error.value = ''
  try {
    await cart.setCredit(on)
  } catch (e) {
    error.value = e.message
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.credit-box { display: grid; gap: 6px; margin: 8px 0; }
.credit-box__notice { margin: 0; padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, var(--q-secondary) 10%, transparent); font-size: 14px; }
.credit-box__login { font-weight: 700; color: inherit; }
.credit-box__amount { margin: 0; font-size: 14px; font-weight: 600; }
.credit-box__earn { margin: 0; font-size: 13.5px; opacity: .85; }
</style>
