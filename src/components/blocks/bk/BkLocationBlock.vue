<template>
  <div class="bkx bkl" :class="{ 'bkx--card': d.card !== false }" :style="vars">
    <h2 class="bkx__title" :class="titleText.class" :style="titleText.style">{{ d.title || t('How to find us') }}</h2>
    <a v-if="d.show_map !== false && address" class="bkl__map" :href="mapUrl" target="_blank" rel="noopener noreferrer" :aria-label="t('Open in Maps')">
      <svg viewBox="0 0 300 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
        <path d="M-10 90 L310 60 M80 -10 L120 150 M200 -10 L170 150 M-10 30 L310 20" class="bkl__road" />
        <path d="M-10 120 L310 110" class="bkl__road bkl__road--thin" />
        <rect x="215" y="72" width="60" height="30" rx="4" class="bkl__block" />
      </svg>
      <span class="bkl__pin" aria-hidden="true" />
    </a>
    <div class="bkl__where" :class="bodyText.class" :style="bodyText.style">
      <b v-if="address" class="bkl__addr">{{ address }}</b>
      <span v-if="d.note" class="bkl__note">{{ d.note }}</span>
    </div>
    <div v-if="tiles.length" class="bkl__tiles" :style="{ '--bkl-n': tiles.length }">
      <a v-for="b in tiles" :key="b.key" class="bkl__tile" :href="b.href" :target="b.blank ? '_blank' : undefined" :rel="b.blank ? 'noopener noreferrer' : undefined" :dir="b.key === 'tel' ? 'auto' : undefined">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path :d="b.icon" /></svg><span>{{ b.text }}</span>
      </a>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useBkPage, waOf, telOf } from './useBkPage.js'

/**
 * Location And Contact (bk_location): a small map picture, the address (Business details) and how to find us, then
 * tiles: directions, call, WhatsApp (only with a number) or email, Instagram (prototype bookings-proto-v2).
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const page = useBkPage()
const contact = computed(() => page.contact.value || {})
const address = computed(() => String(contact.value.address || '').trim())
const mapUrl = computed(() => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.value)}`)
const I = {
  nav: 'M12 2l8 19-8-4-8 4z',
  tel: 'M5 4h3.5l2 5-2.4 1.5a11 11 0 0 0 5.4 5.4L15 13.5l5 2V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  wa: 'M4 20l1.3-4A8 8 0 1 1 8.4 19L4 20zM9 9.5c.3 2 2.2 4.2 4.6 4.8l1-1.2 1.8.8c-.3 1.1-1.2 1.6-2.2 1.5-3.3-.4-6-3.2-6.3-6.4 0-1 .5-1.8 1.5-2.1l.8 1.8z',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  ig: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM17 7h.01',
}
const tiles = computed(() => {
  const out = []
  if (address.value) out.push({ key: 'map', href: mapUrl.value, text: t('Directions'), blank: true, icon: I.nav })
  const tel = telOf(contact.value.phone)
  if (tel) out.push({ key: 'tel', href: tel, text: t('Call'), icon: I.tel })
  // WhatsApp only with a number (owner decision 12); otherwise the email when the block shows it.
  const wa = waOf(contact.value.whatsapp)
  if (wa) out.push({ key: 'wa', href: `https://wa.me/${wa}`, text: 'WhatsApp', blank: true, icon: I.wa })
  if ((d.value.show_email || !wa) && /@/.test(contact.value.email || '')) out.push({ key: 'mail', href: `mailto:${contact.value.email}`, text: t('Email'), icon: I.mail })
  if (/^https:\/\/(www\.)?instagram\.com\//.test(d.value.instagram || '')) out.push({ key: 'ig', href: d.value.instagram, text: 'Instagram', blank: true, icon: I.ig })
  return out.slice(0, 4)
})
const vars = computed(() => {
  const bg = d.value.card !== false ? resolveGlobalColor(d.value.card_bg || '') : ''
  return bg ? { '--bkx-bg': bg } : {}
})
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))
</script>

<style>
.bkl__map { position: relative; display: block; height: 140px; border-radius: 12px; overflow: hidden; background: color-mix(in srgb, var(--q-accent, currentColor) 75%, var(--q-primary, #fff)); }
.bkl__map svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.bkl__road { fill: none; stroke: var(--bkx-bg, var(--q-primary, #fff)); stroke-width: 9; }
.bkl__road--thin { stroke-width: 5; }
.bkl__block { fill: color-mix(in srgb, currentColor 8%, transparent); }
.bkl__pin { position: absolute; top: 44%; left: 52%; translate: -50% -100%; width: 34px; height: 34px; border-radius: 50% 50% 50% 0; rotate: -45deg; background: var(--q-secondary); box-shadow: 0 6px 14px -4px rgb(0 0 0 / .4); }
.bkl__pin::after { content: ""; position: absolute; inset: 10px; border-radius: 50%; background: var(--q-on-secondary, #fff); }
.bkl__where { display: flex; flex-direction: column; gap: 2px; }
.bkl__addr { font-size: 1rem; }
.bkl__note { font-size: .88rem; opacity: .72; }
.bkl__tiles { display: grid; grid-template-columns: repeat(var(--bkl-n, 4), minmax(0, 1fr)); gap: 8px; }
.bkl__tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 62px; padding: 10px 4px; border-radius: 12px; background: var(--q-accent, color-mix(in srgb, currentColor 7%, transparent)); color: inherit; text-decoration: none; font-size: .8rem; font-weight: 500; text-align: center; }
.bkl__tile svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.bkl__tile:hover { background: color-mix(in srgb, var(--q-accent, currentColor) 80%, currentColor 8%); }
.bkl__tile:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
</style>
