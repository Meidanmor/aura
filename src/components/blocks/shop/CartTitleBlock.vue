<template>
  <component :is="tag" ref="el" :aria-level="level" class="cart-title" :class="titleText.class" :style="[{ textAlign: align }, titleText.style]">{{ d.title || t('Your Cart') }}</component>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { textStyle, tsKeys } from 'src/utils/text-style.js'

/** "Cart Title" (cart page template). */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const d = computed(() => props.data.data || {})
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const tag = computed(() => (d.value.tag === 'h1' ? 'h1' : 'h2'))
// The cart page had no level 1 heading (NVDA test 2026-12-17). When the page has none, an h2 title keeps
// its look but screen readers get it as level 1. A page with its own h1 (or the owner's H1 here) stays as
// it is. Checked once mounted (the server's HTML has no level, so hydration matches).
const el = ref(null)
const level = ref(undefined)
onMounted(() => {
  const node = el.value?.$el || el.value
  const main = node?.closest?.('main') || document.getElementById('main-content')
  if (tag.value === 'h2' && main && !main.querySelector('h1, [role="heading"][aria-level="1"]')) level.value = 1
})
const align = computed(() => (['left', 'center', 'right'].includes(d.value.align) ? d.value.align : 'start'))
</script>
