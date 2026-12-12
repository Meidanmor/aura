<template>
  <div v-if="owner && info" class="credit-box">
    <!-- Visitors: the store's note, {login} as the link to sign in or make an account. -->
    <p v-if="!info.signed_in && info.notice" class="credit-box__notice">
      <span>{{ noticeParts[0] }}</span><router-link v-if="noticeParts.length > 1" to="/my-account" class="credit-box__login">{{ t('Sign in or create an account') }}</router-link><span v-if="noticeParts.length > 1">{{ noticeParts[1] }}</span>
    </p>
    <template v-else-if="info.signed_in">
      <q-checkbox v-if="Number(info.balance) > 0" :model-value="!!info.use" dense color="secondary" class="credit-box__use" :disable="saving"
        :label="t('Use my credit ({amount})', { amount: formatCurrency(info.balance) })" @update:model-value="toggle" />
      <p v-if="Number(info.earn) > 0" class="credit-box__earn">{{ t('You\'ll get {amount} credit for this order, once it\'s completed.', { amount: formatCurrency(info.earn) }) }}</p>
    </template>
    <div v-if="error" class="text-negative text-caption">{{ error }}</div>
  </div>
</template>

<script>
import { reactive } from 'vue'
// Shared by every CreditBox on the page: the first mounted one draws (cart and checkout pages
// can have several totals blocks; the note and the tick must show once).
const claims = reactive([])
let next = 0
</script>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import cart from 'src/stores/cart'
import { formatCurrency } from 'src/utils/formatters.js'
import { t } from 'src/i18n/index.js'

/**
 * Cashback by the totals (the store's extensions.qwoo_giftcard.credit, Qwoo_Cashback):
 * visitors see the store's note with a sign-in link; signed-in shoppers tick "Use my credit"
 * and see what this order earns. Drawn in the browser only (own mount flag): the cart's
 * extensions aren't in the server HTML.
 */
const me = ++next
onMounted(() => { claims.push(me) })
onBeforeUnmount(() => { const i = claims.indexOf(me); if (i >= 0) claims.splice(i, 1) })
const owner = computed(() => claims[0] === me)

const info = computed(() => cart.state.cart_array?.extensions?.qwoo_giftcard?.credit || null)
const noticeParts = computed(() => String(info.value?.notice || '').split('{login}'))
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
.credit-box__earn { margin: 0; font-size: 13.5px; opacity: .85; }
</style>
