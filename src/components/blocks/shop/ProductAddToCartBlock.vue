<template>
  <div v-if="p?.product" class="product-buy" :class="[{ 'is-full': d.full_width || d.buttons_layout === 'stack' }, `product-buy--${d.buttons_layout || 'auto'}`]" :style="[radiusVar, paddingVars.vars]">
    <!-- A service shown as a product: choose a time here instead (Appointments). -->
    <BookingBlock v-if="bookingService" :data="bookingData" />
    <!-- A gift card: its amount, recipient and email instead (src/utils/gift-card.js). -->
    <GiftCardForm
        v-else-if="gift"
        :product="p.product"
        :button-class="[buttonText.class, paddingVars.cls]"
        :button-style="[buttonText.style, buttonColors]"
        :button-color="buttonBg ? undefined : 'secondary'"
    />
    <template v-else>
    <!-- Variations Selection for Variable Product -->
    <div v-if="p.isVariable" class="q-mb-md">
      <div v-for="attribute in (mounted ? p.availableAttributes : p.openingAttributes)" :key="attribute.id" class="q-mb-sm pb-option" :class="{ 'is-missing': tried && !chosen(attribute.name) }" :data-option="attribute.name">
        <label class="text-subtitle2 q-mb-xs">{{ attribute.name }}<template v-if="swatched(attribute) && chosen(attribute.name)">: {{ chosen(attribute.name) }}</template></label>
        <!-- Values with a colour (Products → Attributes): round swatches, whatever Product Options As says. -->
        <SwatchChoices
            v-if="swatched(attribute)"
            :options="p.getOptionsWithDisabled(attribute)"
            :selected="chosen(attribute.name)"
            :look="swatchLook"
            :label="attribute.name"
            :style="choiceVars"
            @pick="choose(attribute.name, $event)"
        />
        <!-- Product Options As "Buttons" / "Cards": one per value, the chosen one marked. -->
        <div
            v-else-if="choiceStyle !== 'select'"
            class="pb-choices"
            :class="`pb-choices--${choiceStyle}`"
            role="radiogroup"
            :aria-label="attribute.name"
            :style="choiceVars"
        >
          <button
              v-for="opt in p.getOptionsWithDisabled(attribute)"
              :key="opt.value"
              type="button"
              role="radio"
              class="pb-choice"
              :class="{ 'is-on': chosen(attribute.name) === opt.value }"
              :aria-checked="chosen(attribute.name) === opt.value ? 'true' : 'false'"
              :disabled="opt.disable"
              @click="choose(attribute.name, opt.value)"
          >
            <span v-if="choiceStyle === 'cards'" class="pb-choice__dot" aria-hidden="true" />
            <span class="pb-choice__label">{{ opt.label }}</span>
            <!-- eslint-disable-next-line vue/no-v-html -- built from the store's numbers, escaped -->
            <span v-if="!opt.disable && choicePriceOf(attribute.name, opt.value)" class="pb-choice__price" v-html="choicePriceOf(attribute.name, opt.value)" />
          </button>
        </div>
        <q-select :for="fid(`a${attribute.id}`)"
            v-else
            :model-value="chosen(attribute.name)"
            :options="p.getOptionsWithDisabled(attribute)"
            dense
            :dropdown-icon="matArrowDropDown"
            :clear-icon="matCancel"
            clearable
            :placeholder="t('Select a {name}', { name: attribute.name })"
            :label="t('Select a {name}', { name: attribute.name })"
            emit-value
            map-options
            @update:model-value="(v) => { p.selectedVariations[attribute.name] = v; p.onVariationChange() }"
        />
      </div>
      <div v-if="mounted && p.variationError" class="text-negative text-caption q-mt-xs" role="alert">{{ p.variationError }}</div>
    </div>
    <span v-if="missing" :id="fid('need')" class="pb-need">{{ t('Please select a variation first.') }}</span>

    <div v-if="p.product.status === 'draft'"><b>{{ t('This is a draft product. It\'s shown for admins only!') }}</b></div>

    <!-- No price or 0 (the store's setting): the owner's button, or nothing. -->
    <div v-else-if="zero" class="product-buy__buttons">
      <q-btn
          v-if="!zero.hide"
          :label="zero.label"
          class="buy-btn"
          :class="[buttonText.class, paddingVars.cls]"
          :style="[buttonText.style, buttonColors]"
          :color="buttonBg ? undefined : 'secondary'"
          :outline="d.button_style === 'outline'"
          :unelevated="d.button_style !== 'outline'"
          v-bind="zeroPriceLink(zero)"
      />
    </div>

    <template v-else-if="p.product.is_in_stock">
      <!-- The product's questions for the shopper (writing on a cake, a photo to print…). -->
      <ProductFieldsForm v-if="p.fields" :pf="p.fields" :prices="p.product.prices" :base-price="(p.selectedVariation?.prices || p.product.prices)?.price ?? null" />
      <!-- Same box as the cart rows (2026-12-14): rounded − n + by default; Style → Quantity Box. -->
      <div v-if="d.show_quantity !== false" class="pq q-mb-md" :class="`pq--${qtyLook}`" :style="qtyVars">
        <button type="button" class="pq__step" :aria-label="t('Decrease quantity: {name}', { name: p.product.name })" :disabled="Number(p.quantity) <= Number(p.product?.add_to_cart?.minimum || 1)" @click="p.decreaseQty(); sayQty()">−</button>
        <input :id="fid('f2')"
            v-model.number="p.quantity"
            class="pq__n"
            type="number"
            inputmode="numeric"
            :min="p.product?.add_to_cart?.minimum"
            :max="p.product?.add_to_cart?.maximum"
            :aria-label="t('Quantity for {name}', { name: p.product.name })"
        />
        <button type="button" class="pq__step" :aria-label="t('Increase quantity: {name}', { name: p.product.name })" @click="p.increaseQty(p.product.add_to_cart?.maximum); sayQty()">+</button>
        <!-- Screen readers: the new quantity after − / + (empty until a press, so the server's HTML matches). -->
        <span class="sr-text" aria-live="polite">{{ qtySaid }}</span>
      </div>

      <div class="product-buy__buttons">
        <q-btn
            :label="d.button_label || t('Add to Cart')"
            :icon="buyIcon && !iconAtEnd ? buyIcon : undefined"
            :icon-right="buyIcon && iconAtEnd ? buyIcon : undefined"
            class="buy-btn"
            :class="[buttonText.class, paddingVars.cls, iconPlace.cls, { 'has-icon-gap': hasIconGap }]"
            :style="[buttonText.style, buttonColors, iconVars]"
            :color="buttonBg ? undefined : 'secondary'"
            :outline="d.button_style === 'outline'"
            :unelevated="d.button_style !== 'outline'"
            :disable="notReady"
            :aria-describedby="missing ? fid('need') : undefined"
            :loading="p.cart.state.loading.cart"
            @click="buy"
        >
          <q-tooltip v-if="missing">{{ t('Please select a variation first.') }}</q-tooltip>
        </q-btn>

        <q-btn
            v-if="d.show_quick_checkout !== false"
            :label="d.quick_label || t('Quick Checkout')"
            data-quick-checkout
            class="buy-btn quick-checkout-btn"
            :class="[buttonText.class, paddingVars.cls]"
            :style="[buttonText.style, quickColors]"
            :color="quickBg ? undefined : 'accent'"
            to="/checkout"
            :disable="notReady"
            :aria-describedby="missing ? fid('need') : undefined"
            :loading="p.cart.state.loading.quickbuy"
            @click="buy"
        >
          <q-tooltip v-if="missing">{{ t('Please select a variation first.') }}</q-tooltip>
        </q-btn>
      </div>
    </template>

    <!-- Sold out: "Notify me when it's back" with the built-in look, unless the page has a
         Back In Stock Form block (app.css hides this copy then). -->
    <BackInStockForm v-else class="bis-fallback" :product="p.product" />
    </template>
  </div>
</template>

<script setup>
import { useFieldIds } from 'src/utils/field-id.js'
import SwatchChoices from 'src/components/shop/SwatchChoices.vue'
import { hasSwatches } from 'src/utils/swatch.js'
import ProductFieldsForm from 'src/components/product/ProductFieldsForm.vue'
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue'
import { matAdd, matArrowDropDown, matCancel, matShoppingBag, matShoppingCart } from '@quasar/extras/material-icons'
import { iconAlign } from 'src/utils/icon-align.js'
import BackInStockForm from 'src/components/product/BackInStockForm.vue'
import GiftCardForm from 'src/components/product/GiftCardForm.vue'
import BookingBlock from 'src/components/blocks/BookingBlock.vue'
import { giftSettings } from 'src/utils/gift-card.js'
import { t } from 'src/i18n/index.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { DEVICES, asResponsive, setResponsiveVar, toCssLength } from 'src/composables/useSectionStyle.js'
import { gradientOf } from 'src/utils/gradient.js'
import { zeroPriceButton, zeroPriceLink } from 'src/utils/zero-price.js'

const fid = useFieldIds()
// Quantity box look (Style → Quantity Box): round (default) / square / filled / plain (no frame).
const qtyLook = computed(() => (['square', 'filled', 'plain'].includes(d.value.qty_look) ? d.value.qty_look : 'round'))
const qtyVars = computed(() => {
  const v = {}
  const c = resolveGlobalColor(d.value.qty_color)
  if (c) v['--pq-c'] = c
  const h = toCssLength(d.value.qty_height)
  if (h) v['--pq-h'] = h
  return v
})

/**
 * "Add To Cart" (product page template): the variant choices, the quantity,
 * "Add to Cart" and "Quick Checkout". Nothing to buy while out of stock (the
 * Stock Note block says so).
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const p = inject('productPage', null)
// The page picks its starting choices before this block hydrates: draw them only once it is mounted.
const mounted = ref(false)
onMounted(() => { mounted.value = true })
// The quantity after − / +, said by screen readers (the field's own number isn't re-read).
const qtySaid = ref('')
const sayQty = () => nextTick(() => { qtySaid.value = t('Quantity: {n}', { n: p?.quantity }) })
const chosen = (name) => (mounted.value ? p.selectedVariations[name] : undefined)
const d = computed(() => props.data.data || {})
// Options still to choose: the buttons keep their full colour (a faded one read as a broken colour, 2026-12-11) and a
// press shows what's missing instead. Only while the chosen combination loads, or can't be bought, are they off.
const tried = ref(false)
const missing = computed(() => mounted.value && p?.isVariable ? p.availableAttributes.find((a) => !p.selectedVariations[a.name]) || null : null)
watch(missing, (m) => { if (!m && p.variationError === t('Please choose an option.')) p.variationError = '' })
const notReady = computed(() => mounted.value && !missing.value && p?.shouldDisableCartButtons)
function buy(e) {
  if (!missing.value) return p.addToCartHandler(e)
  e?.preventDefault?.()
  tried.value = true
  p.variationError = t('Please choose an option.')
  const group = [...document.querySelectorAll('.pb-option')].find((el) => el.offsetParent !== null && el.dataset.option === missing.value.name)
  if (!group) return
  group.scrollIntoView({ behavior: 'smooth', block: 'center' })
  group.querySelector('button:not(:disabled), input')?.focus({ preventScroll: true })
}
const zero = computed(() => zeroPriceButton(p?.product, { onProductPage: true }))
const gift = computed(() => !!giftSettings(p?.product))
// A service shown as a product (Appointments): its Booking calendar in this block's place.
const bookingService = computed(() => Number(p?.product?.extensions?.qwoo_booking?.service_id) || 0)
const bookingData = computed(() => ({ data: { service_id: String(bookingService.value), title: '', show_description: false } }))

const buttonText = computed(() => textStyle(d.value, tsKeys('button'), 'buttons'))
const buttonBg = computed(() => resolveGlobalColor(d.value.button_bg))
const quickBg = computed(() => resolveGlobalColor(d.value.quick_bg))
const angle = computed(() => d.value.gradient_angle ?? 90)
// Outline: the button colour draws the border and text; filled: a second colour makes a gradient.
const buttonColors = computed(() => {
  if (d.value.button_style === 'outline') {
    return { ...(buttonBg.value ? { color: `${buttonBg.value} !important` } : {}), background: 'transparent' }
  }
  const bg = gradientOf(d.value.button_bg, d.value.button_bg2, angle.value)
  return { ...(bg ? { background: bg } : {}), ...(d.value.button_text ? { color: resolveGlobalColor(d.value.button_text) } : {}) }
})
const quickColors = computed(() => {
  const bg = gradientOf(d.value.quick_bg, d.value.quick_bg2, angle.value)
  return { ...(bg ? { background: bg } : {}), ...(d.value.quick_text ? { color: resolveGlobalColor(d.value.quick_text) } : {}) }
})
// Content → Icon on the Add to Cart button: position, size, space from the text (per screen size).
const BUY_ICONS = { add: matAdd, bag: matShoppingBag, cart: matShoppingCart }
const buyIcon = computed(() => BUY_ICONS[d.value.icon] || null)
const iconAtEnd = computed(() => d.value.icon_position === 'end')
const hasIconGap = computed(() => !!buyIcon.value && DEVICES.some((device) => { const v = asResponsive(d.value.icon_gap)[device]; return v !== '' && v != null }))
// Style → Icon Alignment / Icon Offset.
const iconPlace = computed(() => iconAlign(buyIcon.value ? d.value : {}))
const iconVars = computed(() => {
  const v = {}
  const size = toCssLength(d.value.icon_size)
  if (size) v['--pb-icon'] = size
  setResponsiveVar(v, '--pb-icon-gap', d.value.icon_gap, toCssLength)
  Object.assign(v, iconPlace.value.vars)
  return v
})
const radiusVar = computed(() => {
  const r = toCssLength(d.value.button_radius)
  return r ? { '--pb-btn-radius': r } : {}
})
// Style → Button Padding (both buttons), per side and screen size, like the Button block's.
const paddingVars = computed(() => {
  const vars = {}
  const cls = {}
  const r = asResponsive(d.value.btn_padding)
  const last = {}
  for (const [device, suffix, short] of [['desktop', '', 'd'], ['tablet', '-t', 't'], ['mobile', '-m', 'm']]) {
    const box = r[device] && typeof r[device] === 'object' ? r[device] : {}
    for (const side of ['top', 'right', 'bottom', 'left']) {
      // A side left empty on a smaller screen keeps the bigger screen's.
      let v = toCssLength(box[side])
      if (v === null || v === undefined || v === '') v = last[side]
      if (v === null || v === undefined || v === '') continue
      last[side] = v
      vars[`--pbp-${side}${suffix}`] = v
      cls[`pbp-${side[0]}-${short}`] = true
    }
  }
  return { vars, cls }
})

const choiceStyle = computed(() => (['buttons', 'cards'].includes(d.value.choice_style) ? d.value.choice_style : 'select'))
// Values With A Colour As: circles / circles with names / buttons with a colour dot.
const swatchLook = computed(() => (['named', 'chips'].includes(d.value.swatch_look) ? d.value.swatch_look : 'dots'))
const swatched = (attribute) => hasSwatches(p.getOptionsWithDisabled(attribute))
const choiceVars = computed(() => {
  const v = {}
  const c = resolveGlobalColor(d.value.choice_color)
  if (c) v['--pb-on'] = c
  const r = toCssLength(d.value.choice_radius)
  if (r) v['--pb-radius'] = r
  return v
})
// A price on each choice when the options cost different amounts (from the
// store's variation prices). Otherwise only the chosen card shows the price;
// older stores send no variation prices, so it waits for the chosen variation.
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
function choicePriceOf(name, value) {
  const chosen = p.selectedVariations[name] === value
  if (p.choicePricesDiffer) {
    // An option that doesn't change the price (a coffee type when only the
    // weight does) shows the owner's text instead, or nothing.
    const price = p.choicePrice(name, value)
    if (price) return price
    const text = String(d.value.same_price_text || '').trim()
    return text && p.choiceSamePrice?.(name, value) ? escapeHtml(text) : ''
  }
  if (choiceStyle.value !== 'cards' || !chosen) return ''
  return p.choicePrice(name, value) || (p.selectedVariation && !p.variationLoading ? p.safeVariationPrice : '')
}
function choose(name, value) {
  p.selectedVariations[name] = p.selectedVariations[name] === value ? null : value
  p.onVariationChange()
}
</script>

<style scoped>
.pb-option.is-missing > label { color: var(--q-negative); }
.pb-need { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.product-buy__buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.is-full .product-buy__buttons { flex-direction: column; }
.is-full .buy-btn { width: 100%; }
.product-buy--equal .product-buy__buttons .buy-btn { flex: 1 1 0; }
.buy-btn { border-radius: var(--pb-btn-radius, 4px); min-height: 48px; padding-inline: 24px; }
.buy-btn :deep(.q-icon) { font-size: var(--pb-icon, 1.715em); }
.buy-btn.has-icon-gap { --pb-gap-now: var(--pb-icon-gap, 12px); }
@media (max-width: 1023px) { .buy-btn.has-icon-gap { --pb-gap-now: var(--pb-icon-gap-t, var(--pb-icon-gap, 12px)); } }
@media (max-width: 767px) { .buy-btn.has-icon-gap { --pb-gap-now: var(--pb-icon-gap-m, var(--pb-icon-gap-t, var(--pb-icon-gap, 12px))); } }
.buy-btn.has-icon-gap :deep(.q-icon.on-left) { margin-inline: 0 var(--pb-gap-now); }
.buy-btn.has-icon-gap :deep(.q-icon.on-right) { margin-inline: var(--pb-gap-now) 0; }
/* Button Padding, per side and screen size (beats the built-in padding and min-height). */
@media (min-width: 1024px) {
  .pbp-t-d { padding-top: var(--pbp-top) !important; min-height: 0; }
  .pbp-r-d { padding-right: var(--pbp-right) !important; }
  .pbp-b-d { padding-bottom: var(--pbp-bottom) !important; min-height: 0; }
  .pbp-l-d { padding-left: var(--pbp-left) !important; }
}
@media (min-width: 768px) and (max-width: 1023px) {
  .pbp-t-t { padding-top: var(--pbp-top-t, var(--pbp-top)) !important; min-height: 0; }
  .pbp-r-t { padding-right: var(--pbp-right-t, var(--pbp-right)) !important; }
  .pbp-b-t { padding-bottom: var(--pbp-bottom-t, var(--pbp-bottom)) !important; min-height: 0; }
  .pbp-l-t { padding-left: var(--pbp-left-t, var(--pbp-left)) !important; }
}
@media (max-width: 767px) {
  .pbp-t-m { padding-top: var(--pbp-top-m, var(--pbp-top-t, var(--pbp-top))) !important; min-height: 0; }
  .pbp-r-m { padding-right: var(--pbp-right-m, var(--pbp-right-t, var(--pbp-right))) !important; }
  .pbp-b-m { padding-bottom: var(--pbp-bottom-m, var(--pbp-bottom-t, var(--pbp-bottom))) !important; min-height: 0; }
  .pbp-l-m { padding-left: var(--pbp-left-m, var(--pbp-left-t, var(--pbp-left))) !important; }
}
.pb-choices { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.pb-choices--cards { flex-direction: column; gap: 10px; }
.pb-choice { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 8px 18px; border: 1.5px solid rgba(0, 0, 0, .16); border: 1.5px solid color-mix(in srgb, currentColor 16%, transparent); border-radius: var(--pb-radius, 12px); background: transparent; color: inherit; font: inherit; font-weight: 600; cursor: pointer; text-align: start; }
.pb-choices--cards .pb-choice { width: 100%; padding: 14px 16px; }
.pb-choice:hover:not(:disabled) { border-color: var(--pb-on, var(--q-secondary)); }
.pb-choice.is-on { border-color: var(--pb-on, var(--q-secondary)); box-shadow: inset 0 0 0 1px var(--pb-on, var(--q-secondary)); }
.pb-choice:disabled { opacity: .45; cursor: not-allowed; text-decoration: line-through; }
.pb-choice__dot { width: 18px; height: 18px; flex: none; border-radius: 50%; border: 2px solid rgba(0, 0, 0, .3); border: 2px solid color-mix(in srgb, currentColor 30%, transparent); }
.pb-choice.is-on .pb-choice__dot { border-color: var(--pb-on, var(--q-secondary)); background: radial-gradient(circle, var(--pb-on, var(--q-secondary)) 0 45%, transparent 50%); }
.pb-choice__price { margin-inline-start: auto; font-weight: 700; }
.pb-choices--buttons .pb-choice { flex-direction: column; align-items: flex-start; justify-content: center; gap: 0; }
.pb-choices--buttons .pb-choice__price { margin-inline-start: 0; font-size: .85em; font-weight: 400; opacity: .8; }
.pb-choice__price :deep(del) { opacity: .55; font-weight: 400; margin-inline-end: 6px; }
</style>

<style scoped>
.pq { display: inline-flex; align-items: center; height: var(--pq-h, 44px); border: 1.5px solid var(--pq-c, color-mix(in srgb, currentColor 18%, transparent)); border-radius: 999px; }
.pq--square { border-radius: 8px; }
.pq--filled { border-color: transparent; background: var(--pq-c, color-mix(in srgb, currentColor 7%, transparent)); }
.pq--plain { border-color: transparent; }
.pq__step { width: var(--pq-h, 44px); height: 100%; border: 0; background: none; color: inherit; font: inherit; font-size: 20px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; }
.pq__step:disabled { opacity: .35; cursor: default; }
.pq__n { width: 40px; height: 100%; border: 0; background: none; color: inherit; font: inherit; font-weight: 700; text-align: center; font-variant-numeric: tabular-nums; -moz-appearance: textfield; appearance: textfield; padding: 0; }
.pq__n::-webkit-outer-spin-button, .pq__n::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.pq__step:focus-visible, .pq__n:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; border-radius: 6px; }
</style>
