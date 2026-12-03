<template>
  <div v-if="lines.length || !page.mounted.value" class="bkx bkp" :class="{ 'bkx--card': d.card !== false }" :style="vars">
    <h2 class="bkx__title" :class="titleText.class" :style="titleText.style">{{ d.title || t('Cancellations') }}</h2>
    <ul v-if="lines.length" class="bkp__list" :class="bodyText.class" :style="bodyText.style">
      <li v-for="(l, i) in lines" :key="i">{{ l }}</li>
    </ul>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useBkPage } from './useBkPage.js'

/** Cancellation Policy (bk_policy): the rules written from Calendar → Settings, plus the owner's own lines. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const page = useBkPage()
const lines = computed(() => {
  const own = String(d.value.extra || '').split('\n').map((l) => l.trim()).filter(Boolean)
  const rules = d.value.show_rules !== false && Array.isArray(page.info.value?.policy) ? page.info.value.policy : []
  return [...rules, ...own]
})
const vars = computed(() => {
  const bg = d.value.card !== false ? resolveGlobalColor(d.value.card_bg || '') : ''
  return bg ? { '--bkx-bg': bg } : {}
})
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))
</script>

<style>
.bkp__list { margin: 0; padding-inline-start: 20px; display: grid; gap: 8px; line-height: 1.55; }
</style>
