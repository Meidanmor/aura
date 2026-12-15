<template>
  <div v-if="product && !zero?.hide" class="lt-align" :style="alignVars">
    <!-- No price or 0 (the store's setting): the owner's button instead. -->
    <q-btn
        v-if="zero"
        class="lt-cart-btn"
        :class="{ 'lt-cart-btn--full': !!d.full_width }"
        v-bind="{ ...look, ...zeroPriceLink(zero) }"
        :style="btnVars"
        no-caps
        @click.stop
    ><span v-bind="labelBind">{{ zero.label }}</span></q-btn>
    <q-btn
        v-else-if="product.is_in_stock === false"
        class="lt-cart-btn lt-cart-btn--out"
        :class="{ 'lt-cart-btn--full': !!d.full_width }"
        v-bind="look"
        :style="btnVars"
        disable
        no-caps
    ><span v-bind="labelBind">{{ t('Out of stock') }}</span></q-btn>
    <!-- Options chosen in a popup, without leaving the list (QuickOptions.vue). A plain button: the card may be a link. -->
    <q-btn
        v-else-if="quick"
        class="lt-cart-btn"
        :class="btnClass"
        v-bind="look"
        :style="btnVars"
        :icon="iconAtEnd ? undefined : icon"
        :icon-right="iconAtEnd ? icon : undefined"
        :round="iconOnly"
        :aria-label="optionsLabel"
        aria-haspopup="dialog"
        no-caps
        @click.prevent.stop="chooseOptions"
    ><span v-if="!iconOnly" v-bind="labelBind">{{ optionsText }}</span></q-btn>
    <q-btn
        v-else-if="hasOptions"
        class="lt-cart-btn"
        :class="btnClass"
        v-bind="look"
        :style="btnVars"
        :to="url"
        :icon="iconAtEnd ? undefined : icon"
        :icon-right="iconAtEnd ? icon : undefined"
        :round="iconOnly"
        :aria-label="optionsLabel"
        no-caps
    ><span v-if="!iconOnly" v-bind="labelBind">{{ optionsText }}</span></q-btn>
    <q-btn
        v-else
        class="lt-cart-btn"
        :class="btnClass"
        v-bind="look"
        :style="btnVars"
        :loading="adding"
        :icon="iconAtEnd ? undefined : icon"
        :icon-right="iconAtEnd ? icon : undefined"
        :round="iconOnly"
        :aria-label="addLabel"
        no-caps
        @click.prevent.stop="add"
    ><span v-if="!iconOnly" v-bind="labelBind">{{ d.text || t('Add to cart') }}</span></q-btn>
  </div>
</template>

<script setup>
/**
 * A product card's Add to cart button (lp_cart): adds simple products, lets the
 * shopper choose a product's options in a popup (or opens its page: Products With
 * Options → Open the product page; gift cards and grouped products always do), and
 * says so when sold out.
 * Styles: LoopCard.vue.
 */
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { gradientOf } from 'src/utils/gradient.js'
import { matAdd, matShoppingBag, matShoppingCart } from '@quasar/extras/material-icons'
import cart from 'src/stores/cart.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { useLoopItem, loopItemUrl } from './loop-item.js'
import { zeroPriceButton, zeroPriceLink } from 'src/utils/zero-price.js'
import { canQuickChoose, openQuickOptions } from 'src/composables/useQuickOptions.js'
import { useAriaLabel } from 'src/utils/aria-label.js'
import { t } from 'src/i18n/index.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { iconAlign } from 'src/utils/icon-align.js'
import { alignToText, asResponsive, setResponsiveVar, toCssLength } from 'src/composables/useSectionStyle.js'

const props = defineProps({
  data: { type: Object, required: true },
})
const loop = useLoopItem()
const router = useRouter()
const $q = useQuasar()
const d = computed(() => props.data.data || {})
const product = computed(() => (loop?.value?.type === 'product' ? loop.value.item : null))
// A gift card too: it's bought on its own page, with who it's for.
// A service shown as a product (Appointments) opens its page to choose a time: "Book".
const isBooking = computed(() => !!product.value?.extensions?.qwoo_booking?.service_id)
const hasOptions = computed(() => isBooking.value || ['variable', 'grouped', 'external'].includes(product.value?.type) || product.value?.has_options === true || !!product.value?.extensions?.qwoo_giftcard?.amounts)
const optionsText = computed(() => (isBooking.value ? (d.value.book_text || t('Book')) : (d.value.options_text || t('Choose options'))))
// Products With Options, per screen size: "Choose in a popup" or "Open the product page" (cards
// saved before the setting: the popup). The server can't know the screen, so with the popup on any
// screen the button is a plain button, and a screen set to the page goes there on the click.
const optionsAction = computed(() => asResponsive(d.value.options_action ?? 'popup'))
const quick = computed(() => canQuickChoose(product.value) && ['desktop', 'tablet', 'mobile'].some((device) => (optionsAction.value[device] || 'popup') !== 'page'))
function chooseOptions() {
  const device = $q.screen.lt.sm ? 'mobile' : $q.screen.lt.md ? 'tablet' : 'desktop'
  const action = optionsAction.value[device] || optionsAction.value.tablet || optionsAction.value.desktop || 'popup'
  if (action === 'page') return router.push(url.value)
  openQuickOptions(product.value)
}
const url = computed(() => loopItemUrl('product', product.value))
const zero = computed(() => zeroPriceButton(product.value))
const labelBind = computed(() => textStyle(d.value, tsKeys('label'), 'buttons'))
const look = computed(() => {
  switch (d.value.button_style) {
    case 'secondary': return { color: 'secondary', unelevated: true }
    case 'outline': return { color: 'secondary', outline: true }
    case 'link': return { color: 'secondary', flat: true, dense: true, padding: '2px 0' }
    default: return { color: 'primary', unelevated: true }
  }
})
const alignVars = computed(() => {
  const v = {}
  setResponsiveVar(v, '--lt-ta', d.value.align, alignToText)
  return v
})
// Content → Icon (and "Icon only": a round button, its text kept for screen readers).
const ICONS = { add: matAdd, bag: matShoppingBag, cart: matShoppingCart }
const icon = computed(() => ICONS[d.value.icon] || undefined)
const iconOnly = computed(() => !!icon.value && !!d.value.icon_only)
// Advanced → Screen Reader Label, else the button's text plus the product's name.
const addLabel = useAriaLabel(() => d.value.aria_label, () => d.value.text || t('Add to cart'))
const optionsLabel = useAriaLabel(() => d.value.aria_label, () => optionsText.value)
const iconAtEnd = computed(() => d.value.icon_position === 'end' && !iconOnly.value)
// Style → Icon Alignment / Icon Offset.
const iconPlace = computed(() => iconAlign(icon.value ? d.value : {}))
const btnClass = computed(() => ({ 'lt-cart-btn--full': !!d.value.full_width && !iconOnly.value, 'lt-cart-btn--round': iconOnly.value,[iconPlace.value.cls]: !!iconPlace.value.cls }))
const btnVars = computed(() => {
  const v = {}
  const r = toCssLength(d.value.radius)
  if (r) v['--lt-btn-radius'] = r
  const size = toCssLength(d.value.round_size)
  if (size) v['--lt-btn-round'] = size
  const iconSize = toCssLength(d.value.icon_size)
  if (iconSize) v['--lt-btn-icon'] = iconSize
  setResponsiveVar(v, '--lt-btn-gap', d.value.icon_gap, toCssLength)
  Object.assign(v, iconPlace.value.vars)
  const lined = d.value.button_style === 'outline' || d.value.button_style === 'link'
  // A second colour makes a filled button a gradient.
  const bg = lined ? resolveGlobalColor(d.value.btn_bg) : gradientOf(d.value.btn_bg, d.value.btn_bg2, d.value.gradient_angle ?? 90)
  if (bg) v[lined ? 'color' : 'background'] = `${bg} !important`
  const border = resolveGlobalColor(d.value.btn_border)
  if (border) v['--lt-btn-border'] = border
  return v
})
const adding = ref(false)
async function add() {
  if (!product.value || adding.value) return
  adding.value = true
  try {
    // "Buy now": into the cart without opening it, then to checkout.
    const buyNow = d.value.action === 'buy_now'
    await cart.add(product.value.id, 1, null, {}, null, null, !buyNow)
    if (buyNow) await router.push('/checkout')
  } finally {
    adding.value = false
  }
}
</script>
