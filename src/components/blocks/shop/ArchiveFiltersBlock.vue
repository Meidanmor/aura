<template>
  <!-- Phones: a tap beside the open drawer closes it. -->
  <div v-if="a" class="filters-backdrop" :class="{ shown: a.filtersOpen }" aria-hidden="true" @click="a.filtersOpen = false" />
  <div v-if="a" ref="wrapEl" class="filters-wrap flex" :class="{ shown: a.filtersOpen }" data-sheet @pointerdown.stop>
    <!-- Phones: a sheet from the bottom, dragged down by its handle or title to close. -->
    <div class="filters-grip" aria-hidden="true" v-on="drag"><span /></div>
    <q-scroll-area class="fit filters-scroll">
      <div class="sticky filters-drawer-header flex justify-between q-mb-md" v-on="drag">
        <div class="text-h6" :class="headingText.class" :style="headingText.style">{{ d.title || t('Filters') }}</div>
        <q-btn class="filters-close" :icon="matClose" flat dense :aria-label="t('Close filters drawer')" @click="a.filtersOpen = false" />
      </div>

      <div v-if="d.show_search !== false" class="q-mb-md">
        <q-input :for="fid('f1')" v-model="a.search" filled :label="t('Search products...')" debounce="300" />
      </div>

      <template v-if="a.mode === 'shop' && d.show_categories !== false">
        <div v-if="!ready && !a.categoryOptions.length" class="filters-inner-wrap">
          <q-skeleton type="rect" class="q-mb-md" />
        </div>
        <q-card v-else-if="categoryChoices.length" class="filters-inner-wrap q-pa-md q-mb-md">
          <div class="text-subtitle1 q-mb-sm">{{ t('Filter by Category') }}</div>
          <q-option-group v-model="a.selectedCategory" :options="categoryChoices" type="checkbox" color="secondary" role="group" :aria-label="t('Filter by Category')">
            <template #label="opt">{{ opt.label }}<template v-if="opt.count != null">{{ ' ' }}<bdi class="filters-count">({{ opt.count }})</bdi></template></template>
          </q-option-group>
        </q-card>
      </template>

      <!-- Product attributes (taste, size…): the server loads the list with the page (older pages: after mount). -->
      <template v-if="d.show_attributes && (ready || shownAttributes.length)">
        <q-card v-for="attr in attributeLists" :key="attr.taxonomy" class="filters-inner-wrap q-pa-md q-mb-md">
          <div class="text-subtitle1 q-mb-sm">{{ attr.name }}</div>
          <!-- Values with a colour: swatches (with names), several can be on. -->
          <SwatchChoices
              v-if="hasSwatches(attr.choices)"
              :options="attr.choices"
              :selected="a.selectedAttributes[attr.taxonomy] || []"
              look="named"
              :label="attr.name"
              multi
              @pick="toggle(attr.taxonomy, $event)"
          />
          <div v-else-if="d.attributes_style === 'chips'" class="filters-chips" role="group" :aria-label="attr.name">
            <button
                v-for="term in attr.choices"
                :key="term.value"
                type="button"
                class="filters-chip"
                :class="{ 'is-on': isOn(attr.taxonomy, term.value) }"
                :aria-pressed="isOn(attr.taxonomy, term.value) ? 'true' : 'false'"
                @click="toggle(attr.taxonomy, term.value)"
            >{{ term.label }}<template v-if="term.count != null">{{ ' ' }}<bdi class="filters-count">({{ term.count }})</bdi></template></button>
          </div>
          <q-option-group
              v-else
              :model-value="a.selectedAttributes[attr.taxonomy] || []"
              :options="attr.choices"
              type="checkbox"
              color="secondary"
              @update:model-value="(v) => setTerms(attr.taxonomy, v)"
          >
            <template #label="opt">{{ opt.label }}<template v-if="opt.count != null">{{ ' ' }}<bdi class="filters-count">({{ opt.count }})</bdi></template></template>
          </q-option-group>
        </q-card>
      </template>

      <PriceFilterCard v-if="d.show_price !== false && !(a.priceMin != null && a.priceMax != null && Number(a.priceMax) <= Number(a.priceMin))" v-model="a.priceRange" :min="a.priceMin" :max="a.priceMax" @change="a.onPriceChange" />

      <q-card v-if="d.show_stock" class="filters-inner-wrap q-pa-md q-mb-md">
        <q-toggle v-model="a.inStock" :label="t('In stock only')" color="secondary" />
      </q-card>
    </q-scroll-area>
    <div class="filters-actions">
      <q-btn flat no-caps class="filters-actions__clear" :label="t('Clear')" :disable="!hasFilters" @click="clearAll" />
      <q-btn unelevated no-caps color="secondary" class="filters-actions__show" :label="showLabel" @click="a.filtersOpen = false" />
    </div>
  </div>
</template>

<script setup>
import { useFieldIds } from 'src/utils/field-id.js'
import SwatchChoices from 'src/components/shop/SwatchChoices.vue'
import { hasSwatches } from 'src/utils/swatch.js'
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { trapFocus } from 'src/utils/focus-trap.js'
import { matClose } from '@quasar/extras/material-icons'
import PriceFilterCard from 'components/shop/PriceFilterCard.vue'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { detailKeys, pickDetails } from 'src/utils/product-details.js'
import { useSheetDrag } from 'src/composables/useSheetDrag.js'
import { t, tn } from 'src/i18n/index.js'

const fid = useFieldIds()

/**
 * "Filters" (All products / category page template): search, categories
 * (All products only) and price. A drawer on phones, opened by the Sort
 * block's "Filters" button.
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const a = inject('productArchive', null)
const d = computed(() => props.data.data || {})
const headingText = computed(() => textStyle(d.value, tsKeys('heading')))

// Phones (the sheet from the bottom): Tab stays inside while it's open, Escape closes it,
// focus goes back to the Filters button. Wider screens show the list in the page: nothing to trap.
const wrapEl = ref(null)
let release = null
watch(() => a?.filtersOpen, (isOpen) => {
  release?.()
  release = null
  if (!isOpen) return
  const opener = document.activeElement
  nextTick(() => {
    const el = wrapEl.value
    if (el && a.filtersOpen && getComputedStyle(el).position === 'fixed') {
      release = trapFocus(el, { label: d.value.title || t('Filters'), returnTo: opener, skipFields: true, onEscape: () => { a.filtersOpen = false } })
    }
  })
})
onBeforeUnmount(() => release?.({ restore: false }))

// Attribute filters: a new object each time, so the archive's watcher sees the change.
function setTerms(tax, ids) {
  a.selectedAttributes = { ...a.selectedAttributes, [tax]: [...ids] }
}
const isOn = (tax, id) => (a.selectedAttributes[tax] || []).includes(id)
function toggle(tax, id) {
  const now = a.selectedAttributes[tax] || []
  setTerms(tax, now.includes(id) ? now.filter((x) => x !== id) : [...now, id])
}
// Its own flag, not the page's isHydrated: this block loads (and hydrates) after the page,
// when isHydrated is already true, and the server drew the not-yet state.
const ready = ref(false)
onMounted(() => {
  ready.value = true
  if (d.value.show_attributes) a?.loadAttributeOptions?.()
})
// The page's numbers for the list on screen (they come with the page, so the server and the
// browser draw the same choices). A choice with no products here is left out, unless it's chosen
// (it can still be taken off); "Show how many products each choice has" adds the number: Blue (4).
// No numbers from the store: every choice shows, as before.
function withCounts(list, counts, chosen) {
  if (!counts) return list
  const show = !!d.value.show_counts
  return list
    .filter((o) => (counts[o.value] || 0) > 0 || chosen(o.value))
    .map((o) => (show ? { ...o, count: counts[o.value] || 0 } : o))
}
const categoryChoices = computed(() => withCounts(a?.categoryOptions || [], a?.categoryCounts, (id) => (a.selectedCategory || []).includes(id)))
const attributeLists = computed(() => shownAttributes.value
  .map((attr) => ({ ...attr, choices: withCounts(attr.terms, a?.attributeCounts, (id) => isOn(attr.taxonomy, id)) }))
  .filter((attr) => attr.choices.length))
// Content → Filter By These Details: some attributes, in that order (empty: all of them).
// Phones: drag down to close, Clear, and "Show N products" (the list follows the filters as they change).
const drag = useSheetDrag(() => { if (a) a.filtersOpen = false })
const priceMoved = () => a.priceMin != null && a.priceMax != null && (a.priceRange?.min > a.priceMin || a.priceRange?.max < a.priceMax)
const hasFilters = computed(() => !!a && (!!a.search || !!a.selectedCategory?.length || Object.values(a.selectedAttributes || {}).some((l) => l?.length) || !!a.inStock || priceMoved()))
function clearAll() {
  a.search = ''
  if (a.mode === 'shop') a.selectedCategory = []
  a.selectedAttributes = {}
  a.inStock = false
  if (priceMoved()) {
    a.priceRange = { min: a.priceMin, max: a.priceMax }
    a.onPriceChange()
  }
}
const showLabel = computed(() => (a?.totalProducts != null ? tn('Show {n} product', 'Show {n} products', a.totalProducts) : t('Show products')))
const shownAttributes = computed(() => {
  const all = a?.attributeOptions || []
  const only = detailKeys(d.value.attributes_only)
  return only.length ? pickDetails(all, only) : all
})
</script>

<style scoped>
.filters-wrap {
  width: 100%;
  row-gap: 25px;
  flex-direction: column;
  flex-wrap: nowrap;
  height: 70vh;
}
.sticky.filters-drawer-header {
  position: sticky;
  top: 0;
  background: var(--q-primary, #fff);
  z-index: 1;
  width: 100%;
  box-shadow: 0 0 15px #00000011;
}
.filters-close { display: none; }
.filters-grip, .filters-actions { display: none; }
.filters-backdrop { display: none; }
:deep(.q-checkbox[aria-checked="true"] .q-checkbox__label) { font-weight: 600; }
.filters-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.filters-chip { border: 1.5px solid rgba(0, 0, 0, .18); border: 1.5px solid color-mix(in srgb, currentColor 18%, transparent); background: transparent; color: inherit; border-radius: 999px; padding: 4px 14px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.filters-chip:hover { border-color: currentColor; }
.filters-chip:disabled { opacity: .4; cursor: default; border-color: rgba(0, 0, 0, .18); border-color: color-mix(in srgb, currentColor 18%, transparent); }
.filters-chip.is-on { background: var(--q-secondary); border-color: var(--q-secondary); color: var(--q-primary); }
.filters-count { opacity: .65; font-weight: 400; unicode-bidi: isolate; }

/* Computers: the box is as tall as its filters (a fixed height cut them off
   behind a hidden scrollbar and caught the mouse wheel). The scroll area is
   only needed in the phones' drawer. */
@media (min-width: 768px) {
  .filters-wrap { height: auto; }
  .filters-wrap :deep(.q-scrollarea) { contain: none; }
  .filters-wrap :deep(.q-scrollarea),
  .filters-wrap :deep(.q-scrollarea__container),
  .filters-wrap :deep(.q-scrollarea__content) {
    position: static;
    height: auto !important;
    width: 100% !important;
    overflow: visible;
  }
  .filters-wrap :deep(.q-scrollarea__bar),
  .filters-wrap :deep(.q-scrollarea__thumb) { display: none; }
  .sticky.filters-drawer-header { position: static; background: none; box-shadow: none; }
}

@media (max-width: 767px) {
  /* A sheet from the bottom, like Sort's (the closed state is plain translateY: the same in both directions). */
  .filters-wrap {
    position: fixed;
    inset: auto 0 0 0;
    z-index: 9999;
    width: 100%;
    height: auto;
    max-height: 88dvh;
    padding: 0 16px;
    row-gap: 0;
    background: var(--q-primary, #fff);
    color: var(--q-secondary, #1d1b2e);
    border-radius: 16px 16px 0 0;
    box-shadow: 0 -10px 40px #00000030;
    opacity: 0;
    pointer-events: none;
    visibility: hidden;
    transform: translateY(100%);
    transition: transform .3s ease, opacity .3s ease, visibility .3s;
  }
  [dir] .filters-wrap.shown {
    transform: translateY(0);
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }
  .filters-grip { display: flex; justify-content: center; padding: 10px 0 2px; touch-action: none; cursor: grab; }
  .filters-grip span { width: 40px; height: 4px; border-radius: 4px; background: rgba(0, 0, 0, .2); background: color-mix(in srgb, currentColor 25%, transparent); }
  .filters-drawer-header { touch-action: none; padding: 6px 0; box-shadow: none !important; }
  /* The list scrolls between the title and the buttons. */
  .filters-scroll { flex: 1 1 auto; height: 60dvh !important; }
  .filters-close { display: inline-flex; }
  .filters-actions {
    display: flex;
    gap: 8px;
    padding: 10px 0 calc(10px + env(safe-area-inset-bottom));
    border-top: 1px solid rgba(0, 0, 0, .08); border-top: 1px solid color-mix(in srgb, currentColor 8%, transparent);
  }
  .filters-actions__show { flex: 1 1 auto; min-height: 44px; border-radius: 8px; }
  .filters-actions__clear { color: inherit; }
  .filters-actions__clear { min-height: 44px; }
  .filters-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 9998;
    background: rgba(0, 0, 0, 0.35);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.3s ease;
  }
  .filters-backdrop.shown { opacity: 1; pointer-events: auto; }
}
</style>

<style>
/* Phones: a parent with its own layer (a sticky block or section has z-index 5, an entrance
   animation a transform) would keep the open drawer under the header and other sticky blocks:
   lift every such parent while it's open. */
@media (max-width: 767px) {
  .sb-block:has(.filters-wrap.shown),
  .sb-container:has(.filters-wrap.shown),
  .sb-inner:has(.filters-wrap.shown) {
    z-index: 9999 !important;
    transform: none !important;
  }
}
</style>
