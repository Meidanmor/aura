<template>
  <SectionTemplate
      v-for="section in visibleSections"
      :key="section.id"
      :data="section"
      :page="page"
  />
</template>

<script setup>
import { computed, provide, useSSRContext } from 'vue'
import SectionTemplate from './SectionTemplate.vue'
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
