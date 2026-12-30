<template>
  <div class="checkout-part" :style="corners">
    <div v-if="showTitle" class="text-h6 checkout-part__title" role="heading" aria-level="2" :class="titleText.class" :style="titleText.style">{{ title }}</div>
    <slot />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { toCssLength } from 'src/composables/useSectionStyle.js'

/**
 * What every checkout part block shares: its title ("" = the built-in one).
 * "In a card" is drawn on the block's own wrapper (`.sb-card`, see
 * buildBlockWrapperStyle), so the Style tab's padding, border, corners and
 * margin change it.
 */
const props = defineProps({ data: { type: Object, default: () => ({}) }, defaultTitle: { type: String, default: '' } })
const title = computed(() => props.data.title || props.defaultTitle)
const showTitle = computed(() => props.data.show_title !== false && !!title.value)
const titleText = computed(() => textStyle(props.data, tsKeys('title'), 'headings'))
// Style → Field / Button Corner Radius of the part.
const corners = computed(() => {
  const v = {}
  const field = toCssLength(props.data.field_radius)
  const button = toCssLength(props.data.button_radius)
  if (field) v['--co-field-r'] = field
  if (button) v['--co-btn-r'] = button
  return v
})
</script>

<style scoped>
.checkout-part__title { margin-bottom: 8px; }
.checkout-part :deep(.q-field--outlined .q-field__control) { border-radius: var(--co-field-r, 4px); }
.checkout-part :deep(.q-field--filled .q-field__control) { border-radius: var(--co-field-r, 4px 4px 0 0); }
</style>
