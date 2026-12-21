<script setup>
import { computed, inject, ref } from 'vue'
import NavMenu from 'components/app/NavMenu.vue'
import { keepHyphen } from 'src/utils/keep-hyphen.js'
import { asResponsive, toCssLength, alignToFlex, alignToText } from 'src/composables/useSectionStyle.js'
import { brandFontVar } from 'src/utils/brand-fonts.js'

// A length or a plain number (line height), nothing that could end the CSS rule.
const LENGTH_RE = /^-?[\d.]+(px|em|rem|%|vw|vh)?$/
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { t } from 'src/i18n/index.js'
import WidgetButton from './WidgetButton.vue'
import { menuIcons } from 'src/utils/builder-icons.js'
import { drawerLook, drawerSections, useDrawer, useDrawerSource } from 'src/composables/useDrawers.js'
import { useAnchorSpy } from 'src/composables/useAnchorSpy.js'
import MobileNavItems from 'components/app/MobileNavItems.vue'

defineOptions({ name: 'MenuWidget' })

const props = defineProps({
  data: { type: Object, required: true },
  blockId: { type: String, default: '' },
  menu: { type: Array, default: null },
  page: { type: String, default: 'home' },
})


const siteMenus = inject('siteMenus', null)
const headerMenu = inject('headerMenu', null)

const d = computed(() => props.data?.data || {})
// Links to a section of the page are active only when clicked or on screen.
const spy = useAnchorSpy()
// Layout is per screen size ({ desktop, tablet, mobile }; older data: one value).
// Sizes that differ get both lists, and CSS shows each one where it's chosen.
const DEVICES = ['desktop', 'tablet', 'mobile']
const DEVICE_MEDIA = { desktop: '(min-width: 1024px)', tablet: '(min-width: 768px) and (max-width: 1023px)', mobile: '(max-width: 767px)' }
// Folding list: the menu like the phone drawer's (sub-items open on tap), for a drawer built from blocks.
const layouts = computed(() => {
  const r = asResponsive(d.value.layout)
  return Object.fromEntries(DEVICES.map((device) => [device, ['vertical', 'folding'].includes(r[device]) ? r[device] : 'horizontal']))
})
const showsVertical = computed(() => DEVICES.some((device) => layouts.value[device] === 'vertical'))
const showsHorizontal = computed(() => DEVICES.some((device) => layouts.value[device] === 'horizontal'))
const showsFolding = computed(() => DEVICES.some((device) => layouts.value[device] === 'folding'))
// Each layout's element, for hiding the ones a screen size doesn't use.
const LAYOUT_CLASS = { horizontal: '.hm-horizontal', vertical: '.menu-vertical', folding: '.menu-folding' }
const closeDrawer = inject('closeDrawer', null)

// Resolved menu items (of this widget, or of the widget whose drawer it opens)
const itemsFor = (data, own) => {
  if (own && Array.isArray(props.menu) && props.menu.length) {
    return props.menu
  }
  const menuId = data.menu_id
  const menusMap = siteMenus?.value || {}
  if (menuId && Array.isArray(menusMap[menuId])) {
    return menusMap[menuId]
  }
  if (Array.isArray(headerMenu?.value) && headerMenu.value.length) {
    return headerMenu.value
  }
  const firstMenu = Object.values(menusMap).find((list) => Array.isArray(list) && list.length)
  if (firstMenu) {
    return firstMenu
  }
  return []
}
const menuItems = computed(() => itemsFor(d.value, true))

const mobileMenuEnabled = computed(() => showsHorizontal.value && !!d.value.enable_mobile_menu)

// null = no mobile menu breakpoint (always desktop or vertical)
const breakpoint = computed(() => {
  if (!mobileMenuEnabled.value) return null
  const raw = d.value.mobile_menu_breakpoint
  if (raw === 'none') return null
  const n = Number(raw === 'custom' || raw === undefined || raw === '' ? (d.value.mobile_menu_custom_breakpoint ?? 990) : raw)
  return Number.isFinite(n) && n > 0 ? n : null
})

// Class that scopes the generated CSS to this block instance.
const scope = computed(() => `hm-${(props.blockId || 'x').replace(/[^\w-]/g, '')}`)

// This widget's drawer (useDrawers.js), only while its phone button can show it: its own,
// or with "Same as another widget" that widget's (one drawer, opened by both).
const source = useDrawerSource(props)
// Its hamburger: the drawer counts only while that button is shown (for swipes).
const toggleEl = ref(null)
const drawer = useDrawer(
  () => (mobileMenuEnabled.value && breakpoint.value !== null ? `menu:${source.value.id || 'menu'}` : ''),
  () => {
    const node = source.value.node
    const sd = node.data || {}
    return {
      kind: 'menu',
      blockId: source.value.id,
      sections: drawerSections(node),
      width: sd.drawer_width || '',
      items: source.value.linked ? itemsFor(sd, false) : menuItems.value,
      title: sd.drawer_title ?? t('Menu'),
      bg: colorValue(sd.drawer_bg),
      color: colorValue(sd.drawer_text_color),
      look: drawerLook(sd),
      showLanguages: sd.drawer_show_languages !== false,
      showNotifications: sd.drawer_show_notifications !== false,
      swipe: sd.swipe || 'auto',
      // The standard drawer's links (Style → Drawer Links): a class on the drawer and its rules.
      scope: drawerScope.value,
      css: drawerLinkCss(sd, drawerScope.value),
    }
  },
  () => toggleEl.value,
)

const colorValue = (c) => (c ? resolveGlobalColor(c) || c : '')

const MEDIA = { desktop: '(min-width: 1024px)', tablet: '(min-width: 768px) and (max-width: 1023px)', mobile: '(max-width: 767px)' }
// Padding per screen size ({ desktop: { top, right, bottom, left }, … }): a side left empty on a smaller
// screen keeps the bigger screen's. left / right are the start / end sides, so they flip in Hebrew.
function paddingRules(value, selector) {
  const r = asResponsive(value)
  const last = {}
  const out = []
  const PROP = { top: 'padding-top', bottom: 'padding-bottom', left: 'padding-inline-start', right: 'padding-inline-end' }
  for (const device of DEVICES) {
    const box = r[device] && typeof r[device] === 'object' ? r[device] : {}
    const decl = []
    for (const side of ['top', 'right', 'bottom', 'left']) {
      let v = toCssLength(box[side])
      if (v === null || v === undefined || v === '') v = last[side]
      if (v === null || v === undefined || v === '' || !LENGTH_RE.test(v)) continue
      last[side] = v
      decl.push(`${PROP[side]}: ${v} !important`)
    }
    // A list item keeps Quasar's 48px height otherwise.
    if (decl.length) out.push(`@media ${MEDIA[device]} { ${selector} { ${decl.join('; ')}; min-height: 0 !important; } }`)
  }
  return out
}

// The standard phone drawer's links (Style → Drawer Links), scoped to that drawer.
const drawerScope = computed(() => `hmd-${String(source.value.id || props.blockId || 'menu').replace(/[^\w-]/g, '')}`)
function drawerLinkCss(sd, scopeClass) {
  const s = `.${scopeClass}`
  const links = `${s} .mobile-drawer-list .q-item`
  const current = `${s} .mobile-drawer-list .q-item.q-router-link--exact-active`
  const rules = []
  const c = (k) => colorValue(sd[k])
  if (c('drawer_link_bg')) rules.push(`${links} { background: ${c('drawer_link_bg')} !important; }`)
  if (c('drawer_active_color')) rules.push(`${current} { color: ${c('drawer_active_color')} !important; }`)
  if (c('drawer_active_bg')) rules.push(`${current} { background: ${c('drawer_active_bg')} !important; }`)
  const radius = toCssLength(sd.drawer_link_radius)
  if (radius && LENGTH_RE.test(radius)) rules.push(`${links} { border-radius: ${radius} !important; }`)
  rules.push(...paddingRules(sd.drawer_link_padding, links))
  return rules.join('\n')
}

const css = computed(() => {
  const s = `.${scope.value}`
  const rules = []

  const shown = Object.keys(LAYOUT_CLASS).filter((l) => DEVICES.some((device) => layouts.value[device] === l))
  if (shown.length > 1) {
    for (const device of DEVICES) {
      const hidden = shown.filter((l) => l !== layouts.value[device]).map((l) => `${s} ${LAYOUT_CLASS[l]}`)
      if (hidden.length) rules.push(`@media ${DEVICE_MEDIA[device]} { ${hidden.join(', ')} { display: none !important; } }`)
    }
  }

  // Space Between Links: per screen size (a smaller screen without its own value keeps the bigger one's).
  const gaps = asResponsive(d.value.gap)
  const GAP_MEDIA = { desktop: '', tablet: '(max-width: 1023px)', mobile: '(max-width: 767px)' }
  for (const device of ['desktop', 'tablet', 'mobile']) {
    const g = toCssLength(gaps[device])
    if (!g || !LENGTH_RE.test(g)) continue
    const rule = `${s} .nav-top, ${s} .menu-vertical { gap: ${g}; }`
    rules.push(GAP_MEDIA[device] ? `@media ${GAP_MEDIA[device]} { ${rule} }` : rule)
  }

  // Alignment: per screen size too.
  const aligns = asResponsive(d.value.alignment)
  for (const device of DEVICES) {
    if (!aligns[device]) continue
    const justify = alignToFlex(aligns[device])
    const text = alignToText(aligns[device])
    const decl = []
    if (justify) decl.push(`${s} .nav-top { justify-content: ${justify}; }`)
    if (text) decl.push(`${s} .menu-vertical { text-align: ${text}; }`, `${s} .menu-v-item { text-align: ${text}; }`)
    if (decl.length) rules.push(`@media ${DEVICE_MEDIA[device]} { ${decl.join(' ')} }`)
  }

  // Style → Menu Links: font, weight, letter case, and size / line height / spacing per screen size.
  const links = `${s} .nav-link, ${s} .menu-v-link, ${s} .menu-folding .q-item`
  const linkFont = brandFontVar(d.value.link_font, 'text')
  const own = []
  if (linkFont) own.push(`font-family: ${linkFont}`)
  if (/^[1-9]00$/.test(String(d.value.link_weight ?? ''))) own.push(`font-weight: ${d.value.link_weight}`)
  if (['uppercase', 'lowercase', 'capitalize'].includes(d.value.link_case)) own.push(`text-transform: ${d.value.link_case}`)
  if (own.length) rules.push(`${links} { ${own.map((x) => `${x} !important`).join('; ')}; }`)
  const sized = { size: asResponsive(d.value.link_size), lh: asResponsive(d.value.link_line_height), ls: asResponsive(d.value.link_spacing) }
  for (const device of ['desktop', 'tablet', 'mobile']) {
    const decl = []
    const size = toCssLength(sized.size[device])
    const lh = sized.lh[device] === '' || sized.lh[device] == null ? '' : String(sized.lh[device]).trim()
    const ls = toCssLength(sized.ls[device])
    if (size && LENGTH_RE.test(size)) decl.push(`font-size: ${size} !important`)
    if (lh && LENGTH_RE.test(lh)) decl.push(`line-height: ${lh} !important`)
    if (ls && LENGTH_RE.test(ls)) decl.push(`letter-spacing: ${ls} !important`)
    if (decl.length) rules.push(`@media ${MEDIA[device]} { ${links} { ${decl.join('; ')}; } }`)
  }

  if (d.value.link_color) {
    const c = colorValue(d.value.link_color)
    if (c) rules.push(`${s} .nav-link, ${s} .menu-v-link, ${s} .menu-folding .q-item { color: ${c} !important; }`)
  }

  if (d.value.link_hover_color) {
    const c = colorValue(d.value.link_hover_color)
    if (c) rules.push(`${s} .nav-link:hover, ${s} .menu-v-link:hover, ${s} .menu-folding .q-item:hover { color: ${c} !important; }`)
  }

  // Style → Links: each link's padding, background and corners (a whole row in the vertical and folding lists).
  if (d.value.link_bg) {
    const c = colorValue(d.value.link_bg)
    if (c) rules.push(`${links} { background: ${c} !important; }`)
  }
  if (d.value.link_hover_bg) {
    const c = colorValue(d.value.link_hover_bg)
    if (c) rules.push(`${s} .nav-link:hover, ${s} .menu-v-link:hover, ${s} .menu-folding .q-item:hover { background: ${c} !important; }`)
  }
  const radius = toCssLength(d.value.link_radius)
  if (radius && LENGTH_RE.test(radius)) rules.push(`${links} { border-radius: ${radius} !important; }`)
  rules.push(...paddingRules(d.value.link_padding, links))

  // The link of the page the visitor is on (also in the folding list, where the drawer's own look applied before).
  const current = `${s} .nav-link.router-link-exact-active, ${s} .menu-v-link.router-link-exact-active, ${s} .menu-folding .q-item.q-router-link--exact-active`
  // In a drawer, app.css gives the current link a dark row (secondary) with light text (primary). A widget that
  // sets only the current link's colour (the starter's folding menu: secondary) or only the links' colour got
  // dark text on that dark row (run 5, 2026-12-01: an "empty" dark button). Then: no row, or the row's own text.
  const inDrawer = current.split(', ').map((x) => `.q-drawer ${x}`).join(', ')
  const activeColor = d.value.active_link_color ? colorValue(d.value.active_link_color) : ''
  const activeBg = d.value.active_link_bg ? colorValue(d.value.active_link_bg) : ''
  if (activeColor) {
    rules.push(`${current} { color: ${activeColor} !important; }`)
    if (!activeBg) rules.push(`${inDrawer} { background: ${(d.value.link_bg && colorValue(d.value.link_bg)) || 'transparent'} !important; }`)
  } else if (d.value.link_color && !activeBg) {
    rules.push(`${inDrawer} { color: var(--q-primary) !important; }`)
  }
  if (activeBg) rules.push(`${current} { background: ${activeBg} !important; }`)

  if (d.value.dropdown_bg_color) {
    const c = colorValue(d.value.dropdown_bg_color)
    if (c) rules.push(`${s} .nav-sub { background: ${c} !important; }`)
  }

  if (breakpoint.value !== null && mobileMenuEnabled.value) {
    rules.push(`
  ${s} .hm-desktop { display: none; }
  @media (min-width: ${toCssLength(breakpoint.value)}) {
    ${s} .hm-desktop { display: flex; }
    ${s} .hm-toggle { display: none; }
  }`)
  }

  return rules.join('\n')
})
</script>

<template>
  <div :class="scope" class="menu-widget-wrap" role="navigation" :aria-label="t('Menu')">
    <component :is="'style'" v-if="css">{{ css }}</component>
    <!-- Vertical Layout (Lists, Footers, Sidebars) -->
    <ul v-if="showsVertical && Array.isArray(menuItems) && menuItems.length" class="menu-vertical" role="list">
      <li v-for="(item, i) in menuItems" :key="item.id || i" class="menu-v-item" :style="{ '--mi': i }">
        <a
          v-if="item.external"
          :href="item.url"
          :target="item.new_tab ? '_blank' : null"
          :rel="item.new_tab ? 'noopener' : null"
          class="menu-v-link no-decoration"
        >{{ keepHyphen(item.label) }}</a>
        <router-link
          v-else
          :to="item.url"
          class="menu-v-link no-decoration"
          :exact-active-class="spy.activeClass(item.url)"
          :target="item.new_tab ? '_blank' : null"
        >
          {{ keepHyphen(item.label) }}
        </router-link>

        <ul v-if="item.children && item.children.length" class="menu-v-sub" role="list">
          <li v-for="(sub, j) in item.children" :key="sub.id || j" class="menu-v-item">
            <a
              v-if="sub.external"
              :href="sub.url"
              :target="sub.new_tab ? '_blank' : null"
              :rel="sub.new_tab ? 'noopener' : null"
              class="menu-v-link no-decoration"
            >{{ keepHyphen(sub.label) }}</a>
            <router-link
              v-else
              :to="sub.url"
              class="menu-v-link no-decoration"
              :exact-active-class="spy.activeClass(sub.url)"
              :target="sub.new_tab ? '_blank' : null"
            >
              {{ keepHyphen(sub.label) }}
            </router-link>
          </li>
        </ul>
      </li>
    </ul>

    <!-- Folding list (a drawer built from blocks, side columns): sub-items open on tap. -->
    <q-list v-if="showsFolding && Array.isArray(menuItems) && menuItems.length" class="menu-folding">
      <MobileNavItems :items="menuItems" @navigate="closeDrawer?.()" />
    </q-list>

    <!-- Horizontal Navbar Layout (Dropdowns, Top Bars, Header) -->
    <div v-if="showsHorizontal && Array.isArray(menuItems)" class="hm-horizontal">
      <!-- Quasar's q-toolbar classes on a plain div: its role="toolbar" made NVDA stop its reading keys inside the menu. -->
      <div class="q-toolbar row no-wrap items-center hm-desktop flex justify-between">
        <div class="flex nav-items-el">
          <!-- Desktop Navigation -->
          <q-toolbar-title class="nav-bar">
            <NavMenu v-if="menuItems.length" :items="menuItems" />
          </q-toolbar-title>
        </div>
      </div>
      <div v-if="mobileMenuEnabled" ref="toggleEl" class="hm-toggle">
        <WidgetButton :d="d" :icons="menuIcons" :default-icon="menuIcons.menu" :aria-label="t('Open menu')" :expanded="drawer.isOpen()" action="menu" @click="drawer.toggle()" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.menu-widget-wrap {
  width: 100%;
}
/* Only a hook for the per-screen layout: it adds no box of its own. */
.hm-horizontal {
  display: contents;
}
.menu-vertical {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.menu-v-item {
  position: relative;
}
/* A whole row: a background or padding fills the line, not only the text. */
.menu-v-link {
  display: block;
  color: inherit;
  transition: color 0.15s ease;
}
.menu-v-sub {
  list-style: none;
  margin: 8px 0 0 16px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>