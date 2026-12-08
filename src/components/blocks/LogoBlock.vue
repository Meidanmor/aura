<template>
  <div ref="rootEl" class="logo-block" :class="[`logo-block--${look || 'plain'}`, { 'logo-block--ink': !!ink }]" :style="[cssVars, ink ? { '--lg-ink': ink } : null]">
    <component :is="tag" v-bind="linkAttrs" class="logo-block__link">
      <img
          v-if="showImage"
          :src="logo"
          :alt="showName ? '' : name"
          :width="logoWidth || undefined"
          :height="logoHeight || undefined"
          class="logo-block__img"
          loading="eager"
          decoding="async"
      />
      <span v-else-if="look === 'badge' && showName && first" class="logo-block__badge" aria-hidden="true">{{ first }}</span>
      <span v-if="showName" class="logo-block__name" dir="auto" v-bind="nameText">{{ name }}</span>
    </component>
  </div>
</template>

<script setup>
/**
 * Logo (Store builder block, 2026-11-29). Reads the store's live logo (Branding, through MainLayout's
 * brandSettings), so a logo set later shows here by itself, with no change to the header. Show: the logo
 * picture, the name as text, or both; with no logo picture yet, the store name shows as text. The name
 * has a look (bold / classic / badge / wide) and its own text style.
 */
import { computed, inject, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { storeName } from 'src/utils/site-info.js'
import { useI18n } from 'src/i18n/index.js'
import { contrast, onColor } from 'src/utils/on-color.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { setResponsiveVar, toCssLength, alignToFlex } from 'src/composables/useSectionStyle.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'

const props = defineProps({
  data: { type: Object, required: true },
  blockId: { type: String, default: '' },
})

const { t } = useI18n()
const brand = inject('brandSettings', ref(null))
const d = computed(() => props.data.data || {})
const look = computed(() => (['bold', 'classic', 'badge', 'wide'].includes(d.value.look) ? d.value.look : ''))
const show = computed(() => (['icon', 'text', 'icon_text'].includes(d.value.show) ? d.value.show : 'icon'))

const logo = computed(() => String(brand?.value?.logo || ''))
const logoWidth = computed(() => Number(brand?.value?.logo_width) || 0)
const logoHeight = computed(() => Number(brand?.value?.logo_height) || 0)
const name = computed(() => String(d.value.text || '').trim() || storeName() || t('Home'))
const first = computed(() => [...name.value].find((c) => /[\p{L}\p{N}]/u.test(c))?.toLocaleUpperCase() || '')

const showImage = computed(() => !!logo.value && show.value !== 'text')
// No logo picture yet: the name, whatever "Show" says.
const showName = computed(() => show.value !== 'icon' || !logo.value)

const tag = computed(() => (d.value.link_home === false ? 'span' : RouterLink))
const linkAttrs = computed(() => (d.value.link_home === false ? {} : { to: '/', 'aria-label': showName.value ? undefined : t('{name}, home page', { name: name.value }) }))

const nameText = computed(() => textStyle(d.value, tsKeys('name'), 'headings'))

const cssVars = computed(() => {
  const vars = {}
  setResponsiveVar(vars, '--lg-h', d.value.image_height, toCssLength)
  setResponsiveVar(vars, '--lg-maxw', d.value.image_max_width, toCssLength)
  setResponsiveVar(vars, '--lg-gap', d.value.gap, toCssLength)
  setResponsiveVar(vars, '--lg-align', d.value.alignment, alignToFlex)
  const circle = resolveGlobalColor(d.value.badge_bg)
  if (circle) vars['--lg-badge-bg'] = circle
  const letter = resolveGlobalColor(d.value.badge_color) || (circle ? onColor(circle) : '')
  if (letter) vars['--lg-badge-ink'] = letter
  if (logoWidth.value > 0 && logoHeight.value > 0) vars['--lg-ratio'] = `${logoWidth.value} / ${logoHeight.value}`
  return vars
})

/**
 * Readable on any header (dark stores): after mount, when the name's colour barely contrasts with the first
 * background behind it, the name takes a readable ink. Only when the owner didn't set the name colour.
 */
const rootEl = ref(null)
const ink = ref('')
function checkInk() {
  const el = rootEl.value
  const text = el?.querySelector('.logo-block__name')
  if (!text || typeof getComputedStyle !== 'function' || d.value.name_color) return
  let bg = ''
  for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
    const c = getComputedStyle(n).backgroundColor
    const alpha = /^rgba\(/.test(c) ? parseFloat(c.split(',')[3]) : 1
    if (c && c !== 'transparent' && alpha > 0.5) { bg = c; break }
  }
  if (!bg) bg = getComputedStyle(document.body).backgroundColor
  const color = getComputedStyle(text).color
  if (bg && color && contrast(color, bg) < 3) ink.value = onColor(bg)
}
onMounted(() => { setTimeout(checkInk, 0) })
</script>

<style scoped>
.logo-block { display: flex; justify-content: var(--lg-align, flex-start); min-width: 0; }
.logo-block__link {
  display: inline-flex;
  align-items: center;
  gap: var(--lg-gap, 10px);
  min-width: 0;
  color: inherit;
  text-decoration: none;
}
.logo-block__link:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; border-radius: 2px; }
/* The logo's own proportions (width / height attributes + aspect-ratio) keep its place while it loads. */
.logo-block__img {
  display: block;
  height: var(--lg-h, 40px);
  width: auto;
  max-width: var(--lg-maxw, 240px);
  aspect-ratio: var(--lg-ratio, auto);
  object-fit: contain;
}
.logo-block__name {
  font-size: 22px;
  font-weight: 700;
  line-height: 1.1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  /* An English name in a Hebrew store is cut at its end, not its start (2026-12-07, "...tball court"). */
  unicode-bidi: plaintext;
}
.logo-block__badge {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 1.5em;
  height: 1.5em;
  border-radius: 50%;
  font-size: 21px;
  font-weight: 800;
  line-height: 1;
  background: var(--lg-badge-bg, var(--q-secondary));
  color: var(--lg-badge-ink, var(--q-on-secondary, #fff));
}
.logo-block--bold .logo-block__name { font-size: 25px; font-weight: 700; letter-spacing: -0.01em; color: var(--q-secondary); }
.logo-block--classic .logo-block__name { font-size: 27px; font-weight: 700; }
.logo-block--badge .logo-block__name { font-size: 21px; font-weight: 800; }
.logo-block--wide .logo-block__name { font-size: 16px; font-weight: 500; letter-spacing: 0.22em; text-transform: uppercase; }
.logo-block--ink .logo-block__name { color: var(--lg-ink); }

@media (max-width: 1023px) {
  .logo-block { justify-content: var(--lg-align-t, var(--lg-align, flex-start)); }
  .logo-block__link { gap: var(--lg-gap-t, var(--lg-gap, 10px)); }
  .logo-block__img { height: var(--lg-h-t, var(--lg-h, 36px)); max-width: var(--lg-maxw-t, var(--lg-maxw, 220px)); }
}
@media (max-width: 767px) {
  .logo-block { justify-content: var(--lg-align-m, var(--lg-align-t, var(--lg-align, flex-start))); }
  .logo-block__link { gap: var(--lg-gap-m, var(--lg-gap-t, var(--lg-gap, 8px))); }
  .logo-block__img { height: var(--lg-h-m, var(--lg-h-t, var(--lg-h, 32px))); max-width: var(--lg-maxw-m, var(--lg-maxw-t, var(--lg-maxw, 180px))); }
  .logo-block__name { font-size: 19px; }
  .logo-block__badge { font-size: 18px; }
  .logo-block--bold .logo-block__name { font-size: 21px; }
  .logo-block--classic .logo-block__name { font-size: 23px; }
  .logo-block--badge .logo-block__name { font-size: 19px; }
  .logo-block--wide .logo-block__name { font-size: 14px; letter-spacing: 0.16em; }
}
</style>
