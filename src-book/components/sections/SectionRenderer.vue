<template>
  <Base v-if="!split" v-bind="$props" />
  <template v-else>
    <SectionTemplate v-for="s in split.top" :key="s.id" :data="s" :page="page" />
    <div class="bk-cols" :class="{ 'bk-cols--form': split.formMain }">
      <div class="bk-cols__main">
        <div v-for="s in split.main" :key="s.id" class="bk-cols__item" :style="{ order: s.at }"><SectionTemplate :data="s.section" :page="page" /></div>
      </div>
      <div class="bk-cols__side">
        <div v-for="s in split.side" :key="s.id" class="bk-cols__item" :style="{ order: s.at }"><SectionTemplate :data="s.section" :page="page" /></div>
      </div>
    </div>
  </template>
</template>

<script setup>
/**
 * Openly Bookings (owner test 2026-12-03, prototype plans/bookings-proto-v2): the booking page in two columns
 * on computers, like the prototype: the opening across the top, the page's other sections on one side and the
 * booking form, hours, location and rules at the other side (it stays in view while scrolling). Phones keep the
 * page's own order (the two columns turn into one list, ordered by each section's place on the page).
 * Only the bookings build swaps this in (src-book/build-config.js); anything that isn't a booking page (no
 * booking form, drawers, popups, header, footer) goes through the store's own renderer.
 */
import { computed, provide, useSSRContext } from 'vue'
import Base from 'src/components/sections/SectionRenderer.vue'
import SectionTemplate from 'src/components/sections/SectionTemplate.vue'
import { pagePriority, preloadLinks } from 'src/utils/priority-image.js'

const props = defineProps({
  sections: { type: Array, default: () => [] },
  location: { type: String, default: null },
  page: { type: String, default: 'home' },
  noPriority: { type: Boolean, default: false },
})

// The blocks that make the side column (the booking form and the facts next to it).
const SIDE = new Set(['booking', 'bk_hours', 'bk_location', 'bk_policy', 'bk_book_bar', 'bk_news'])
const types = (s) => (s.blocks || []).filter((b) => b && b.enabled !== false).map((b) => b.type)

const split = computed(() => {
  if (props.location != null || !['home', 'custom'].includes(props.page)) return null
  const list = (props.sections || []).filter((s) => s && s.enabled !== false)
  if (!list.some((s) => types(s).includes('booking'))) return null
  const top = []
  let i = 0
  // The opening (and anything above it) runs across the page.
  const heroAt = list.findIndex((s) => types(s).includes('bk_hero'))
  // Only pages made with the booking page looks (an older page keeps its own one-column order).
  if (heroAt < 0) return null
  if (heroAt < 2) { top.push(...list.slice(0, heroAt + 1)); i = heroAt + 1 }
  const rest = list.slice(i).map((section, at) => ({ id: section.id, section, at, side: types(section).length > 0 && types(section).every((t) => SIDE.has(t)) }))
  let main = rest.filter((r) => !r.side)
  let side = rest.filter((r) => r.side)
  let formMain = false
  // A focused page (nothing but the form and its facts): the form takes the wide column, the facts the side.
  if (!main.length) {
    main = side.filter((r) => types(r.section).includes('booking'))
    side = side.filter((r) => !types(r.section).includes('booking'))
    formMain = true
  }
  if (!main.length || !side.length) return null
  return { top, main, side, formMain }
})

// As the store's renderer: the page's first picture and first section (the same full list on both sides).
const priority = computed(() => (props.noPriority ? null : pagePriority(props.sections, props.page)))
const NO_FIRST = new Set(['header', 'footer', 'drawer', 'popup'])
const firstId = computed(() => (NO_FIRST.has(props.page) ? null : (props.sections || []).find((s) => s && s.enabled !== false)?.id ?? null))
provide('sbPriority', priority)
provide('sbFirstSection', firstId)
if (split.value) {
  if (process.env.SERVER && priority.value?.any) {
    const ssrContext = useSSRContext()
    if (ssrContext) {
      ssrContext.sectionPriority = true
      ssrContext.priorityImages = [...(ssrContext.priorityImages || []), ...preloadLinks(priority.value)]
    }
  }
}
</script>

<style>
.bk-cols { display: flex; flex-direction: column; }
.bk-cols__main, .bk-cols__side { display: contents; }
@media (min-width: 1000px) {
  .bk-cols { display: grid; grid-template-columns: minmax(0, 1fr) 420px; gap: 0 40px; max-width: 1200px; margin: 0 auto; padding: 0 24px; align-items: start; }
  .bk-cols--form { grid-template-columns: minmax(0, 1fr) 380px; }
  .bk-cols__main { display: flex; flex-direction: column; min-width: 0; }
  .bk-cols__side { display: flex; flex-direction: column; gap: 16px; position: sticky; top: 16px; padding: 40px 0 24px; min-width: 0; }
  /* Inside the columns, sections lose their own side padding and width (the columns give both). */
  .bk-cols .sb-inner { max-width: none; }
  .bk-cols__main > .bk-cols__item > .sb-section { --sb-pl: 0px !important; --sb-pr: 0px !important; }
  .bk-cols__side > .bk-cols__item > .sb-section { --sb-pt: 0px !important; --sb-pb: 0px !important; --sb-pl: 0px !important; --sb-pr: 0px !important; }
  /* A row of facts (hours beside location) becomes a column at the side. */
  .bk-cols__side .sb-inner { flex-direction: column !important; }
  .bk-cols__side .sb-inner > .sb-block { width: 100% !important; max-width: none !important; flex: none !important; }
  /* The side's booking form is narrow: one column, its title is the steps bar's job. */
  .bk-cols__side .qbk__grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
