<template>
  <q-header :class="headerClasses" :style="outerStyle">
    <div ref="inner" class="header-inner" :style="headerStyle">
      <template v-for="(row, i) in rows" :key="i">
        <!-- "Show after the opening": folded while the header floats over the first section (app.css .header-late). -->
        <div v-if="row.late" class="header-late"><div class="header-late__in"><SectionRenderer :sections="row.sections" page="header"/></div></div>
        <SectionRenderer v-else :sections="row.sections" page="header"/>
      </template>
    </div>
    <!--<div class="container">
      <q-toolbar class="flex justify-between q-pa-sm">
        <div class="flex nav-items-el">-->
          <!-- Desktop Navigation -->
         <!-- <q-toolbar-title class="nav-bar gt-sm"> -->
            <!-- The owner's menu (Design → Menus); stores published before menus existed keep the old links. -->
           <!-- <NavMenu v-if="Array.isArray(menu)" :items="menu" />
            <template v-else>
              <router-link to="/" class="text-h6 no-decoration">{{ t('Home') }}</router-link>
              <router-link to="/products/" class="text-h6 no-decoration">{{ t('Products') }}</router-link>
              <router-link to="/cart/" class="text-h6 no-decoration">{{ t('Cart') }}</router-link>
              <router-link to="/checkout/" class="text-h6 no-decoration">{{ t('Checkout') }}</router-link>
              <router-link to="/my-account/" class="text-h6 no-decoration">{{ t('My account') }}</router-link>
            </template>
          </q-toolbar-title>
--->
          <!-- Mobile Menu Toggle -->
          <!--<q-btn flat dense :icon="matMenu" :aria-label="t('Open menu')" data-action="menu" class="lt-md" @click="emit('open-menu')" />

        </div>
        <router-link to="/" :aria-label="t('Navigate to home page')" class="flex items-center order-first">
          <img v-if="appLogo" :alt="storeName ? t('{name} logo', { name: storeName }) : t('Logo')" :src="appLogo" :width="logoWidth || undefined" :height="logoHeight || undefined" class="header-logo" loading="eager" decoding="sync" fetchpriority="high" />
          ---><!-- No logo yet: the store's name instead of a broken image. -->
         <!-- <span v-else class="header-store-name">{{ storeName || t('Home') }}</span>
        </router-link>
        <div class="flex items-center no-wrap">
          <LanguageSwitcher class="gt-sm" />
          <q-btn flat dense :icon="matFavoriteBorder" :aria-label="t('Add to wishlist')" data-action="wishlist" @click="emit('toggle-wishlist')" class="q-ml-sm q-mr-sm">
            <q-no-ssr>
              <q-badge v-if="wishlist.state.items && Object.keys(wishlist.state.items).length > 0" floating color="red">{{ Object.keys(wishlist.state.items).length }}</q-badge>
            </q-no-ssr>
          </q-btn>

          <q-btn flat dense :icon="matShoppingCart" :aria-label="t('View cart')" data-action="cart" @click="emit('toggle-cart')">
            <q-no-ssr>
              <q-badge v-if="cart.state.items_count > 0" floating color="red">{{ cart.state.items_count }}</q-badge>
            </q-no-ssr>
          </q-btn>
        </div>
      </q-toolbar>
    </div>----->
  </q-header>
</template>

<script setup>
/*import { matShoppingCart,
  matFavoriteBorder,
  matMenu } from '@quasar/extras/material-icons'
import wishlist from 'src/stores/wishlist'
import NavMenu from './NavMenu.vue'
import LanguageSwitcher from './LanguageSwitcher.vue'
import cart from 'src/stores/cart'*/
//import { storeName as liveStoreName } from 'src/utils/site-info.js'
import SectionRenderer from "components/sections/SectionRenderer.vue";
import { computed, ref, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { stripLang } from 'src/i18n/lang.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'

//const storeName = liveStoreName()

const props = defineProps({
  headerConfig: {
    type: Object,
    required: true
  },
  isSuperAdmin: {
    type: Boolean,
    required: true
  },
  appLogo: {
    type: String,
    default: ''
  },
  // The logo file's own size (branding.json), so the browser saves its space before it loads.
  logoWidth: {
    type: Number,
    default: 0
  },
  logoHeight: {
    type: Number,
    default: 0
  },
  stickyHeader: {
    type: Boolean,
    default: false,
    required: true
  },
  // The header menu: [ { label, url, new_tab, external, children } ]; null before the store published one.
  menu: {
    type: Array,
    default: null
  }
})

/**
 * "Keep the header visible while scrolling": sticky (in the page, stays at
 * the top) or fixed (floats over the first section, e.g. a hero). A fixed
 * header only floats on pages built from sections (homepage, own pages);
 * elsewhere, and once the visitor scrolls, it's "solid": the owner's
 * after-scrolling colours, else the site's background. A sticky header
 * takes the after-scrolling colours once the visitor scrolls.
 * A fixed header over a scroll story (a film that plays with the scroll)
 * is part of it: clear, and it leaves the screen together with the story.
 * Once most of the story is gone it comes back from above, already solid
 * (its colours change while nobody sees it). Scrolling back: the same way round.
 */
const route = useRoute()
const settings = computed(() => props.headerConfig?.settings || {})
// "Above header" sections are drawn before the header element (MainLayout.vue).
const ownSections = computed(() => (props.headerConfig?.sections || []).filter((s) => s?.location !== 'above'))
// Neighbours of the same kind together: a header without such rows is drawn as one list, as always.
const rows = computed(() => {
  const out = []
  for (const s of ownSections.value) {
    const late = !!s?.style?.header_late
    if (out.length && out[out.length - 1].late === late) out[out.length - 1].sections.push(s)
    else out.push({ late, sections: [s] })
  }
  return out
})
const fixed = computed(() => props.stickyHeader && settings.value.sticky_mode === 'fixed')
const sectionPage = computed(() => {
  const name = String(route.name || '')
  return stripLang(route.path).replace(/\/+$/, '') === '' || name === 'custom-page' || name.startsWith('custom-page@')
})
const overHero = computed(() => fixed.value && sectionPage.value)
const scrolled = ref(false)
const phase = ref('') // over a story: 'over' (clear, moves with it) | 'away' (above the screen) | 'in' (solid)
const easing = ref(false)
// Fixed: solid unless it floats over the hero; sticky: solid once scrolled.
const solid = computed(() => props.stickyHeader && (fixed.value ? !overHero.value || scrolled.value : scrolled.value))

/**
 * "Match the section under it" (solid_match): once solid, the header is frosted glass in the colour of the section it's over,
 * with dark or white text to suit; over a picture or a film it's dark glass. Off: the after-scrolling colours, as always.
 */
const match = computed(() => props.stickyHeader && !!settings.value.solid_match)
const tone = ref(null) // { bg, light }
const matched = computed(() => match.value && solid.value && !!tone.value)

const solidText = computed(() => (solid.value && !matched.value ? resolveGlobalColor(settings.value.solid_text) : ''))
const headerClasses = computed(() => ({
  sticky: props.stickyHeader,
  'header-fixed': fixed.value,
  'header-over': overHero.value,
  'header-solid': solid.value,
  'header-solid-text': !!solidText.value,
  'header-match': matched.value,
  'header-on-light': matched.value && tone.value.light,
  'header-story': !!phase.value,
  'header-ease': easing.value,
}))
// The colours sit on the inner box: a header floating over the hero takes no height itself.
// The header's own background (settings.bg) fills it all; a fixed header over the hero
// stays clear unless the owner gave it one, and takes its after-scrolling colour once solid.
const PADDING_RE = /^\d+(\.\d+)?(px|rem|em|vh|vw|%)$/
const headerStyle = computed(() => {
  const style = {}
  const pad = settings.value.padding && typeof settings.value.padding === 'object' ? settings.value.padding : {}
  const sides = ['top', 'right', 'bottom', 'left'].map((side) => {
    const v = String(pad[side] ?? '').trim()
    return PADDING_RE.test(v) ? v : (/^\d+(\.\d+)?$/.test(v) ? v + 'px' : '0')
  })
  if (sides.some((v) => v !== '0')) style.padding = sides.join(' ')
  const own = resolveGlobalColor(settings.value.bg)
  if (matched.value) style.backgroundColor = tone.value.bg
  else if (solid.value) style.backgroundColor = resolveGlobalColor(settings.value.solid_bg) || own || 'var(--q-bg)'
  else if (!fixed.value) style.backgroundColor = own || 'var(--q-bg)'
  else style.backgroundColor = own || 'transparent'
  if (solidText.value) style['--header-solid-text'] = solidText.value
  return style
})

/**
 * "Distance from the top" (sticky_top): where the header stays while
 * scrolling. Its height is measured (and again when it changes) for sticky
 * sections and blocks set to stay "below the header".
 */
const inner = ref(null)
const stickyTop = computed(() => {
  const v = String(settings.value.sticky_top || '').trim()
  return /^-?\d+(\.\d+)?(px|rem|em|vh)$/.test(v) ? v : (/^-?\d+(\.\d+)?$/.test(v) ? v + 'px' : '0px')
})
const outerStyle = computed(() => {
  const style = { backgroundColor: 'transparent' }
  if (props.stickyHeader && stickyTop.value !== '0px') style.top = stickyTop.value
  return style
})
function measureStuck() {
  // What stays on screen once scrolled (app.css .sb-sticky-*: --qwoo-header-stuck).
  let stuck = 0
  if (props.stickyHeader && inner.value) {
    const top = parseFloat(stickyTop.value) || 0
    // A folded row counts as open: what's under the header doesn't move while it slides open.
    const folded = [...inner.value.querySelectorAll(':scope > .header-late')].reduce((n, el) => n + Math.max(0, el.firstElementChild.scrollHeight - el.offsetHeight), 0)
    stuck = Math.max(0, Math.round(inner.value.getBoundingClientRect().height + folded + (stickyTop.value.endsWith('px') ? top : 0)))
  }
  const root = document.documentElement.style
  if (root.getPropertyValue('--qwoo-header-stuck') !== `${stuck}px`) root.setProperty('--qwoo-header-stuck', `${stuck}px`)
}
let resizeObserver = null
watch(() => [props.stickyHeader, stickyTop.value], () => nextTick(measureStuck))

// The page's first section on this screen (one hidden here doesn't count).
let opening = null
let openingAt = 0
function findOpening() {
  openingAt = performance.now()
  opening = [...document.querySelectorAll('.q-page-container :is(.sb-scene, .sb-section):not(.sb-scene *)')].find((el) => el.offsetHeight > 0) || null
}
// What the header is over: the topmost thing there that's as wide as the screen (cards and small pictures don't count).
const rgba = (v) => { const m = /rgba?\(([^)]+)\)/.exec(v || ''); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 } }
const luma = (c) => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b
// Over a picture or a film the section's own text says which it is: dark words mean a light picture.
const glass = (el) => { const c = rgba(getComputedStyle(el.closest('.sb-container') || el).color); return c && luma(c) < 90 ? { bg: 'rgba(255, 255, 255, .72)', light: true } : { bg: 'rgba(12, 12, 16, .58)', light: false } }
// Waiting to come in (an entrance animation): not there yet for the eye.
const unseen = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) if (Number(getComputedStyle(e).opacity) < 0.4) return true; return false }
let toneAt = 0
let toneTimer = 0
function readTone() {
  clearTimeout(toneTimer)
  toneAt = performance.now()
  if (!match.value || !solid.value || phase.value === 'away' || !inner.value) return
  const w = document.documentElement.clientWidth
  const y = Math.max(2, inner.value.getBoundingClientRect().bottom + 2) // just under its edge: what the eye joins it to
  let found = null
  for (const el of document.elementsFromPoint(w / 2, y)) {
    if (el.closest('.q-header, .q-drawer, .q-dialog, .q-menu') || el.classList.contains('q-drawer__backdrop')) continue
    if (el.offsetWidth < w * 0.92 || (el.offsetHeight < window.innerHeight * 0.3 && el !== document.body)) continue
    if (unseen(el)) continue
    if (/^(IMG|VIDEO|CANVAS)$/.test(el.tagName)) { found = glass(el); break }
    const cs = getComputedStyle(el)
    if (/url\(/.test(cs.backgroundImage)) { found = glass(el); break }
    const c = /gradient/.test(cs.backgroundImage) ? rgba(cs.backgroundImage) : rgba(cs.backgroundColor)
    if (!c || c.a < 0.6) continue
    // A pinned scene stops under the header, so only the page's own colour is behind it: see-through, a black scene got a grey bar.
    found = { bg: `rgba(${c.r}, ${c.g}, ${c.b}, ${el.closest('.sb-scene') ? 1 : 0.84})`, light: luma(c) > 150 }
    break
  }
  if (found && (found.bg !== tone.value?.bg || found.light !== tone.value?.light)) tone.value = found
}
/** At most ten times a second, once more when the scroll rests, and after what came in there has settled. */
function followTone() {
  if (!match.value) return
  clearTimeout(toneTimer)
  if (performance.now() - toneAt > 100) nextTick(readTone)
  toneTimer = setTimeout(() => { readTone(); toneTimer = setTimeout(readTone, 800) }, 130)
}
watch([solid, match], () => nextTick(readTone))
let easeTimer = 0
let awayTimer = 0
let awayUntil = 0
function setPhase(to, hidden) {
  phase.value = to
  if (to !== 'away') scrolled.value = to === 'in'
  else awayUntil = hidden ? 0 : performance.now() + 300 // time to leave before it changes its colours
  easing.value = true
  clearTimeout(easeTimer)
  easeTimer = setTimeout(() => { easing.value = false }, 600)
}
function followStory(pin) {
  const box = inner.value
  if (!box) return
  const r = pin.getBoundingClientRect()
  const h = box.offsetHeight
  const left = r.bottom / window.innerHeight // how much of the screen the story still fills
  const want = r.top > -h ? 'over' : left < (phase.value === 'in' ? 0.55 : 0.45) ? 'in' : 'away'
  if (!phase.value) setPhase(want) // the page just opened here
  else if (want !== phase.value) {
    if (phase.value !== 'away') setPhase('away', phase.value === 'over' && want === 'away' && parseFloat(box.style.translate.split(' ')[1]) <= -h * 0.9)
    if (want !== 'away') {
      clearTimeout(awayTimer)
      const wait = awayUntil - performance.now()
      if (wait > 0) awayTimer = setTimeout(onScroll, wait + 20)
      else setPhase(want)
    }
  }
  box.style.translate = phase.value === 'away' ? '0 -110%' : phase.value === 'over' && r.top < 0 ? `0 ${r.top.toFixed(1)}px` : ''
}
function leaveStory() {
  if (!phase.value) return
  clearTimeout(awayTimer)
  phase.value = ''
  easing.value = false
  if (inner.value) inner.value.style.translate = ''
}
const onScroll = () => {
  followTone()
  if (overHero.value) {
    // Looked up again now and then: while a page is drawn anew (the Store builder's preview) the second section is the first for a moment.
    if (!opening?.isConnected || !opening.offsetHeight || performance.now() - openingAt > 500) findOpening()
    // (.sc-off: a shopper who turned animations off sees a normal section.)
    const pin = opening?.matches('.sb-scene--story:not(.sc-off)') && opening.querySelector(':scope > .sb-scene-pin')
    if (pin) { followStory(pin); return }
  }
  leaveStory()
  scrolled.value = window.scrollY > 10
}
watch(() => [route.path, overHero.value], () => { opening = null; nextTick(onScroll) })
onMounted(() => {
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
  measureStuck()
  if (typeof ResizeObserver !== 'undefined' && inner.value) {
    resizeObserver = new ResizeObserver(measureStuck)
    resizeObserver.observe(inner.value)
  }
})
onUnmounted(() => {
  window.removeEventListener('scroll', onScroll)
  clearTimeout(awayTimer)
  clearTimeout(easeTimer)
  clearTimeout(toneTimer)
  resizeObserver?.disconnect()
})

/*const emit = defineEmits([
  'open-menu',
  'toggle-cart',
  'toggle-wishlist'
])*/

</script>