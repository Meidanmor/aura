<template>
  <!-- The wrapper is the page's level 1 heading for screen readers when the page has none (see below). -->
  <div ref="el" class="cart-title-wrap" :role="level ? 'heading' : undefined" :aria-level="level">
    <component :is="tag" :role="level ? 'none' : undefined" class="cart-title" :class="titleText.class" :style="[{ textAlign: align }, titleText.style]">{{ d.title || t('Your Cart') }}</component>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { textStyle, tsKeys } from 'src/utils/text-style.js'

/** "Cart Title" (cart page template). */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const d = computed(() => props.data.data || {})
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
// H1 unless the owner picked H2 (owner, 2026-12-21: the default is H1; most saved blocks still say 'h2').
const tag = computed(() => (d.value.tag === 'h2' ? 'h2' : 'h1'))
// For a saved H2: the cart page had no level 1 heading (NVDA test 2026-12-17). When the page has none, an h2 title keeps
// its look but screen readers get it as level 1. A page with its own h1 (or the owner's H1 here) stays as
// it is. Checked once mounted (the server's HTML has no level, so hydration matches).
// aria-level on the h2 itself wasn't enough: NVDA in Chrome still read "level 2" (retest 2026-12-21). So
// the wrapper div becomes role="heading" level 1 (as the checkout titles) and the h2 inside role="none":
// the h2 and its classes stay, so the look and any CSS on it don't change.
const el = ref(null)
const level = ref(undefined)
onMounted(() => {
  const node = el.value
  const main = node?.closest?.('main') || document.getElementById('main-content')
  if (tag.value === 'h2' && main && !main.querySelector('h1, [role="heading"][aria-level="1"]')) level.value = 1
})
const align = computed(() => (['left', 'center', 'right'].includes(d.value.align) ? d.value.align : 'start'))
</script>

<style>
/* An h1 cart title keeps the h2 look it always had: app.css makes a phone h1 42px, an h2 32px. The owner's
   text style (ts-sz-* classes, !important) still wins. */
@media (max-width: 767px) {
  h1.cart-title { font-size: 32px; }
}
</style>
