<template>
  <div v-if="pics.length || places" class="bkg" :style="vars">
    <div v-if="d.title || link" class="bkg__head">
      <h2 v-if="d.title" class="bkg__title" :class="titleText.class" :style="titleText.style">{{ d.title }}</h2>
      <a v-if="link" class="bkg__link" :href="link" target="_blank" rel="noopener noreferrer">{{ d.link_text || 'Instagram' }}</a>
    </div>
    <div class="bkg__grid">
      <template v-if="pics.length">
        <figure v-for="(p, i) in pics" :key="i" class="bkg__cell"><img :src="p.url" :alt="p.alt" loading="lazy"></figure>
      </template>
      <!-- No pictures yet: calm colour areas (owner decision 5); "Your photo here" only in the editor. -->
      <template v-else>
        <div v-for="n in places" :key="n" class="bkg__cell bkg__cell--tone" :style="{ '--bkg-mix': 26 + ((n * 13) % 34) + '%', '--bkg-at': 20 + ((n * 31) % 60) + '%', '--bkg-deg': 120 + ((n * 47) % 120) + 'deg' }" aria-hidden="true">
          <span v-if="n === 1 && page.editor.value" class="bkg__hint">{{ t('Your photo here') }}</span>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { imageUrl } from 'src/utils/inline-svg.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useBkPage } from './useBkPage.js'

/** Photo Gallery (bk_gallery): the owner's pictures; until there are some, colour areas. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const page = useBkPage()
const pics = computed(() => (Array.isArray(d.value.images) ? d.value.images : []).map((x) => ({ url: imageUrl(x?.image), alt: String(x?.alt || '') })).filter((x) => x.url).slice(0, 12))
const places = computed(() => Math.max(0, Math.min(8, Number(d.value.places ?? 5) || 0)))
const link = computed(() => (/^https:\/\//.test(d.value.link_url || '') ? d.value.link_url : ''))
const vars = computed(() => ({ '--bkg-tone': resolveGlobalColor(d.value.tone || 'global:accent') || 'var(--q-accent)' }))
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
</script>

<style>
.bkg { width: 100%; display: flex; flex-direction: column; gap: 14px; }
.bkg__head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.bkg__title { margin: 0; font-size: calc(clamp(1.75rem, 3.4vw, 2.35rem) * var(--bk-hs, 1)); line-height: 1.05; }
.bkg__link { color: var(--q-secondary); font-weight: 600; font-size: .9rem; text-decoration: none; }
.bkg__grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: 150px; gap: 6px; border-radius: 20px; overflow: hidden; }
.bkg__cell { margin: 0; overflow: hidden; display: grid; place-items: center; }
.bkg__cell:first-child { grid-column: span 2; grid-row: span 2; }
.bkg__cell img { width: 100%; height: 100%; object-fit: cover; }
.bkg__cell--tone { background:
  radial-gradient(70% 60% at var(--bkg-at, 40%) 35%, color-mix(in srgb, var(--q-primary, #fff) 55%, transparent), transparent 62%),
  linear-gradient(var(--bkg-deg, 160deg), color-mix(in srgb, var(--bkg-tone) var(--bkg-mix, 30%), var(--q-primary, #fff)), color-mix(in srgb, var(--q-secondary) 28%, var(--bkg-tone))); }
.bkg__hint { font-size: .9rem; opacity: .65; border: 1.5px dashed currentColor; padding: 8px 14px; border-radius: 999px; }
@media (max-width: 767px) {
  .bkg__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: 110px; }
  /* Five pictures (the usual number): the last one fills its row. */
  .bkg__cell:nth-child(5):last-child { grid-column: span 2; }
}
</style>
