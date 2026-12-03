<template>
  <div class="bkx bkl" :class="{ 'bkx--card': d.card !== false }" :style="vars">
    <h2 class="bkx__title" :class="titleText.class" :style="titleText.style">{{ d.title || t('How to find us') }}</h2>
    <a v-if="d.show_map !== false && address" class="bkl__map" :href="mapUrl" target="_blank" rel="noopener noreferrer" :aria-label="t('Open in Maps')">
      <svg viewBox="0 0 320 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
        <path d="M-10 84 C60 60 110 104 170 76 S270 40 330 58" class="bkl__road" />
        <path d="M60 -10 L110 130 M220 -10 L196 130" class="bkl__road bkl__road--thin" />
        <path d="M160 34a14 14 0 0 0-14 14c0 10.5 14 26 14 26s14-15.5 14-26a14 14 0 0 0-14-14zm0 19a5 5 0 1 1 0-10 5 5 0 0 1 0 10z" class="bkl__pin" />
      </svg>
    </a>
    <ul class="bkl__rows" :class="bodyText.class" :style="bodyText.style">
      <li v-if="address"><span class="bkl__k">{{ t('Address') }}</span><span>{{ address }}<template v-if="d.note"><br><small>{{ d.note }}</small></template></span></li>
      <li v-else-if="d.note"><span class="bkl__k">{{ t('How to find us') }}</span><span>{{ d.note }}</span></li>
      <li v-if="contact.phone"><span class="bkl__k">{{ t('Phone') }}</span><a :href="telOf(contact.phone)" dir="ltr">{{ contact.phone }}</a></li>
    </ul>
    <div v-if="buttons.length" class="bkl__btns">
      <a v-for="b in buttons" :key="b.key" class="bkl__btn" :href="b.href" :target="b.blank ? '_blank' : undefined" :rel="b.blank ? 'noopener noreferrer' : undefined">{{ b.text }}</a>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useBkPage, waOf, telOf } from './useBkPage.js'

/** Location And Contact (bk_location): address (Business details), how to find us, Maps, call / WhatsApp / email. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const page = useBkPage()
const contact = computed(() => page.contact.value || {})
const address = computed(() => String(contact.value.address || '').trim())
const mapUrl = computed(() => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.value)}`)
const buttons = computed(() => {
  const out = []
  if (address.value) out.push({ key: 'map', href: mapUrl.value, text: t('Open in Maps'), blank: true })
  // WhatsApp only with a number (owner decision 6).
  const wa = waOf(contact.value.whatsapp)
  if (wa) out.push({ key: 'wa', href: `https://wa.me/${wa}`, text: 'WhatsApp', blank: true })
  if (d.value.show_email && /@/.test(contact.value.email || '')) out.push({ key: 'mail', href: `mailto:${contact.value.email}`, text: t('Email') })
  if (/^https:\/\/(www\.)?instagram\.com\//.test(d.value.instagram || '')) out.push({ key: 'ig', href: d.value.instagram, text: 'Instagram', blank: true })
  return out
})
const vars = computed(() => {
  const bg = d.value.card !== false ? resolveGlobalColor(d.value.card_bg || '') : ''
  return bg ? { '--bkx-bg': bg } : {}
})
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))
</script>

<style>
.bkl__map { display: block; border-radius: 14px; overflow: hidden; background: color-mix(in srgb, var(--q-accent) 60%, transparent); aspect-ratio: 8 / 3; }
.bkl__map svg { width: 100%; height: 100%; display: block; }
.bkl__road { fill: none; stroke: color-mix(in srgb, currentColor 22%, transparent); stroke-width: 10; stroke-linecap: round; }
.bkl__road--thin { stroke-width: 5; }
.bkl__pin { fill: var(--q-secondary); }
.bkl__rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.bkl__rows li { display: grid; gap: 2px; line-height: 1.5; }
.bkl__k { font-size: .8rem; opacity: .65; }
.bkl__rows small { opacity: .75; }
.bkl__rows a { color: inherit; }
.bkl__btns { display: flex; flex-wrap: wrap; gap: 8px; }
.bkl__btn { display: inline-flex; align-items: center; min-height: 42px; padding: 0 16px; border-radius: 999px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); color: inherit; text-decoration: none; font-weight: 500; }
.bkl__btn:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
</style>
