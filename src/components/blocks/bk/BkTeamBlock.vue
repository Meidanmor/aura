<template>
  <div v-if="people.length || !page.mounted.value" class="bkt" :style="vars">
    <h2 v-if="d.title" class="bkt__title" :class="titleText.class" :style="titleText.style">{{ d.title }}</h2>
    <div class="bkt__list">
      <div v-for="p in people" :key="p.id" class="bkt__card">
        <div class="bkt__pic" aria-hidden="true">
          <img v-if="p.photo" :src="p.photo" alt="" loading="lazy">
          <span v-else>{{ (p.name || '·').trim().charAt(0) }}</span>
        </div>
        <b class="bkt__name">{{ p.name }}</b>
        <p v-if="p.bio && d.show_bio !== false" class="bkt__bio" :class="bodyText.class" :style="bodyText.style">{{ p.bio }}</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useBkPage } from './useBkPage.js'

/** Team (bk_team): the people from Calendar → Staff, each with a photo (or a colour area) and a few words. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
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
.bkt__title { margin: 0; font-size: clamp(1.5rem, 3vw, 2.2rem); line-height: 1.15; }
.bkt__list { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 16px; }
.bkt__card { display: flex; flex-direction: column; gap: 6px; padding: 12px; border-radius: 18px; background: var(--bkt-card, transparent); }
.bkt__pic { aspect-ratio: 1; border-radius: 16px; overflow: hidden; background: var(--bkt-tone); display: grid; place-items: center; font-size: 2.4rem; font-weight: 600; opacity: .95; }
.bkt__pic img { width: 100%; height: 100%; object-fit: cover; }
.bkt__name { font-size: 1.05rem; }
.bkt__bio { margin: 0; font-size: .92rem; line-height: 1.5; opacity: .78; }
@media (max-width: 767px) {
  .bkt__list { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
}
</style>
