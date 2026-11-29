<template>
  <div v-if="message" class="bkm" :class="`bkm--${look}`" :style="vars">
    <h2 v-if="d.show_title !== false" class="bkm__title" :class="titleText.class" :style="titleText.style">{{ d.title || t('Before you come') }}</h2>
    <p class="bkm__text" :class="bodyText.class" :style="bodyText.style">{{ message }}</p>
  </div>
  <!-- The Store builder's preview: say why customers of this service see nothing here. -->
  <p v-else-if="sample" class="bkm-empty">{{ t('This service has no message, so customers don\'t see this block. Write one in Appointments → Services.') }}</p>
</template>

<script setup>
import { computed, inject } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { inkOn } from 'src/utils/on-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'

/** "Message For This Service" (the booking page): the service's own note to the customer; nothing when it has none. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const bp = inject('bookingPage', null)
const booking = computed(() => bp?.s.b || null)
const message = computed(() => String(booking.value?.page_message || '').trim())
const sample = computed(() => !!booking.value?.sample)
const look = computed(() => (d.value.look === 'plain' ? 'plain' : 'note'))
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))
const vars = computed(() => {
  const bg = look.value === 'note' ? resolveGlobalColor(d.value.note_bg || '') : ''
  if (!bg) return {}
  const ink = inkOn(d.value.note_bg)
  return { '--bkm-bg': bg, ...(ink ? { '--bkm-ink': ink } : {}) }
})
</script>

<style>
.bkm { width: 100%; max-width: 560px; margin-inline: auto; }
.bkm--note { padding: 16px 18px; border-radius: 14px; background: var(--bkm-bg, color-mix(in srgb, var(--q-secondary) 9%, transparent)); color: var(--bkm-ink, inherit); }
.bkm__title { margin: 0 0 6px; font-size: 1.1rem; line-height: 1.35; }
.bkm__text { margin: 0; white-space: pre-line; }
.bkm-empty { width: 100%; max-width: 560px; margin: 0 auto; font-size: .85em; opacity: .65; text-align: center; }
</style>
