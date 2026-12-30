<template>
  <component
      :is="drawer(section)"
      v-for="section in visibleSections"
      :key="section.id"
      :data="section"
      :page="page"
  />
</template>

<script setup>
import { computed, provide, useSSRContext } from 'vue'
import { sectionDrawer } from 'src/utils/late-sections.js'
import { pagePriority, preloadLinks } from 'src/utils/priority-image.js'

const props = defineProps({
  sections: { type: Array, default: () => [] },
  // Only render sections pinned to this hook slot (shop/category/product pages).
  location: { type: String, default: null },
  // Page slug these sections belong to (home/shop/category/product).
  page: { type: String, default: 'home' },
  // Something else comes first on the page (the old homepage hero): no section image is first.
  noPriority: { type: Boolean, default: false },
})

const visibleSections = computed(() =>
    (props.sections || [])
        .filter((s) => s && s.enabled !== false)
        .filter((s) => props.location == null || s.location === props.location)
)

// The page's first image (src/utils/priority-image.js). Every renderer of a
// page gets the same full list, so they all agree on it; blocks ask by id.
const priority = computed(() => (props.noPriority ? null : pagePriority(props.sections, props.page)))
provide('sbPriority', priority)

// The page's first section (the same full list on server and browser): with an entrance animation
// set it plays a gentle CSS entrance on the first paint (SectionTemplate .sb-first-in, app.css).
const NO_FIRST = new Set(['header', 'footer', 'drawer', 'popup'])
const firstId = computed(() => {
  if (NO_FIRST.has(props.page)) return null
  return (props.sections || []).find((s) => s && s.enabled !== false)?.id ?? null
})
provide('sbFirstSection', firstId)

// Sections further down the page get their background pictures as they come near the screen (SectionTemplate .sb-bg-wait):
// a CSS background is fetched at once otherwise, however far down it is. Not for the first two (the second one too when the
// first is many screens tall: a scroll scene, a travelling 3D model), nor pages built around slots.
const isTall = (s) => ['sideways', 'story'].includes(s?.style?.scene_mode) || (s?.blocks || []).some((b) => b?.type === 'model_3d' && b.enabled !== false && ['story', 'travel'].includes(b.data?.mode))
const lateIds = computed(() => {
  if (NO_FIRST.has(props.page) || props.location != null) return null
  const list = (props.sections || []).filter((s) => s && s.enabled !== false)
  return new Set(list.slice(isTall(list[0]) ? 1 : 2).map((s) => s.id))
})
provide('sbLateSections', lateIds)
// Plain ones among them also wake up later (src/utils/late-sections.js).
const drawer = sectionDrawer(lateIds, props.page === 'footer')

// The server preloads it from the page's <head> (render.js), and the header
// logo stops competing with it.
if (process.env.SERVER && priority.value?.any) {
  const ssrContext = useSSRContext()
  if (ssrContext) {
    ssrContext.sectionPriority = true
    ssrContext.priorityImages = [...(ssrContext.priorityImages || []), ...preloadLinks(priority.value)]
  }
}
</script>
