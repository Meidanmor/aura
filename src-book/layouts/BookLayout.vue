<template>
  <q-layout view="hHh lpR fFf" :style="{ '--bk-hs': headScale }">
    <!-- Keyboard: the first Tab offers to jump past the header (WCAG 2.4.1). -->
    <a class="skip-link" href="#main-content" @click.prevent="skipToMain">{{ t('Skip to content') }}</a>
    <!-- No site header or footer (owner test round 1): a booking site is its page; the owner builds the top of
         it from the page's own sections. Older versions' header / footer configs are left unread. -->
    <!-- The drawers the page's Menu widgets asked for (src/composables/useDrawers.js): browser only. -->
    <template v-if="uiHydrated">
      <q-drawer
          v-for="dr in menuDrawers"
          :key="dr.key"
          :ref="(c) => setDrawerRef(dr.key, c)"
          :model-value="drawers.state.open === dr.key"
          :side="qSide(dr.key)"
          overlay
          behavior="mobile"
          no-swipe-open
          :width="widthOf(dr)"
          :class="['widget-drawer', `widget-drawer--${dr.kind}`, dr.scope || '', { 'widget-drawer--blocks': !!dr.sections, 'widget-drawer--pad': !!dr.look?.pad }]"
          :style="{ background: dr.bg || undefined, '--dr-bg': dr.bg || undefined, color: dr.color || undefined, ...(dr.look?.pad || {}) }"
          @update:model-value="(v) => (v ? drawers.open(dr.key) : drawers.close(dr.key))"
      >
        <component :is="'style'" v-if="!dr.sections && dr.css">{{ dr.css }}</component>
        <DrawerSections
            v-if="dr.sections"
            :entry="dr"
            :supported="false"
            permission="default"
            @close="drawers.close()"
        />
        <MobileNavDrawer
            v-else
            :menu="Array.isArray(dr.items) ? dr.items : null"
            :title="dr.title"
            :show-languages="dr.showLanguages !== false"
            :show-notifications="false"
            :supported="false"
            permission="default"
            :is-super-admin="false"
            @close="drawers.close()"
        />
      </q-drawer>
    </template>

    <!-- Returning customers: their bookings from the top of the home page (prototype bookings-proto-v2). -->
    <router-link v-if="isHome && !previewFrame" class="bk-toplink" to="/my-bookings">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" /></svg>{{ t('My bookings') }}
    </router-link>
    <q-page-container style="padding-top: 0">
      <main id="main-content" tabindex="-1" :data-clarity-mask="privatePage ? 'True' : null">
        <router-view />
      </main>
    </q-page-container>

    <!-- The built-in bottom line: home, My bookings, the accessibility statement (returning customers and the
         installed app find their bookings here). -->
    <footer class="bk-mylink">
      <nav :aria-label="t('Booking site')">
        <router-link v-if="route.path !== '/'" to="/">{{ siteName || t('Home') }}</router-link>
        <router-link v-if="!route.path.endsWith('/my-bookings')" to="/my-bookings">{{ t('My bookings') }}</router-link>
        <router-link to="/accessibility-statement">{{ t('Accessibility statement') }}</router-link>
      </nav>
      <small>© {{ year }}{{ siteName ? ' ' + siteName : '' }}</small>
    </footer>

    <SeoWait />

    <!-- The business's WhatsApp / phone (its details), the accessibility tool, one layout for both. -->
    <ContactButton v-if="uiHydrated && !previewFrame" />
    <A11yButton v-if="uiHydrated" />
    <FloatingDock v-if="uiHydrated" />
    <!-- Add the business to the home screen (when its app settings allow installs). -->
    <InstallHost v-if="uiHydrated && !previewFrame" />
    <!-- Phase 4: after a booking, alerts on this phone (or adding the app first on an iPhone). -->
    <BkAfterBook v-if="uiHydrated && !previewFrame" />
  </q-layout>
</template>

<script setup>
/**
 * Openly Bookings: the page frame of a business's booking site (header, menu drawers, page, footer,
 * floating buttons). The bookings build's routes use it instead of MainLayout.vue, which carries the
 * store's cart, wishlist, account, push and tracking set-up that a booking site doesn't have. The
 * header, footer and branding are the business's published configs (the platform's version, read
 * per business by src-ssr/book/site-content.js), drawn by the store's own components.
 */
import { computed, nextTick, onMounted, onUnmounted, provide, ref, useSSRContext, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useRoute, useRouter } from 'vue-router'
import { trapFocus, installRadioKeys } from 'src/utils/focus-trap.js'
import { playDrawer } from 'src/utils/entrance.js'
import { isEditorMode, isRevealPreview, loadPageConfig, subscribeToLiveConfig } from 'src/utils/config-loader.js'
import { resolveHeroImageSrc } from 'src/utils/resolve-hero-image.js'
import { provideDrawers, provideWidgetFinder } from 'src/composables/useDrawers.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { chromeTarget, pickChrome } from 'src/utils/layouts.js'
import { setPageMotion } from 'src/utils/page-motion.js'
import { onColor, ON_COLORS } from 'src/utils/on-color.js'
import { setCssVar } from 'quasar'

// Branding → global_colors keys and their Quasar variables (as render.js siteHead writes them).
const BRAND_VARS = { primary: 'primary', secondary: 'secondary', accent: 'accent', bg: 'bg', dark: 'dark', darkPage: 'dark-page', positive: 'positive', negative: 'negative', info: 'info', warning: 'warning', text: 'text' }
import { initLoadingBar } from 'src/composables/useLoadingBar.js'
import { getApiOrigin } from 'src/utils/server/get-api-origin.js'
import { useI18n } from 'src/i18n/index.js'
import { storeName } from 'src/utils/site-info.js'
import MobileNavDrawer from 'src/components/app/MobileNavDrawer.vue'
import DrawerSections from 'src/components/app/DrawerSections.vue'
import A11yButton from 'src/components/app/A11yButton.vue'
import FloatingDock from 'src/components/app/FloatingDock.vue'
import ContactButton from 'src/components/app/ContactButton.vue'
import InstallHost from 'src/components/app/InstallHost.vue'
import BkAfterBook from '../components/BkAfterBook.vue'
import SeoWait from 'src/components/app/SeoWait.js'

defineOptions({
  async preFetch ({ ssrContext }) {
    const origin = getApiOrigin(ssrContext) || ''
    const [brand, header, footer] = await Promise.all(['branding', 'header', 'footer'].map((page) => loadPageConfig(page, false, origin)))
    if (brand) brand.logo = await resolveHeroImageSrc(brand.logo, 'branding', origin, brand.logo_path)
    if (ssrContext) {
      ssrContext.brandConfig = brand
      ssrContext.headerConfig = header
      ssrContext.footerConfig = footer
    } else {
      window.__BRAND_CONFIG__ = brand
      window.__HEADER_CONFIG__ = header
      window.__FOOTER_CONFIG__ = footer
    }
  },
})

const { t } = useI18n()
const $q = useQuasar()
const route = useRoute()
const router = useRouter()

const fromPage = (name) => (process.env.CLIENT && window[name] ? window[name] : null)
const brandSettings = ref(fromPage('__BRAND_CONFIG__'))
// Narrow display fonts (the bold look's Karantina) read small at the same size: the booking page blocks' titles
// grow by this much (--bk-hs), like the prototype's 34px service names in Karantina next to 18px in the others.
const NARROW_HEADINGS = { Karantina: 1.6, 'Bebas Neue': 1.35, Anton: 1.2, Oswald: 1.12, 'Big Shoulders Display': 1.4, 'Fjalla One': 1.1 }
const headScale = computed(() => String(NARROW_HEADINGS[String(brandSettings.value?.fonts?.headings || '').trim()] || 1))
const headerSettings = ref(fromPage('__HEADER_CONFIG__'))
const footerSettings = ref(fromPage('__FOOTER_CONFIG__'))
if (process.env.SERVER) {
  const ssr = useSSRContext()
  brandSettings.value = ssr?.brandConfig || null
  headerSettings.value = ssr?.headerConfig || null
  footerSettings.value = ssr?.footerConfig || null
  // Which page this is (the same as MainLayout: header / footer templates read it).
  if (ssr) ssr.codeWhere = chromeTarget(route)
}

provide('siteMenus', computed(() => headerSettings.value?.menus || footerSettings.value?.menus || {}))
provide('brandSettings', brandSettings)
provide('headerMenu', computed(() => headerSettings.value?.menu || []))
// The Push Notifications block: no customer push yet (phase 4), so it stays hidden.
provide('pushOffer', { keyReady: ref(false), supported: ref(false), permission: ref('default'), subscribe: async () => {} })

const shownHeader = computed(() => pickChrome(headerSettings.value, route))
const shownFooter = computed(() => pickChrome(footerSettings.value, route))
const siteName = storeName()
const year = new Date().getFullYear()
const isHome = computed(() => String(route.name || '').startsWith('home'))

const PRIVATE_PAGE = /(^|\/)(booking|my-bookings)(\/|$)/
const privatePage = computed(() => PRIVATE_PAGE.test(route.path))

/* ---------- drawers (Menu widgets) ---------- */
const drawers = provideDrawers()
provideWidgetFinder(() => [shownHeader.value?.sections, shownFooter.value?.sections])
// Only menus: a booking site has no cart or wishlist drawer.
const menuDrawers = computed(() => drawers.state.order.map((key) => ({ key, ...drawers.state.entries[key] })).filter((dr) => dr.kind === 'menu'))
provide('layoutActions', {
  openMobileMenu: () => drawers.open(drawers.firstMenu()),
  closeMobileMenu: () => drawers.close(),
  toggleCart: () => {},
  toggleWishlist: () => {},
})
const drawerRefs = {}
const setDrawerRef = (key, component) => {
  if (component) drawerRefs[key] = component
  else delete drawerRefs[key]
}
const rtl = computed(() => !!$q.lang.rtl)
const screenSide = (key) => {
  const swipe = drawers.state.entries[key]?.swipe
  if (swipe === 'left' || swipe === 'right') return swipe
  return key.startsWith('menu:') !== rtl.value ? 'left' : 'right'
}
// Quasar mirrors a drawer's side on right-to-left pages.
const qSide = (key) => {
  const side = screenSide(key)
  return rtl.value ? (side === 'left' ? 'right' : 'left') : side
}
const drawerWidth = computed(() => Math.min(400, $q.screen.width * 0.9))
function widthOf(dr) {
  const m = String(dr?.width || '').trim().match(/^(\d+(?:\.\d+)?)(px|%|vw)?$/)
  if (!m) return drawerWidth.value
  const n = Number(m[1])
  const px = m[2] === '%' || m[2] === 'vw' ? ($q.screen.width * n) / 100 : n
  return Math.round(Math.max(200, Math.min(px, $q.screen.width)))
}
// An open drawer is a dialog for the keyboard and screen readers (src/utils/focus-trap.js).
let releaseDrawer = null
watch(() => drawers.state.open, (key) => {
  releaseDrawer?.()
  releaseDrawer = null
  if (!key || isEditorMode()) return
  const dr = menuDrawers.value.find((x) => x.key === key)
  const opener = document.activeElement
  nextTick(() => {
    const aside = drawerRefs[key]?.$el?.querySelector('aside')
    playDrawer(aside)
    if (aside && drawers.state.open === key) {
      releaseDrawer = trapFocus(aside, { label: dr?.title || t('Menu'), returnTo: opener, skipFields: true, onEscape: () => drawers.close(key) })
    }
  })
})
watch(() => route.fullPath, () => drawers.close())

function skipToMain() {
  const el = document.getElementById('main-content')
  el?.focus({ preventScroll: true })
  el?.scrollIntoView({ block: 'start' })
}

/* ---------- the browser ---------- */
const previewFrame = !import.meta.env.SSR && (isRevealPreview() || isEditorMode())
const uiHydrated = ref(false)
if (process.env.CLIENT) {
  watch(() => resolveGlobalColor(brandSettings.value?.loading_bar), (c) => {
    const root = document.documentElement.style
    if (c) root.setProperty('--qwoo-loading-bar', c)
    else root.removeProperty('--qwoo-loading-bar')
  }, { immediate: true })
  watch(() => [brandSettings.value?.page_scroll, brandSettings.value?.page_animation, brandSettings.value?.page_speed], () => setPageMotion(brandSettings.value), { immediate: true })
  // The business's colours on the page itself: one build serves every business, so its stylesheets carry
  // Quasar's own defaults, which a stylesheet loaded later (in development, every one) would put back over
  // the server's <style id="qwoo-colors">. Also follows the Store builder preview's colour changes.
  watch(() => JSON.stringify(brandSettings.value?.global_colors || {}), () => {
    const colors = brandSettings.value?.global_colors || {}
    for (const [key, name] of Object.entries(BRAND_VARS)) {
      const value = typeof colors[key] === 'string' ? colors[key].trim() : ''
      if (value) setCssVar(name, value, document.documentElement)
    }
    for (const key of ON_COLORS) {
      const ink = typeof colors[key] === 'string' && onColor(colors[key])
      if (ink) setCssVar('on-' + key, ink, document.documentElement)
    }
  }, { immediate: true })
}

let unsubscribers = []
onMounted(async () => {
  installRadioKeys()
  // The Store builder's live preview (phase 2): drafts come by message; nothing happens elsewhere.
  unsubscribers.push(
    subscribeToLiveConfig('branding', (data) => { brandSettings.value = data }),
    subscribeToLiveConfig('header', (data) => { headerSettings.value = data }),
    subscribeToLiveConfig('footer', (data) => { footerSettings.value = data }),
  )
  await router.isReady()
  uiHydrated.value = true
  initLoadingBar(router)
})
onUnmounted(() => {
  releaseDrawer?.({ restore: false })
  unsubscribers.forEach((fn) => fn())
  unsubscribers = []
})
</script>


<style>
/* The page's text is the business's text colour (Branding → Text); the store build's app.css gives body the
   secondary colour, which is the action colour on a booking page (it coloured every word lime / berry). */
body { color: var(--q-text, var(--q-secondary)); }
.bk-toplink { position: absolute; z-index: 6; top: calc(14px + env(safe-area-inset-top, 0px)); inset-inline-end: 16px; display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 13px; border-radius: 999px; font-size: 13px; font-weight: 600; text-decoration: none; color: var(--q-text, inherit); background: color-mix(in srgb, var(--q-primary, #fff) 82%, transparent); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); box-shadow: 0 0 0 1px color-mix(in srgb, currentColor 10%, transparent); }
.bk-toplink svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.bk-toplink:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
@media (min-width: 1000px) { .bk-toplink { top: 20px; inset-inline-end: 28px; } }
</style>

<style scoped>
.bk-mylink { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; max-width: 1200px; margin: 0 auto; width: 100%; box-sizing: border-box; padding: 22px 16px calc(14px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid color-mix(in srgb, currentColor 10%, transparent); }
.bk-mylink nav { display: flex; flex-wrap: wrap; column-gap: 4px; margin-inline-start: -12px; }
.bk-mylink nav a:first-child { font-weight: 600; opacity: 1; }
.bk-mylink small { opacity: .65; font-size: .8em; }
.bk-mylink a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 12px; color: inherit; opacity: .8; font-size: .9em; text-decoration: underline; text-underline-offset: 3px; }
.bk-mylink a:hover, .bk-mylink a:focus-visible { opacity: 1; }
</style>
