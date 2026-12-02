<template>
  <div v-if="rows.length || d.title" class="ccard" :class="[layoutClasses, { 'ccard--card': !!d.card }]" :style="cssVars">
    <h3 v-if="d.title" class="ccard__title" :class="titleText.class" :style="titleText.style">{{ d.title }}</h3>
    <ul v-if="rows.length" class="ccard__rows">
      <li v-for="row in rows" :key="row.key" class="ccard__row" :class="bodyText.class" :style="bodyText.style">
        <svg v-if="d.show_icons !== false" class="ccard__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path :d="row.icon" /></svg>
        <span class="ccard__text">
          <a v-if="row.href" :href="row.href" :target="row.blank ? '_blank' : undefined" :rel="row.blank ? 'noopener noreferrer' : undefined" :aria-label="row.label">{{ row.text }}</a>
          <span v-else :aria-label="row.label" class="ccard__lines">{{ row.text }}</span>
          <a v-if="row.map" class="ccard__map" :href="row.map" target="_blank" rel="noopener noreferrer">{{ t('Open in Maps') }}</a>
        </span>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { asResponsive, setResponsiveVar, toCssLength, alignToFlex } from 'src/composables/useSectionStyle.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'

/**
 * Contact Card (Store builder, 2026-12-02): how to reach the business. Address (with an "Open in Maps" link),
 * phone, WhatsApp, email and opening hours; a row shows only when it has a value.
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})

const ICONS = {
  address: 'M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
  phone: 'M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z',
  whatsapp: 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3 .78.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.25-.12-1.47-.72-1.7-.8-.23-.09-.4-.13-.56.12-.17.25-.64.8-.79.97-.14.17-.29.19-.54.06a6.7 6.7 0 0 1-3.34-2.92c-.25-.43.25-.4.72-1.34.08-.17.04-.31-.02-.43l-.76-1.83c-.2-.48-.4-.41-.56-.42h-.48a.92.92 0 0 0-.66.31 2.8 2.8 0 0 0-.87 2.07 4.86 4.86 0 0 0 1.02 2.58 11.1 11.1 0 0 0 4.25 3.76c1.58.68 2.2.74 3 .62.48-.07 1.47-.6 1.68-1.18.2-.58.2-1.08.14-1.18-.06-.1-.23-.17-.48-.29z',
  email: 'M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5z',
  hours: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7z',
}

const str = (v) => (typeof v === 'string' ? v.trim() : '')
const rows = computed(() => {
  const out = []
  const address = str(d.value.address)
  if (address) out.push({ key: 'address', icon: ICONS.address, text: address, label: address, map: d.value.map_link !== false ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : '' })
  const phone = str(d.value.phone)
  if (phone) out.push({ key: 'phone', icon: ICONS.phone, text: phone, href: `tel:${phone.replace(/[^\d+]/g, '')}`, label: `${t('Phone')}: ${phone}` })
  const wa = str(d.value.whatsapp).replace(/\D/g, '')
  if (wa) out.push({ key: 'whatsapp', icon: ICONS.whatsapp, text: 'WhatsApp', href: `https://wa.me/${wa}`, blank: true, label: 'WhatsApp' })
  const email = str(d.value.email)
  if (email) out.push({ key: 'email', icon: ICONS.email, text: email, href: `mailto:${email}`, label: email })
  const hours = str(d.value.hours)
  if (hours) out.push({ key: 'hours', icon: ICONS.hours, text: hours, label: `${t('Opening hours')}: ${hours.replace(/\n/g, ', ')}` })
  return out
})

const layoutClasses = computed(() => {
  const layout = asResponsive(d.value.layout || 'list')
  return { 'cc-cols-d': layout.desktop === 'columns', 'cc-cols-t': layout.tablet === 'columns', 'cc-cols-m': layout.mobile === 'columns' }
})
const cssVars = computed(() => {
  const vars = {}
  setResponsiveVar(vars, '--cc-gap', d.value.gap, toCssLength)
  setResponsiveVar(vars, '--cc-align', d.value.alignment, alignToFlex)
  const icon = resolveGlobalColor(d.value.icon_color || 'global:secondary')
  if (icon) vars['--cc-icon'] = icon
  const bg = d.value.card ? resolveGlobalColor(d.value.card_bg || '') : ''
  if (bg) vars['--cc-bg'] = bg
  return vars
})
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))
</script>

<style>
.ccard { width: 100%; display: flex; flex-direction: column; align-items: var(--cc-align, flex-start); gap: 12px; }
.ccard--card { padding: 20px; border-radius: 14px; border: 1px solid color-mix(in srgb, currentColor 12%, transparent); background: var(--cc-bg, transparent); }
.ccard__title { margin: 0; font-size: 1.15rem; line-height: 1.35; color: inherit; }
.ccard__rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--cc-gap, 12px); }
.ccard__row { display: flex; align-items: flex-start; gap: 10px; line-height: 1.5; }
.ccard__icon { flex: none; width: 20px; height: 20px; margin-top: 2px; fill: var(--cc-icon, var(--q-secondary)); }
.ccard__text { display: flex; flex-direction: column; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
.ccard__text a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
.ccard__lines { white-space: pre-line; }
.ccard__text a.ccard__map { font-size: .875em; opacity: .8; }
@media (min-width: 1024px) {
  .cc-cols-d .ccard__rows { flex-direction: row; flex-wrap: wrap; column-gap: 28px; justify-content: var(--cc-align, flex-start); }
}
@media (max-width: 1023px) {
  .ccard { align-items: var(--cc-align-t, var(--cc-align, flex-start)); }
  .ccard__rows { gap: var(--cc-gap-t, var(--cc-gap, 12px)); }
}
@media (min-width: 768px) and (max-width: 1023px) {
  .cc-cols-t .ccard__rows { flex-direction: row; flex-wrap: wrap; column-gap: 28px; justify-content: var(--cc-align-t, var(--cc-align, flex-start)); }
}
@media (max-width: 767px) {
  .ccard { align-items: var(--cc-align-m, var(--cc-align-t, var(--cc-align, flex-start))); }
  .ccard__rows { gap: var(--cc-gap-m, var(--cc-gap-t, var(--cc-gap, 12px))); }
  .cc-cols-m .ccard__rows { flex-direction: row; flex-wrap: wrap; column-gap: 20px; justify-content: var(--cc-align-m, var(--cc-align-t, var(--cc-align, flex-start))); }
}
</style>
