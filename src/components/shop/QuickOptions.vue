<template>
  <!-- Phones: a sheet from the bottom (like Sort and Filters). Computers: a window in the middle. -->
  <q-dialog
      :model-value="!!product"
      :position="phone ? 'bottom' : 'standard'"
      @update:model-value="(open) => { if (!open) close() }"
  >
    <div v-if="product" class="quick-options" :class="{ 'quick-options--sheet': phone }" data-sheet role="dialog" :aria-label="t('Choose options')">
      <div v-if="phone" class="quick-options__grip" aria-hidden="true" v-on="drag"><span /></div>
      <div class="quick-options__head" v-on="phone ? drag : {}">
        <b>{{ t('Choose options') }}</b>
        <q-btn flat round dense :icon="matClose" :aria-label="t('Close')" @click="close" />
      </div>

      <div class="quick-options__body">
        <div class="quick-options__photos">
          <div v-if="phone" class="quick-options__strip">
            <img v-for="(img, i) in photos" :key="img.src" :src="img.src" :alt="img.alt || product.name" :loading="i ? 'lazy' : 'eager'" draggable="false">
          </div>
          <template v-else>
            <img class="quick-options__main" :src="photos[photoIndex]?.src" :alt="photos[photoIndex]?.alt || product.name">
            <div v-if="photos.length > 1" class="quick-options__thumbs">
              <button
                  v-for="(img, i) in photos"
                  :key="img.src"
                  type="button"
                  :class="{ 'is-on': i === photoIndex }"
                  :aria-label="t('Photo {n}', { n: i + 1 })"
                  :aria-pressed="i === photoIndex ? 'true' : 'false'"
                  @click="photoIndex = i"
              ><img :src="img.thumbnail || img.src" alt="" loading="lazy"></button>
            </div>
          </template>
        </div>

        <div class="quick-options__side">
          <div>
            <div class="quick-options__name">{{ product.name }}</div>
            <!-- eslint-disable-next-line vue/no-v-html -- the price, built from numbers (escaped) -->
            <div class="quick-options__price" v-html="o.selectedVariation.value && !o.variationLoading.value ? variationPrice : price" />
            <!-- The short description: a few lines, the rest behind "More", so the options stay in view. -->
            <template v-if="about">
              <!-- eslint-disable-next-line vue/no-v-html -- sanitized, as on the product page -->
              <div :id="aboutId" ref="aboutEl" class="quick-options__about" :class="{ 'is-open': aboutOpen, 'is-cut': aboutCut && !aboutOpen }" v-html="about" />
              <button v-if="aboutCut" type="button" class="quick-options__more quick-options__more--about" :aria-expanded="aboutOpen ? 'true' : 'false'" :aria-controls="aboutId" @click="aboutOpen = !aboutOpen">{{ aboutOpen ? t('Less') : t('More') }}</button>
            </template>
          </div>

          <div v-for="attribute in o.availableAttributes.value" :key="attribute.name" class="quick-options__group" :class="{ 'is-missing': tried && !o.selectedVariations.value[attribute.name] }" :data-option="attribute.name">
            <div class="quick-options__label">{{ attribute.name }}<template v-if="o.selectedVariations.value[attribute.name]">: {{ o.selectedVariations.value[attribute.name] }}</template></div>
            <SwatchChoices
                v-if="hasSwatches(o.getOptionsWithDisabled(attribute))"
                :options="o.getOptionsWithDisabled(attribute)"
                :selected="o.selectedVariations.value[attribute.name]"
                :label="attribute.name"
                @pick="choose(attribute.name, $event)"
            />
            <div v-else class="quick-options__choices" role="radiogroup" :aria-label="attribute.name">
              <button
                  v-for="opt in o.getOptionsWithDisabled(attribute)"
                  :key="opt.value"
                  type="button"
                  role="radio"
                  class="quick-options__choice"
                  :class="{ 'is-on': o.selectedVariations.value[attribute.name] === opt.value }"
                  :aria-checked="o.selectedVariations.value[attribute.name] === opt.value ? 'true' : 'false'"
                  :disabled="opt.disable"
                  @click="choose(attribute.name, opt.value)"
              >{{ opt.label }}</button>
            </div>
          </div>
          <!-- The product's questions for the shopper (src/utils/product-fields.js). -->
          <ProductFieldsForm :pf="o.fields" :prices="product.prices" :base-price="(o.selectedVariation.value?.prices || product.prices)?.price ?? null" compact />
          <div v-if="tried && o.shouldDisableCartButtons.value" class="text-negative text-caption" role="alert">{{ t('Please choose an option.') }}</div>
          <div v-else-if="outOfStock" class="text-negative text-caption" role="alert">{{ t('Out of stock') }}</div>

          <button type="button" class="quick-options__more" @click="fullDetails">{{ t('Full details') }}</button>
        </div>
      </div>

      <div class="quick-options__foot">
        <div class="quick-options__qty">
          <button type="button" :aria-label="t('Decrease quantity')" :disabled="quantity <= 1" @click="quantity--">−</button>
          <span aria-live="polite">{{ quantity }}</span>
          <button type="button" :aria-label="t('Increase quantity')" :disabled="quantity >= maxQty" @click="quantity++">+</button>
        </div>
        <q-btn
            class="quick-options__add"
            :class="{ 'is-waiting': o.shouldDisableCartButtons.value }"
            :aria-disabled="o.shouldDisableCartButtons.value ? 'true' : undefined"
            color="secondary"
            unelevated
            no-caps
            :loading="adding || o.variationLoading.value"
            :disable="outOfStock"
            :label="t('Add to cart')"
            @click="add"
        />
      </div>
    </div>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useRouter } from 'vue-router'
import { matClose } from '@quasar/extras/material-icons'
import cart from 'src/stores/cart.js'
import { closeQuickOptions, quickOptions } from 'src/composables/useQuickOptions.js'
import { useProductOptions } from 'src/composables/useProductOptions.js'
import { productPriceHtml } from 'src/utils/product-price.js'
import { useSheetDrag } from 'src/composables/useSheetDrag.js'
import { loopItemUrl } from 'src/components/loops/loop-item.js'
import { t } from 'src/i18n/index.js'
import ProductFieldsForm from 'src/components/product/ProductFieldsForm.vue'
import SwatchChoices from 'src/components/shop/SwatchChoices.vue'
import { hasSwatches } from 'src/utils/swatch.js'
import { useSanitizedDescription } from 'src/composables/useSanitizedHtml.js'

/**
 * "Choose options" from a product card (the card's Add to Cart Button → Products With
 * Options: Choose in a popup): the product's photos, its options, a quantity and Add to
 * cart, without leaving the list. Once in the layout; opened by openQuickOptions(product).
 * The choosing itself is the product page's (useProductOptions).
 */
const $q = useQuasar()
const router = useRouter()
const product = computed(() => quickOptions.product)
const o = useProductOptions(product)
const phone = computed(() => $q.screen.lt.md)
const close = () => closeQuickOptions()
const drag = useSheetDrag(close)

const quantity = ref(1)
const photoIndex = ref(0)
const tried = ref(false)
const adding = ref(false)

// The short description, unless it has no words (an empty paragraph).
const shortHtml = useSanitizedDescription(() => product.value?.short_description)
const about = computed(() => (String(shortHtml.value || '').replace(/<[^>]*>|&nbsp;|\s/g, '') ? shortHtml.value : ''))
const aboutId = 'quick-options-about'
const aboutEl = ref(null)
const aboutOpen = ref(false)
const aboutCut = ref(false)
watch([aboutEl, about, phone], () => {
  aboutOpen.value = false
  nextTick(() => { aboutCut.value = !!aboutEl.value && aboutEl.value.scrollHeight > aboutEl.value.clientHeight + 4 })
}, { flush: 'post' })

// A product opened: nothing chosen yet. Its variations' prices come once from the store.
watch(product, (p) => {
  o.resetVariations()
  o.fields.reset()
  quantity.value = 1
  photoIndex.value = 0
  tried.value = false
  if (p) {
    o.loadVariationPrices()
    o.applyStartChoices()
  }
})
// Moving to another page closes it.
watch(() => router.currentRoute.value.fullPath, close)

const price = computed(() => productPriceHtml(product.value))
// A product with questions and no options: its stock and limits are its own.
const variationPrice = computed(() => productPriceHtml(o.selectedVariation.value))
// The chosen variation's own photo first, then the product's.
const photos = computed(() => {
  const own = product.value?.images || []
  const chosen = o.selectedVariation.value?.images?.[0]
  const list = chosen?.src && !own.some((img) => img.src === chosen.src) ? [chosen, ...own] : own
  return list.length ? list : [{ src: '/placeholder.svg', alt: '' }]
})
watch(() => o.selectedVariation.value?.id, () => {
  const chosen = o.selectedVariation.value?.images?.[0]
  const i = chosen?.src ? photos.value.findIndex((img) => img.src === chosen.src) : -1
  if (i >= 0) photoIndex.value = i
})
const outOfStock = computed(() => (o.isVariable.value ? !!o.selectedVariation.value && o.selectedVariation.value.is_in_stock === false : product.value?.is_in_stock === false))
const maxQty = computed(() => Number((o.isVariable.value ? o.selectedVariation.value : product.value)?.add_to_cart?.maximum) || 99)
watch(maxQty, (max) => { if (quantity.value > max) quantity.value = max })

function choose(name, value) {
  const picks = o.selectedVariations.value
  // A second tap takes the choice off.
  if (picks[name] === value) delete picks[name]
  else picks[name] = value
  o.onVariationChange()
}

// Add to cart looks off until every option is chosen, but still answers a tap: it shows
// the first option still missing (scrolled into view, its first choice focused).
function showMissing() {
  tried.value = true
  const missing = o.availableAttributes.value.find((a) => !o.selectedVariations.value[a.name])
  if (!missing) return
  const group = [...document.querySelectorAll('.quick-options__group')].find((el) => el.dataset.option === missing.name)
  if (!group) return
  group.scrollIntoView({ behavior: 'smooth', block: 'center' })
  group.querySelector('.quick-options__choice:not(:disabled)')?.focus({ preventScroll: true })
}

async function add() {
  if (o.shouldDisableCartButtons.value) {
    showMissing()
    return
  }
  const chosen = o.chosenForCart()
  if (!chosen && o.isVariable.value) {
    tried.value = true
    return
  }
  // Questions for the shopper: answered before the add.
  if (!o.fields.validate()) {
    o.fields.showFirstError(document.querySelector('.quick-options') || document)
    return
  }
  const answers = o.fields.forCart()
  if (adding.value) return
  adding.value = true
  try {
    const p = product.value
    close()
    await cart.add(p.id, quantity.value, chosen ? chosen.id : null, chosen ? chosen.variation : null, $q, '', true, answers)
  } finally {
    adding.value = false
  }
}

function fullDetails() {
  const to = loopItemUrl('product', product.value)
  close()
  if (to) router.push(to)
}
</script>

<style scoped>
.quick-options {
  display: flex; flex-direction: column;
  width: 760px; max-width: 94vw; max-height: 86vh;
  background: var(--q-primary, #fff); color: var(--q-text, inherit);
  border-radius: 18px; overflow: hidden;
}
/* Phones: half the screen at most (its content scrolls inside), so it's easy to drag down and close. */
.quick-options--sheet { width: 100vw; max-width: 100vw; max-height: 50vh; border-radius: 20px 20px 0 0; }
.quick-options__grip { display: flex; justify-content: center; padding: 8px 0 2px; touch-action: none; cursor: grab; }
.quick-options__grip span { width: 40px; height: 4px; border-radius: 4px; background: currentColor; opacity: .25; }
.quick-options__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px 8px 16px; }
.quick-options--sheet .quick-options__head { touch-action: none; padding-top: 2px; }
.quick-options__body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 20px; padding: 0 16px 16px; overflow-y: auto; }
.quick-options--sheet .quick-options__body { grid-template-columns: minmax(0, 1fr); gap: 10px; padding-bottom: 10px; }
.quick-options--sheet .quick-options__side { gap: 10px; }
.quick-options--sheet .quick-options__name { font-size: 16px; }
.quick-options--sheet .quick-options__foot { padding-top: 8px; padding-bottom: calc(8px + env(safe-area-inset-bottom, 0px)); }
.quick-options__main { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 12px; }
.quick-options__thumbs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.quick-options__thumbs button { width: 52px; height: 52px; padding: 0; border: 2px solid transparent; border-radius: 10px; background: none; overflow: hidden; cursor: pointer; }
.quick-options__thumbs button.is-on { border-color: currentColor; }
.quick-options__thumbs img { display: block; width: 100%; height: 100%; object-fit: cover; }
.quick-options__strip { display: flex; gap: 8px; overflow-x: auto; scroll-snap-type: x mandatory; -webkit-overflow-scrolling: touch; }
/* Small square photos, so the options show without scrolling in the half-screen sheet. */
.quick-options__strip img { flex: none; width: min(36vw, 16vh); height: min(36vw, 16vh); object-fit: cover; border-radius: 10px; scroll-snap-align: start; }
.quick-options__side { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.quick-options__name { font-size: 18px; font-weight: 600; line-height: 1.3; }
.quick-options__price { margin-top: 2px; opacity: .85; }
.quick-options__about { margin-top: 6px; max-height: calc(4 * 1.45em); overflow: hidden; font-size: 14px; line-height: 1.45; opacity: .85; overflow-wrap: anywhere; }
.quick-options__about.is-cut { -webkit-mask-image: linear-gradient(#000 60%, transparent); mask-image: linear-gradient(#000 60%, transparent); }
.quick-options__about.is-open { max-height: none; }
.quick-options__about :deep(:is(p, ul, ol, li)) { margin: 0; }
.quick-options__about :deep(:is(ul, ol)) { padding: 0; padding-inline-start: 1.2em; }
.quick-options__about :deep(:is(h1, h2, h3, h4, h5, h6)) { margin: 0; font-size: inherit; line-height: inherit; font-weight: 700; }
.quick-options__about :deep(img) { display: none; }
.quick-options__more--about { font-size: 13px; }
/* Phones: the closed list runs in one line ("6 pralines · a box · …"), the half-screen sheet has little room. */
.quick-options--sheet .quick-options__about { margin-top: 4px; }
.quick-options--sheet .quick-options__about:not(.is-open) { max-height: calc(2 * 1.45em); }
.quick-options--sheet .quick-options__about:not(.is-open) :deep(:is(ul, ol)) { padding: 0; list-style: none; }
.quick-options--sheet .quick-options__about:not(.is-open) :deep(li) { display: inline; }
.quick-options--sheet .quick-options__about:not(.is-open) :deep(li:not(:last-child))::after { content: ' · '; }
.quick-options__label { font-size: 13px; font-weight: 600; margin-bottom: 6px; }
.quick-options__choices { display: flex; flex-wrap: wrap; gap: 8px; }
.quick-options__group.is-missing .quick-options__label { color: var(--q-negative); }
.quick-options__add.is-waiting { opacity: .45; }
.quick-options__choice { border: 1.5px solid rgba(0, 0, 0, .18); border: 1.5px solid color-mix(in srgb, currentColor 18%, transparent); background: transparent; color: inherit; border-radius: 999px; padding: 6px 14px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.quick-options__choice:hover { border-color: currentColor; }
.quick-options__choice.is-on { background: var(--q-secondary); border-color: var(--q-secondary); color: var(--q-primary, #fff); }
.quick-options__choice:disabled { opacity: .4; text-decoration: line-through; cursor: default; border-color: rgba(0, 0, 0, .18); border-color: color-mix(in srgb, currentColor 18%, transparent); }
.quick-options__more { align-self: flex-start; padding: 4px 0; border: 0; background: none; color: inherit; font: inherit; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.quick-options__foot { display: flex; align-items: center; gap: 12px; padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid rgba(0, 0, 0, .1); border-top: 1px solid color-mix(in srgb, currentColor 10%, transparent); }
.quick-options__qty { display: inline-flex; align-items: center; border: 1.5px solid rgba(0, 0, 0, .18); border: 1.5px solid color-mix(in srgb, currentColor 18%, transparent); border-radius: 999px; }
.quick-options__qty button { width: 38px; height: 40px; border: 0; background: none; color: inherit; font-size: 18px; cursor: pointer; }
.quick-options__qty button:disabled { opacity: .35; cursor: default; }
.quick-options__qty span { min-width: 24px; text-align: center; font-weight: 700; font-variant-numeric: tabular-nums; }
.quick-options__add { flex: 1; min-height: 44px; border-radius: 999px; }
</style>
