<template>
  <div v-if="rows.length" class="pset" :style="vars">
    <ul class="pset__list">
      <li v-for="(row, i) in rows" :key="i" class="pset__row" :class="{ 'is-out': !row.sells }">
        <img v-if="d.show_photos && row.photo" class="pset__photo" :src="row.photo.thumbnail || row.photo.src" alt="" loading="lazy" decoding="async" width="56" height="56">
        <span class="pset__what">
          <router-link v-if="row.path" :to="row.path" class="pset__name" v-bind="nameText">{{ row.name }}</router-link>
          <span v-else class="pset__name" v-bind="nameText">{{ row.name }}</span>
          <small v-if="noteOf(row)" class="pset__note" v-bind="noteText">{{ noteOf(row) }}</small>
        </span>
        <!-- eslint-disable-next-line vue/no-v-html -- built and escaped by formatStoreAmount -->
        <span v-if="row.sells" class="pset__price" v-bind="priceText" v-html="priceOf(row)" />
      </li>
    </ul>
    <p v-if="d.show_total && ready.length" class="pset__total">
      <span v-bind="nameText">{{ d.total_label || t('Total') }}</span>
      <!-- eslint-disable-next-line vue/no-v-html -- built and escaped by formatStoreAmount -->
      <span class="pset__price" v-bind="priceText" v-html="formatStoreAmount(ready[0].prices, total)" />
    </p>
    <ButtonBlock v-if="ready.length" class="pset__button" :data="button" :block-id="blockId" :action="add" />
  </div>
</template>

<script setup>
/** Product Set (shop): a few products the shopper adds to the cart with one button, each with its options already chosen. */
import { computed, ref } from 'vue'
import { useQuasar } from 'quasar'
import ButtonBlock from './ButtonBlock.vue'
import cart from 'src/stores/cart.js'
import { useBlockQuery } from 'src/composables/useBlockQuery.js'
import { loadSet } from 'src/utils/product-set.js'
import { formatCurrency, formatStoreAmount } from 'src/utils/formatters.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { setResponsiveVar, toCssLength } from 'src/composables/useSectionStyle.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { t } from 'src/i18n/index.js'

const props = defineProps({
  data: { type: Object, required: true },
  blockId: { type: String, default: '' },
})
const $q = useQuasar()
const d = computed(() => props.data.data || {})
const { data } = useBlockQuery(props.blockId, () => JSON.stringify(d.value.items || []), (ssrContext) => loadSet(d.value.items, ssrContext))
const rows = computed(() => (Array.isArray(data.value) ? data.value : []))
const ready = computed(() => rows.value.filter((r) => r.sells))
const total = computed(() => ready.value.reduce((sum, r) => sum + Number(r.prices.price) * r.qty, 0))

const priceOf = (r) => formatStoreAmount(r.prices, Number(r.prices.price) * r.qty)
const noteOf = (r) => [d.value.show_options !== false ? r.note : '', r.qty > 1 ? `× ${r.qty}` : '', r.out ? t('Out of stock') : ''].filter(Boolean).join(' · ')

const totalText = computed(() => {
  const p = ready.value[0]?.prices
  return p ? formatCurrency(total.value, { minorUnit: p.currency_minor_unit, prefix: p.currency_prefix, suffix: p.currency_suffix }) : ''
})
const button = computed(() => ({
  data: {
    ...d.value,
    text: String(d.value.button_text || t('Add the set to the cart')).split('{total}').join(totalText.value),
    alignment: d.value.alignment || 'stretch',
  },
}))

// What the cart needs to know is already here: the set is in the cart at once, also on a slow line.
const lineOf = (r) => ({ ready: true, id: r.id, name: r.title, permalink: r.link, images: r.photo ? [r.photo] : [], prices: { ...r.prices }, add_to_cart: r.limits || { minimum: 1, maximum: null } })

const adding = ref(false)
async function add() {
  if (adding.value) return
  adding.value = true
  try {
    const list = ready.value
    // One after the other (each add reads the cart the one before it left); the drawer opens once, with the last.
    for (const [i, r] of list.entries()) {
      const last = i === list.length - 1
      await cart.add(r.id, r.qty, r.variationId, r.variation, last ? $q : null, lineOf(r), last)
    }
  } finally {
    adding.value = false
  }
}

const nameText = computed(() => textStyle(d.value, tsKeys('item')))
const noteText = computed(() => textStyle(d.value, tsKeys('note')))
const priceText = computed(() => textStyle(d.value, tsKeys('price')))
const vars = computed(() => {
  const v = {}
  const line = resolveGlobalColor(d.value.line_color)
  if (line) v['--ps-line'] = line
  setResponsiveVar(v, '--ps-gap', d.value.row_gap, toCssLength)
  return v
})
</script>

<style scoped>
.pset { width: 100%; }
.pset__list { list-style: none; margin: 0; padding: 0; }
.pset__row, .pset__total { display: flex; align-items: center; gap: 14px; margin: 0; padding-block: var(--ps-gap, 12px); }
.pset__row, .pset__total { border-bottom: 1px solid var(--ps-line, color-mix(in srgb, currentColor 25%, transparent)); }
.pset__photo { width: 56px; height: 56px; object-fit: cover; border-radius: 8px; flex: none; }
.pset__what { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.pset__name { color: inherit; text-decoration: none; font-weight: 600; line-height: 1.25; }
a.pset__name:hover { text-decoration: underline; text-underline-offset: 4px; }
.pset__note { font-size: .85em; line-height: 1.3; }
.pset__price { flex: none; font-weight: 700; font-variant-numeric: tabular-nums; }
.pset__total { justify-content: space-between; border-bottom: 0; }
.is-out .pset__name { text-decoration: line-through; }
.pset__button { margin-top: 16px; }
@media (max-width: 1023px) { .pset__row, .pset__total { padding-block: var(--ps-gap-t, var(--ps-gap, 12px)); } }
@media (max-width: 767px) { .pset__row, .pset__total { padding-block: var(--ps-gap-m, var(--ps-gap-t, var(--ps-gap, 10px))); } .pset__button { margin-top: 12px; } .pset__what { flex-flow: row wrap; align-items: baseline; gap: 0 8px; } }
</style>
