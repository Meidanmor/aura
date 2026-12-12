<template>
  <div v-if="mounted && course" class="course-outline" :class="{ 'is-card': d.card }" :style="vars">
    <component :is="d.title_tag || 'h2'" v-if="title" class="co__title" :class="titleText.class" :style="titleText.style">{{ title }}</component>
    <p v-if="d.show_stats !== false" class="co__stats" :class="metaText.class" :style="metaText.style">
      {{ t('{m} modules · {l} lessons', { m: course.modules.length, l: course.lessons }) }}<template v-if="course.minutes"> · {{ hours }}</template>
    </p>
    <div v-for="(m, i) in course.modules" :key="m.id" class="co__mod">
      <button type="button" class="co__mod-head" :aria-expanded="isOpen(i)" :class="moduleText.class" :style="moduleText.style" @click="toggle(i)">
        <span>{{ m.title }}</span>
        <small class="co__count">{{ t('{n} lessons', { n: m.lessons.length }) }}</small>
        <span class="co__chev" aria-hidden="true">{{ isOpen(i) ? '−' : '+' }}</span>
      </button>
      <ul v-show="isOpen(i)" class="co__lessons">
        <li v-for="l in m.lessons" :key="l.id" class="co__lesson" :class="lessonText.class" :style="lessonText.style">
          <span class="co__kind" aria-hidden="true">{{ l.kind === 'video' ? '▶' : '•' }}</span>
          <router-link v-if="l.free || l.open" :to="`/learn/${course.slug}/${l.id}`" class="co__name">{{ l.title }}</router-link>
          <span v-else class="co__name">{{ l.title }}</span>
          <small v-if="l.free && !course.access.has" class="co__free">{{ d.free_label || t('Free preview') }}</small>
          <small v-if="l.minutes && d.show_minutes !== false" class="co__min">{{ t('{n} min', { n: l.minutes }) }}</small>
        </li>
      </ul>
    </div>
    <router-link v-if="course.access.has" :to="`/learn/${course.slug}`" class="co__go">{{ course.progress.done ? t('Continue learning') : t('Start learning') }}</router-link>
  </div>
  <div v-else-if="mounted && editor" class="course-outline co__empty">{{ t('Course Outline: shows the course this product gives access to (or the course you choose in the block).') }}</div>
</template>

<script setup>
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { courseApi } from 'src/composables/useCourses.js'
import { isEditorMode } from 'src/utils/config-loader.js'

/**
 * Course Outline (Store builder, Openly Courses 2026-12-11): a course's modules and lessons, for its sales page
 * (the product page of a product that gives access to it). Free preview lessons link to the lesson. The course:
 * the block's own Course address, else the product page's course. Read in the browser (it depends on who's
 * signed in), so the block draws after its own mount.
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const page = inject('productPage', null)
const editor = typeof window !== 'undefined' && isEditorMode()

const mounted = ref(false)
const course = ref(null)
const opened = ref(new Set())

async function load() {
  const slug = String(d.value.course || '').trim()
  const pid = page?.product?.id
  if (!slug && !pid) { course.value = null; return }
  const res = await courseApi.outline(slug ? { slug } : { product: pid })
  course.value = res.ok && res.data?.id ? res.data : null
}
onMounted(() => { mounted.value = true; load() })
watch(() => [d.value.course, page?.product?.id], () => { if (mounted.value) load() })

const isOpen = (i) => (d.value.open === 'all' ? !opened.value.has(i) : d.value.open === 'none' ? opened.value.has(i) : (i === 0) !== opened.value.has(i))
function toggle(i) {
  const s = new Set(opened.value)
  if (s.has(i)) s.delete(i)
  else s.add(i)
  opened.value = s
}
const title = computed(() => (typeof d.value.title === 'string' ? d.value.title : t('What\'s inside')))
const hours = computed(() => {
  const m = course.value?.minutes || 0
  return m >= 60 ? t('{h} h {m} min', { h: Math.floor(m / 60), m: m % 60 }) : t('{n} min', { n: m })
})
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const moduleText = computed(() => textStyle(d.value, tsKeys('module')))
const lessonText = computed(() => textStyle(d.value, tsKeys('lesson')))
const metaText = computed(() => textStyle(d.value, tsKeys('meta')))
const vars = computed(() => {
  const v = {}
  const bg = resolveGlobalColor(d.value.card_bg)
  if (bg) v['--co-bg'] = bg
  const line = resolveGlobalColor(d.value.line_color)
  if (line) v['--co-line'] = line
  const accent = resolveGlobalColor(d.value.accent_color)
  if (accent) v['--co-accent'] = accent
  return v
})
</script>

<style scoped>
.course-outline { display: grid; gap: 10px; --co-line: color-mix(in srgb, currentColor 15%, transparent); --co-accent: var(--q-secondary, #2f5bd8); }
.course-outline.is-card { background: var(--co-bg, color-mix(in srgb, currentColor 4%, transparent)); border-radius: 16px; padding: 20px; }
.co__title { margin: 0; }
.co__stats { margin: 0; opacity: .75; }
.co__mod { border: 1px solid var(--co-line); border-radius: 12px; overflow: hidden; }
.co__mod-head { display: flex; gap: 10px; align-items: center; width: 100%; border: 0; background: none; color: inherit; font: inherit; font-weight: 700; padding: 14px 16px; text-align: start; cursor: pointer; min-height: 48px; }
.co__mod-head > span:first-child { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.co__count { font-weight: 400; opacity: .7; }
.co__chev { width: 18px; text-align: center; }
.co__lessons { list-style: none; margin: 0; padding: 0 16px 10px; display: grid; }
.co__lesson { display: flex; gap: 10px; align-items: center; padding: 9px 0; border-top: 1px solid var(--co-line); }
.co__kind { width: 16px; font-size: 11px; opacity: .7; text-align: center; }
.co__name { flex: 1; min-width: 0; color: inherit; overflow-wrap: anywhere; }
a.co__name { text-decoration: underline; text-underline-offset: 3px; }
.co__free { font-weight: 700; color: var(--co-accent); }
.co__min { opacity: .7; white-space: nowrap; }
.co__go { justify-self: start; border-radius: 10px; padding: 10px 18px; font-weight: 700; text-decoration: none; background: var(--co-accent); color: var(--q-on-secondary, #fff); }
.co__empty { padding: 16px; border: 1px dashed currentColor; border-radius: 12px; opacity: .7; }
</style>
