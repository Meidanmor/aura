<template>
  <div v-if="people.length || !page.mounted.value" class="bkt" :style="vars">
    <h2 v-if="d.title" class="bkt__title" :class="titleText.class" :style="titleText.style">{{ d.title }}</h2>
    <div class="bkt__list">
      <div v-for="(p, i) in people" :key="p.id" class="bkt__card" :style="{ '--bkt-mix': 34 + ((i * 19) % 30) + '%' }">
        <div class="bkt__pic" aria-hidden="true">
          <img v-if="p.photo" :src="p.photo" alt="" loading="lazy">
          <span v-else>{{ (p.name || '·').trim().charAt(0) }}</span>
        </div>
        <div class="bkt__t">
          <b class="bkt__name">{{ p.name }}</b>
          <p v-if="p.bio && d.show_bio !== false" class="bkt__bio" :class="bodyText.class" :style="bodyText.style">{{ p.bio }}</p>
          <em v-if="p.next" class="bkt__next">{{ t('Free {when}', { when: whenText(t, loc, p.next.date, p.next.time, p.next.in_days) }) }}</em>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n, currentLocale } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useBkPage, whenText } from './useBkPage.js'

/** Team (bk_team): the people from Calendar → Staff, each with a photo (or a colour area) and a few words. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const loc = currentLocale()
const d = computed(() => props.data.data || {})
const page = useBkPage()
const people = computed(() => (Array.isArray(page.info.value?.staff) ? page.info.value.staff : []))
const vars = computed(() => {
  const v = { '--bkt-tone': resolveGlobalColor(d.value.tone || 'global:accent') || 'var(--q-accent)' }
  const bg = resolveGlobalColor(d.value.card_bg || '')
  if (bg) v['--bkt-card'] = bg
  return v
})
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))
</script>

<style>
.bkt { width: 100%; display: flex; flex-direction: column; gap: 16px; }
.bkt__title { margin: 0; font-size: calc(clamp(1.75rem, 3.4vw, 2.35rem) * var(--bk-hs, 1)); line-height: 1.05; }
.bkt__list { display: flex; flex-wrap: wrap; gap: 12px; }
.bkt__card { flex: none; width: 160px; display: flex; flex-direction: column; border-radius: 20px; overflow: hidden; background: var(--bkt-card, color-mix(in srgb, currentColor 4%, transparent)); border: 1px solid color-mix(in srgb, currentColor 11%, transparent); }
.bkt__pic { aspect-ratio: 4 / 5; overflow: hidden; display: grid; place-items: center; font-family: var(--qf-headings, inherit); font-size: calc(2.6rem * var(--bk-hs, 1)); color: color-mix(in srgb, var(--q-secondary) 80%, currentColor); background:
  radial-gradient(80% 70% at 30% 25%, color-mix(in srgb, var(--q-primary, #fff) 55%, transparent), transparent 60%),
  linear-gradient(170deg, color-mix(in srgb, var(--bkt-tone) var(--bkt-mix, 40%), var(--q-primary, #fff)), color-mix(in srgb, var(--q-secondary) 30%, var(--bkt-tone))); }
.bkt__pic img { width: 100%; height: 100%; object-fit: cover; }
.bkt__t { padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 2px; }
.bkt__name { font-size: calc(1rem * var(--bk-hs, 1)); }
.bkt__bio { margin: 0; font-size: .82rem; line-height: 1.4; opacity: .72; }
.bkt__next { font-style: normal; font-size: .78rem; font-weight: 600; margin-top: 4px; color: color-mix(in srgb, #2f9e62 78%, currentColor); }
@media (max-width: 767px) {
  .bkt__list { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin-inline: -16px; padding: 0 16px 4px; }
  .bkt__card { width: 150px; }
}
</style>
