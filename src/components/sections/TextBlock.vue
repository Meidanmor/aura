<template>
  <div
      v-if="d.text"
      class="text-block sb-text-align"
      :class="[typographyClasses, spacingCase.class, gradient?.class]"
      :style="[cssVars, spacingCase.style, gradient?.style]"
      v-html="localizeLinks(sanitizeBuilderHtml(d.text))"
  />
</template>

<script setup>
import { computed } from 'vue'
import { sanitizeBuilderHtml } from 'src/utils/sanitizeHtml.js'
import { localizeLinks } from 'src/i18n/lang.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { brandFontVar } from 'src/utils/brand-fonts.js'
import { asResponsive, setResponsiveVar, toCssLength, alignToText } from 'src/composables/useSectionStyle.js'
import { textStyle } from 'src/utils/text-style.js'
import { blockGradient } from 'src/utils/text-colors.js'

const props = defineProps({
  data: { type: Object, required: true },
  blockId: { type: String, default: '' },
})

// Computed (not destructured) so live-preview updates stay reactive.
const d = computed(() => props.data.data || {})

const cssVars = computed(() => {
  const vars = {}
  setResponsiveVar(vars, '--sb-align', d.value.alignment, alignToText)
  setResponsiveVar(vars, '--tb-size', d.value.font_size, toCssLength)
  // Line height may be unitless (1.6) — don't append px to it.
  setResponsiveVar(vars, '--tb-lh', d.value.line_height)
  const color = resolveGlobalColor(d.value.text_color)
  if (color) vars['--tb-color'] = color
  // Gradient Text: where the browser can't draw it, the text keeps the gradient's fallback colour.
  if (gradient.value) vars['--tb-color'] = gradient.value.style['--tx-c']
  const font = brandFontVar(d.value.font, 'text')
  if (font) vars['font-family'] = font
  if (/^[1-9]00$/.test(String(d.value.font_weight ?? ''))) vars['font-weight'] = d.value.font_weight
  return vars
})

// Gradient Text (Style → Text): app.css .tx-g.
const gradient = computed(() => blockGradient(d.value, 'text'))

// Letter Spacing (per screen size) and Letter Case: the shared text-style helper.
const spacingCase = computed(() => textStyle(d.value, { spacing: 'text_spacing', textCase: 'text_case' }))

const typographyClasses = computed(() => {
  const size = asResponsive(d.value.font_size)
  const lh = asResponsive(d.value.line_height)
  return {
    'tb-size-d': !!size.desktop, 'tb-size-t': !!size.tablet, 'tb-size-m': !!size.mobile,
    'tb-lh-d': !!lh.desktop, 'tb-lh-t': !!lh.tablet, 'tb-lh-m': !!lh.mobile,
  }
})
</script>

<style scoped>
.text-block { color: var(--tb-color, inherit); }
.text-block :deep(p) { margin: 0 0 1em; }
.text-block :deep(p:last-child),
.text-block :deep(ul:last-child),
.text-block :deep(ol:last-child) { margin-bottom: 0; }
.text-block :deep(a) { color: inherit; text-decoration: underline; }

@media (min-width: 1024px) {
  .tb-size-d { font-size: var(--tb-size); }
  .tb-lh-d { line-height: var(--tb-lh); }
}
@media (min-width: 768px) and (max-width: 1023px) {
  .tb-size-t { font-size: var(--tb-size-t, var(--tb-size)); }
  .tb-lh-t { line-height: var(--tb-lh-t, var(--tb-lh)); }
}
@media (max-width: 767px) {
  .tb-size-m { font-size: var(--tb-size-m, var(--tb-size-t, var(--tb-size))); }
  .tb-lh-m { line-height: var(--tb-lh-m, var(--tb-lh-t, var(--tb-lh))); }
}
</style>
