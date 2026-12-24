<template>
  <div class="heading-block sb-text-align" :class="sizeClasses" :style="cssVars">
    <component
        :is="tag"
        v-if="d.title"
        class="heading-block__title"
        :class="titleText.class"
        :style="[titleStyle, titleText.style]"
    >
      <span :class="titleGradient?.class" :style="titleGradient?.style" v-html="titleHtml" />
    </component>
    <p
        v-if="d.subtitle"
        class="heading-block__subtitle"
        :class="subtitleText.class"
        :style="[subtitleStyle, subtitleText.style]"
        v-html="sanitizeSectionText(d.subtitle)"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { sanitizeSectionText } from 'src/utils/sanitizeSectionText.js'
import { keepHyphenHtml } from 'src/utils/keep-hyphen.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { brandFontVar } from 'src/utils/brand-fonts.js'
import { textStyle } from 'src/utils/text-style.js'
import { blockGradient } from 'src/utils/text-colors.js'
import { asResponsive, setResponsiveVar, toCssLength, alignToText } from 'src/composables/useSectionStyle.js'

const TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

const props = defineProps({
  data: { type: Object, required: true },
  blockId: { type: String, default: '' },
})

const d = computed(() => props.data.data || {})
const tag = computed(() => (TAGS.has(d.value.tag) ? d.value.tag : 'h2'))

/**
 * Entrance animation "Words one by one": each word of the title in its own span (--wi: its place), animated by
 * app.css. Done here, in the HTML itself, so the server's page and the browser's are the same.
 */
const titleHtml = computed(() => {
  const html = keepHyphenHtml(sanitizeSectionText(d.value.title))
  // 'light_up' (entrance.js): the same spans, lit by the scroll.
  if (!['words', 'light_up'].includes(props.data.style?.animation)) return html
  let i = 0
  return String(html).split(/(<[^>]+>)/).map((part) => (part.startsWith('<') ? part : part.replace(/[^\s<>]+/g, (w) => `<span class="sb-w" style="--wi:${i++}">${w}</span>`))).join('')
})

const cssVars = computed(() => {
  const vars = {}
  setResponsiveVar(vars, '--sb-align', d.value.alignment, alignToText)
  setResponsiveVar(vars, '--hb-size', d.value.font_size, toCssLength)
  setResponsiveVar(vars, '--hb-sub-size', d.value.subtitle_size, toCssLength)
  return vars
})

// Sizes only override the theme's heading typography on devices where one
// is actually set — otherwise the tag's normal size applies.
const sizeClasses = computed(() => {
  const size = asResponsive(d.value.font_size)
  const sub = asResponsive(d.value.subtitle_size)
  return {
    'hb-size-d': !!size.desktop, 'hb-size-t': !!size.tablet, 'hb-size-m': !!size.mobile,
    'hb-sub-d': !!sub.desktop, 'hb-sub-t': !!sub.tablet, 'hb-sub-m': !!sub.mobile,
  }
})

// Line height, letter spacing and case (font, size, weight and colour are set below).
const titleText = computed(() => textStyle(d.value, { lh: 'title_line_height', spacing: 'title_spacing', textCase: 'title_case' }))
const subtitleText = computed(() => textStyle(d.value, { lh: 'subtitle_line_height', spacing: 'subtitle_spacing', textCase: 'subtitle_case' }))

// Gradient Text (Style → Title): the solid fallback colour where the browser can't draw it (app.css .tx-g).
const titleGradient = computed(() => blockGradient(d.value, 'title'))

const titleStyle = computed(() => ({
  color: resolveGlobalColor(d.value.title_color) || undefined,
  fontWeight: d.value.font_weight || undefined,
  fontFamily: brandFontVar(d.value.title_font, 'headings'),
}))

const subtitleStyle = computed(() => ({
  color: resolveGlobalColor(d.value.subtitle_color) || undefined,
  fontFamily: brandFontVar(d.value.subtitle_font, 'text'),
  fontWeight: /^[1-9]00$/.test(String(d.value.subtitle_weight ?? '')) ? d.value.subtitle_weight : undefined,
}))
</script>

<style scoped>
.heading-block__title { margin: 0; }
.heading-block__subtitle { margin: 8px 0 0; }

@media (min-width: 1024px) {
  .hb-size-d .heading-block__title { font-size: var(--hb-size); line-height: 1.15; }
  .hb-sub-d .heading-block__subtitle { font-size: var(--hb-sub-size); }
}
@media (min-width: 768px) and (max-width: 1023px) {
  .hb-size-t .heading-block__title { font-size: var(--hb-size-t, var(--hb-size)); line-height: 1.15; }
  .hb-sub-t .heading-block__subtitle { font-size: var(--hb-sub-size-t, var(--hb-sub-size)); }
}
@media (max-width: 767px) {
  .hb-size-m .heading-block__title { font-size: var(--hb-size-m, var(--hb-size-t, var(--hb-size))); line-height: 1.15; }
  .hb-sub-m .heading-block__subtitle { font-size: var(--hb-sub-size-m, var(--hb-sub-size-t, var(--hb-sub-size))); }
}
</style>
