<template>
  <!-- The card ("In a card") is the block wrapper's .sb-card. -->
  <div v-if="c && !c.cart.state.offline && c.cart.hasItems.value && ready" class="relative-position cart-totals">
    <div v-if="c.cart.state.loading.cart" class="blockUi"></div>
    <template v-if="d.show_coupon !== false">
      <div class="text-subtitle1">{{ t('Coupon') }}</div>
      <div class="row items-center q-col-gutter-sm q-mb-sm">
        <div class="col"><q-input :for="fid('f1')" v-model="c.couponCode" :label="t('Coupon code')" dense filled @keydown.enter.stop.prevent="c.applyCoupon(c.couponCode)" /></div>
        <div class="col-auto"><q-btn :label="t('Apply')" color="secondary" :loading="c.loadingCoupon" @click="c.applyCoupon(c.couponCode)" /></div>
      </div>
      <div v-if="c.couponError" class="text-negative">{{ c.couponError }}</div>
      <GiftCardsApplied mode="chips" />
      <div v-if="c.couponApplied" class="text-positive q-mt-sm">{{ t('Coupon applied successfully!') }}</div>
      <div v-if="c.couponApplied">
        <div v-for="coupon in c.displayCart.coupons" :key="coupon.code" class="row items-center q-mb-sm">
          <q-chip color="secondary" text-color="white">{{ coupon.code }}</q-chip>
          <q-btn flat color="negative" :label="t('Remove')" @click="c.removeCoupon(coupon.code)" />
        </div>
      </div>
    </template>
    <template v-if="d.show_shipping !== false">
      <div class="text-subtitle1 q-mt-md">{{ t('Shipping') }}</div>
      <q-option-group
          v-if="c.shippingOptions.length"
          v-model="c.selectedShippingRateId"
          :options="c.shippingOptions"
          type="radio"
          color="secondary"
          @update:model-value="c.onShippingMethodChange"
      />
      <div v-else class="text-caption">{{ t('Enter your address at checkout to see shipping options') }}</div>
    </template>
    <div class="q-mt-md">
      <div v-if="d.line_subtotal">{{ t('Subtotal') }}: <span>{{ formatCurrency(c.displayCart?.totals?.total_items || '0') }}</span></div>
      <DealLines :rows="c.dealRows" />
      <div v-if="Number(c.codesDiscount) > 0">{{ t('Total discount: {amount}', { amount: formatCurrency(c.codesDiscount) }) }}</div>
      <div v-if="shippingLine">{{ t('Shipping') }}: <span>{{ shippingLine }}</span></div>
      <GiftCardsApplied :cashback="cashbackOpts" />
      <DealHints :hints="c.dealHints" :notes="c.dealNotes" />
      <div class="text-h6">{{ t('Total: {amount}', { amount: formatCurrency(c.cartTotal) }) }}</div>
    </div>
    <div class="cart-totals__buttons">
      <!-- The page's main action: as wide as the box and easy to tap (it was a small button, Noir Roast 2026-12-09). -->
      <router-link to="/checkout/" class="cart-totals__checkout">
        <q-btn class="full-width" unelevated no-caps size="lg" :color="buttonBg ? undefined : 'secondary'" :style="buttonColors" :label="d.button_label || t('Checkout')" />
      </router-link>
      <!-- "A View cart button too" (handy in the cart drawer). -->
      <q-btn v-if="d.view_cart" to="/cart/" outline no-caps :label="t('View Cart')" />
    </div>
  </div>
</template>

<script setup>
import { useFieldIds } from 'src/utils/field-id.js'
import { computed, inject, onMounted, ref } from 'vue'
import { formatCurrency } from 'src/utils/formatters.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { toCssLength } from 'src/composables/useSectionStyle.js'
import GiftCardsApplied from 'src/components/shop/GiftCardsApplied.vue'
import DealLines from 'src/components/shop/DealLines.vue'
import DealHints from 'src/components/shop/DealHints.vue'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { t } from 'src/i18n/index.js'

// Shown after this block mounts (not the page's isHydrated: the block hydrates after the page).
const ready = ref(false)
onMounted(() => { ready.value = true })

const fid = useFieldIds()

/** "Cart Totals" (cart page template): coupon, shipping choice, total and the Checkout button. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const c = inject('cartPage', null)
const d = computed(() => props.data.data || {})
// "Show What This Order Gives Back" (Cashback): handed to the totals' CreditBox.
const cashbackOpts = computed(() => (d.value.cashback ? { text: d.value.cashback_text || '', look: textStyle(d.value, tsKeys('cashback')), link: d.value.cashback_link || '' } : null))
const buttonBg = computed(() => resolveGlobalColor(d.value.button_bg))
// "Shipping price" line: once the store worked out a rate (an address or a single zone).
const shippingLine = computed(() => {
  if (!d.value.line_shipping) return ''
  const totals = c?.displayCart?.totals || {}
  const rates = c?.displayCart?.shipping_rates?.[0]?.shipping_rates || []
  if (!rates.length || totals.total_shipping == null) return ''
  return Number(totals.total_shipping) > 0 ? formatCurrency(totals.total_shipping) : t('Free')
})
const buttonColors = computed(() => ({ ...(buttonBg.value ? { background: buttonBg.value } : {}), ...(d.value.button_text ? { color: resolveGlobalColor(d.value.button_text) } : {}), ...(toCssLength(d.value.button_radius) ? { borderRadius: toCssLength(d.value.button_radius) } : {}) }))
</script>

<style scoped>
.cart-totals__buttons { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 12px; }
.cart-totals__checkout { flex: 1 1 100%; text-decoration: none; }
.cart-totals__checkout .q-btn { min-height: 48px; }
</style>
