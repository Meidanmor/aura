<template>
  <div v-if="p?.product" class="product-price" :class="priceText.class" :style="[{ textAlign: align }, priceText.style, oldVars]">
    <q-skeleton v-if="mounted && p.variationLoading" type="text" width="120px" />
    <div v-else-if="mounted && p.selectedVariation && !isCatalog(p.product)" v-html="p.safeVariationPrice"></div>
    <div v-else v-html="p.safePrice"></div>
    <p v-if="subLine" class="product-price__sub">{{ subLine }}</p>
    <!-- A deal on this product (Qwoo_Deals): its badge, "1+1 on shirts". -->
    <p v-if="deal" class="product-price__deal"><span class="product-price__deal-badge">{{ deal }}</span></p>
    <p v-if="cashback" class="product-price__cashback" :class="cbText.class" :style="cbText.style">
      <span>{{ cashback.before }}</span><component :is="loginLink.is" v-if="cashback.login" v-bind="loginLink.attrs" class="product-price__login">{{ t('Sign in or create an account') }}</component><span v-if="cashback.after">{{ cashback.after }}</span>
    </p>
  </div>
</template>

<script setup>
import { computed, inject, onMounted, ref } from 'vue'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { signInLink } from 'src/utils/sign-in-link.js'
import { isCatalog } from 'src/utils/shop-mode.js'
import { formatCurrency } from 'src/utils/formatters.js'
import { useAccount } from 'src/composables/useAccount.js'
import { t } from 'src/i18n/index.js'
import { planLine, subPlan } from 'src/utils/subscription.js'
import { dealBadge } from 'src/utils/deals.js'
import { toCssLength } from 'src/composables/useSectionStyle.js'

/**
 * "Product Price" (product page template): the chosen variant's price once one is chosen.
 * "Show The Cashback For This Price": with Marketing → Cashback on (the live pointer's cashback.percent),
 * "You'll get ₪X back as credit" from the price shown; visitors get a sign-in link. Browser only (own mount flag).
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const p = inject('productPage', null)
// The page picks its starting choice before this block hydrates: draw what the server drew until mounted.
const mounted = ref(false)
onMounted(() => { mounted.value = true })
const d = computed(() => props.data.data || {})
const priceText = computed(() => textStyle(d.value, tsKeys('price')))
// Old price before / after the price and the space between them (app.css .price-sale).
const oldVars = computed(() => {
  const v = {}
  if (d.value.old_place === 'before') v['--old-order'] = '-1'
  else if (d.value.old_place === 'after') v['--old-order'] = '1'
  const gap = toCssLength(d.value.old_gap && typeof d.value.old_gap === 'object' ? d.value.old_gap.desktop : d.value.old_gap)
  if (gap) v['--old-gap'] = gap
  return v
})
const cbText = computed(() => textStyle(d.value, tsKeys('cashback')))
const loginLink = computed(() => signInLink(d.value.cashback_link))
// Sold as a subscription: "7 days free trial, then ₪99 every month. Cancel any time." (the chosen variant's, once mounted).
const subLine = computed(() => {
  const item = mounted.value && p?.selectedVariation && !p.variationLoading ? p.selectedVariation : p?.product
  const plan = subPlan(item)
  return plan ? planLine(plan, item.prices, plan.price) : ''
})
// The product's deal badge, unless this block's "deal_badge" field is off (missing = shown). Not on products that can't be bought.
const deal = computed(() => (d.value.deal_badge !== false && p?.product && !isCatalog(p.product) && p.product.is_in_stock !== false ? dealBadge(p.product) : ''))
const align = computed(() => (['left', 'center', 'right'].includes(d.value.align) ? d.value.align : 'start'))

const { user } = useAccount()
// Store API prices are in minor units (agorot): the credit is worked out and shown the same way.
function priceMinor(item) {
  const v = item?.prices?.price
  return v === undefined || v === null || v === '' ? 0 : Number(v) || 0
}
const cashback = computed(() => {
  if (!mounted.value || !d.value.cashback || typeof window === 'undefined') return null
  const pct = Number(window.__QWOO_SITE__?.cashback?.percent) || 0
  const prod = p?.product
  if (pct <= 0 || !prod || isCatalog(prod) || prod.type === 'giftcard') return null
  const minor = priceMinor(p.selectedVariation) || priceMinor(prod)
  const amount = Math.round((minor * pct) / 100)
  if (!(amount > 0)) return null
  const money = formatCurrency(String(amount))
  const own = String(d.value.cashback_text || '').trim()
  if (user.value?.id) return { before: (own || t('You\'ll get {amount} back as credit for this purchase.')).replace('{amount}', money) }
  const parts = t('{login} and get {amount} back as credit for this purchase.').replace('{amount}', money).split('{login}')
  return own ? { before: own.replace('{amount}', money) + ' ', login: true } : { before: parts[0], login: true, after: parts[1] || '' }
})
</script>

<style scoped>
/* The sale price (WooCommerce <ins>) is not a link: no underline; the old price is struck and quieter. */
.product-price :deep(ins) { text-decoration: none; }
.product-price :deep(del) { opacity: .5; font-weight: 400; font-size: .75em; }
.product-price { --old-gap: 8px; }
.product-price__sub { margin: 6px 0 0; font-size: 14px; opacity: .85; }
.product-price__cashback { margin: 6px 0 0; font-size: 14px; opacity: .85; }
.product-price__deal { margin: 8px 0 0; font-size: 13px; line-height: 1.3; }
.product-price__deal-badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-weight: 600; background: var(--q-secondary, #222); color: var(--q-on-secondary, #fff); }
.product-price__login { color: inherit; text-decoration: underline; font-weight: 600; }
</style>
