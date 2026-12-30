<!-- src/components/shop/PriceFilterCard.vue -->
<template>
  <div class="filters-inner-wrap q-pa-md q-mb-md" v-if="min == null || max == null">
    <q-skeleton type="rect" class="q-mb-md" />
  </div>
  <q-card class="filters-inner-wrap price-range-wrap q-pa-md q-mb-md" v-else>
    <div class="text-subtitle1 q-mb-sm">{{ t('Filter by Price') }}</div>
    <q-range
        :model-value="modelValue"
        @update:model-value="$emit('update:modelValue', $event)"
        :min="min"
        :max="max"
        label
        dense
        color="secondary"
        :step="step"
        :left-label-value="money(modelValue?.min ?? min)"
        :right-label-value="money(modelValue?.max ?? max)"
        :aria-label="t('Price range filter')"
        @change="$emit('change')"
    />
    <!-- The chosen prices as text under the slider (2026-11-29: the always-on bubbles were cut off by the card,
         so the filter showed no numbers). The bubbles still show while a handle is dragged. -->
    <div class="price-range-values" aria-hidden="true">
      <span>{{ money(modelValue?.min ?? min) }}</span>
      <span>{{ money(modelValue?.max ?? max) }}</span>
    </div>
  </q-card>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { storeMoney } from 'src/utils/store-money.js'

const props = defineProps({ modelValue: Object, min: Number, max: Number })
defineEmits(['update:modelValue', 'change'])

// The currency sign is added once mounted: the server and a first visit's browser don't know it yet,
// so drawing it before would break hydration (QA-078).
const mounted = ref(false)
onMounted(() => { mounted.value = true })

// Whole amounts unless the store's own prices have cents (run 5, 2026-11-29: a drag showed "₪155.11").
const decimals = computed(() => [props.min, props.max].some((v) => Number.isFinite(Number(v)) && !Number.isInteger(Number(v))))
const step = computed(() => (decimals.value ? 0.01 : 1))

/** A whole-currency amount with the store's sign, never split over two lines. */
function money(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return ''
  const m = (mounted.value && storeMoney()) || {}
  const text = decimals.value ? (Number.isInteger(n) ? String(n) : n.toFixed(2)) : String(Math.round(n))
  // The thousands mark of every other price ("12,800", not "12800").
  const [whole, frac] = text.split('.')
  const num = whole.replace(/\B(?=(\d{3})+(?!\d))/g, m.currency_thousand_separator ?? ',') + (frac ? `${m.currency_decimal_separator ?? '.'}${frac}` : '')
  return `${m.currency_prefix ?? ''}${num}${m.currency_suffix ?? ''}`.replace(/ /g, ' ')
}
</script>

<style scoped>
/* The price labels sit on the store's second colour: their text follows its readable colour. */
.price-range-wrap :deep(.q-slider__text-container),
.price-range-wrap :deep(.q-slider__text) { color: var(--q-on-secondary, #fff) !important; }
.price-range-values { display: flex; justify-content: space-between; gap: 8px; margin-top: 4px; font-size: 0.9em; white-space: nowrap; }
</style>
