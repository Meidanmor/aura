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
        <div v-for="n in places" :key="n" class="bkg__cell bkg__cell--tone" :style="{ '--bkg-mix': 14 + ((n * 11) % 26) + '%' }" aria-hidden="true">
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
.bkg__title { margin: 0; font-size: clamp(1.5rem, 3vw, 2.2rem); line-height: 1.15; }
.bkg__link { color: inherit; font-weight: 500; }
.bkg__grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: clamp(120px, 16vw, 210px); gap: 10px; }
.bkg__cell { margin: 0; border-radius: 14px; overflow: hidden; display: grid; place-items: center; }
.bkg__cell:first-child { grid-column: span 2; grid-row: span 2; }
.bkg__cell img { width: 100%; height: 100%; object-fit: cover; }
.bkg__cell--tone { background: color-mix(in srgb, var(--bkg-tone) var(--bkg-mix, 20%), var(--q-primary, #fff)); }
.bkg__hint { font-size: .9rem; opacity: .65; border: 1.5px dashed currentColor; padding: 8px 14px; border-radius: 999px; }
@media (max-width: 767px) {
  .bkg__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 120px; }
}
</style>
