<template>
  <q-dialog
      v-if="current"
      v-model="shown"
      class="qwoo-popup"
      :class="`qwoo-popup--${pos}`"
      :style="rootVars"
      :position="qPosition"
      :maximized="!!s.full_screen"
      :seamless="s.backdrop === 'none'"
      :no-backdrop-dismiss="s.close_outside === false"
      :no-esc-dismiss="s.close_esc === false && s.show_close !== false"
      :no-focus="s.backdrop === 'none'"
      :no-refocus="s.backdrop === 'none'"
      :aria-label="current.name || undefined"
      :transition-show="transition.show"
      :transition-hide="transition.hide"
      :transition-duration="s.animation === 'none' ? 0 : 300"
      @hide="onHide"
      @before-hide="setInert(false)"
  >
    <div ref="cardEl" class="qwoo-popup__card" :class="widthClasses" :style="cardVars" @click.capture="onCardClick">
      <q-btn
          v-if="s.show_close !== false"
          v-close-popup
          flat
          round
          dense
          class="qwoo-popup__close"
          :style="closeStyle"
          :icon="matClose"
          :aria-label="t('Close')"
      />
      <SectionRenderer :sections="current.sections || []" page="popup" />
    </div>
  </q-dialog>
</template>

<script setup>
/**
 * The store's popups (Store builder → Popups): loads /config/popups.json in
 * the browser, arms the triggers of the popups allowed on this page
 * (utils/popups.js: who, where, how often, dates), and opens at most one by
 * itself per page view. Links with "#popup:{id}" open one whatever its rules
 * (clicks are caught before the router; an address with the hash opens it
 * too). In the Store builder's live preview, the popup being edited opens.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { matClose } from '@quasar/extras/material-icons'
import SectionRenderer from 'components/sections/SectionRenderer.vue'
import { isEditorMode, loadPageConfig, subscribeToLiveConfig } from 'src/utils/config-loader.js'
import { chromeTarget } from 'src/utils/layouts.js'
import { checkSession, useAccount } from 'src/composables/useAccount.js'
import { asResponsive, toCssLength } from 'src/composables/useSectionStyle.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { countView, hostGone, hostReady, markShown, matchesInterestAudience, mayOpenBySelf, popupIdOf } from 'src/utils/popups.js'
import { getInterestedCategoryIds } from 'src/utils/recently-viewed.js'
import { overlayOpen } from 'src/utils/focus-trap.js'
import { audienceReady, inAudience, sendPersonalizationEvent } from 'src/utils/personalization.js'
import { useI18n } from 'src/i18n/index.js'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { signedIn } = useAccount()

const popups = ref([])
const interestCategories = ref([])
const current = ref(null)
const shown = ref(false)
let previewId = ''

const s = computed(() => current.value?.settings || {})
const pos = computed(() => (['top', 'bottom', 'left', 'right'].includes(s.value.position) ? s.value.position : 'center'))
const qPosition = computed(() => (pos.value === 'center' ? 'standard' : pos.value))
const transition = computed(() => {
  const a = s.value.animation || 'auto'
  if (a === 'fade' || a === 'none') return { show: 'fade', hide: 'fade' }
  if (a === 'scale') return { show: 'scale', hide: 'scale' }
  const slide = { center: ['slide-up', 'slide-down'], top: ['slide-down', 'slide-up'], bottom: ['slide-up', 'slide-down'], left: ['slide-right', 'slide-left'], right: ['slide-left', 'slide-right'] }[pos.value]
  if (a === 'slide' || pos.value !== 'center') return { show: slide[0], hide: slide[1] }
  return { show: 'scale', hide: 'scale' }
})
const rootVars = computed(() => {
  const c = resolveGlobalColor(s.value.backdrop_color)
  return c ? { '--qp-backdrop': c } : {}
})
const widthClasses = computed(() => {
  const w = asResponsive(s.value.width)
  const maxw = asResponsive(s.value.max_width)
  // One class per field when any screen has a value; the media rules below fall back phone → tablet → desktop.
  return { 'qp-w': !!(w.desktop || w.tablet || w.mobile), 'qp-maxw': !!(maxw.desktop || maxw.tablet || maxw.mobile) }
})
const cardVars = computed(() => {
  const v = {}
  const w = asResponsive(s.value.width)
  const maxw = asResponsive(s.value.max_width)
  for (const [device, suffix] of [['desktop', ''], ['tablet', '-t'], ['mobile', '-m']]) {
    const len = toCssLength(w[device])
    if (len) v[`--qp-w${suffix}`] = len
  }
  for (const [device, suffix] of [['desktop', ''], ['tablet', '-t'], ['mobile', '-m']]) {
    const len = toCssLength(maxw[device])
    if (len) v[`--qp-maxw${suffix}`] = len
  }
  if (s.value.radius) v['--qp-radius'] = toCssLength(s.value.radius)
  const bg = resolveGlobalColor(s.value.bg)
  if (bg) v['--qp-bg'] = bg
  return v
})
const closeStyle = computed(() => {
  const c = resolveGlobalColor(s.value.close_color)
  return c ? { color: c } : {}
})

async function open(popup) {
  if (!popup) return
  // Marketing → Audiences: "People in an audience" / "Everyone except an audience".
  const aud = popup.settings?.audience
  if (!previewId && (aud === 'saved' || aud === 'not_saved')) {
    await audienceReady()
    const member = inAudience(String(popup.settings?.audience_id || ''))
    if (aud === 'saved' ? !member : member) return
  }
  if (!previewId && popup.settings?.audience === 'interest') {
    interestCategories.value = await getInterestedCategoryIds()
    if (!matchesInterestAudience(popup, interestCategories.value)) return
  }
  current.value = popup
  shown.value = true
  clicked = false
  markShown(popup.id)
  if (!previewId) sendPersonalizationEvent('seen', { popup_id: popup.id, ...(aud === 'saved' ? { audience_id: popup.settings.audience_id } : {}) })
}
// A link or button in the popup (not Close): the popup's "Clicked" number (Marketing → Audiences).
let clicked = false
function onCardClick(e) {
  if (clicked || previewId || !current.value) return
  const el = e.target?.closest?.('a, button')
  if (!el || el.classList.contains('qwoo-popup__close')) return
  clicked = true
  sendPersonalizationEvent('click', { popup_id: current.value.id }, true)
}
function openById(id) {
  open(popups.value.find((p) => p.id === id))
}
function close() {
  shown.value = false
}

/*
 * Screen readers (owner, 2026-12-13): Quasar's dialog is the role="dialog" (aria-modal with a backdrop), focuses the
 * popup itself (no ring) and gives focus back on close. Here: its name is the popup's first heading (else the
 * popup's name), and the page behind a popup with a backdrop is inert (not read, not reachable). A popup with no
 * backdrop doesn't cover the page: it takes no focus and leaves the page as it is. With no Close button, Escape
 * always closes it (a keyboard needs a way out).
 */
const cardEl = ref(null)
let inertOn = false
function setInert(on) {
  if (typeof document === 'undefined') return
  const app = document.getElementById('q-app')
  if (!app || on === inertOn) return
  inertOn = on
  if (on) app.setAttribute('inert', '')
  else app.removeAttribute('inert')
}
watch(shown, async (on) => {
  if (!on) return setInert(false)
  await nextTick()
  const card = cardEl.value
  const box = card?.closest('[role="dialog"]')
  if (!box) return
  const h = card.querySelector('h1, h2, h3, h4, h5, h6')
  if (h && h.textContent.trim()) {
    if (!h.id) h.id = `qp-popup-title-${current.value?.id || 'x'}`
    box.setAttribute('aria-labelledby', h.id)
    box.removeAttribute('aria-label')
  }
  if (s.value.backdrop !== 'none' && !isEditorMode()) setInert(true)
})
onBeforeUnmount(() => setInert(false))
function onHide() {
  if (previewId) return
  current.value = null
}
// Blocks inside a popup can close it (a Sign In Form after signing in).
provide('qwooPopup', { close })

/* ---- Opening by itself: one per page view ---- */
let armed = []
let openedBySelf = false
let waiting = null
function disarm() {
  for (const off of armed) off()
  armed = []
}
function fire(popup) {
  if (openedBySelf || shown.value) return
  // A drawer, panel or dialog is open (the cart drawer, the menu, another popup): wait until it closes,
  // then open after a short pause, so a popup never lands on top of something the shopper is using.
  if (overlayOpen()) {
    if (waiting) return
    waiting = setInterval(() => {
      if (overlayOpen()) return
      clearInterval(waiting)
      waiting = null
      setTimeout(() => fire(popup), 1200)
    }, 500)
    armed.push(() => { if (waiting) { clearInterval(waiting); waiting = null } })
    return
  }
  openedBySelf = true
  disarm()
  open(popup)
}
async function arm() {
  disarm()
  openedBySelf = false
  if (previewId || !popups.value.length) return
  const views = countView()
  await checkSession() // "Show To" needs to know who this is
  if (popups.value.some((popup) => popup.settings?.audience === 'interest')) {
    interestCategories.value = await getInterestedCategoryIds()
  } else {
    interestCategories.value = []
  }
  if (popups.value.some((popup) => ['saved', 'not_saved'].includes(popup.settings?.audience))) await audienceReady()
  const ctx = { where: chromeTarget(route), signedIn: signedIn.value, views, interestCategories: interestCategories.value, inAudience }
  for (const popup of popups.value) {
    if (!mayOpenBySelf(popup, ctx)) continue
    const st = popup.settings
    if (st.trigger === 'load' || st.trigger === 'pages') {
      const timer = setTimeout(() => fire(popup), 800)
      armed.push(() => clearTimeout(timer))
    } else if (st.trigger === 'delay') {
      const timer = setTimeout(() => fire(popup), (Number(st.delay) || 5) * 1000)
      armed.push(() => clearTimeout(timer))
    } else if (st.trigger === 'scroll') {
      const want = Number(st.scroll) || 50
      const onScroll = () => {
        const room = document.documentElement.scrollHeight - window.innerHeight
        if (room <= 0 || (window.scrollY / room) * 100 >= want) fire(popup)
      }
      window.addEventListener('scroll', onScroll, { passive: true })
      armed.push(() => window.removeEventListener('scroll', onScroll))
    } else if (st.trigger === 'exit') {
      const onOut = (e) => { if (!e.relatedTarget && e.clientY <= 0) fire(popup) }
      document.addEventListener('mouseout', onOut)
      armed.push(() => document.removeEventListener('mouseout', onOut))
    }
  }
}

/* ---- Links: "#popup:{id}" ---- */
function onClick(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  const a = e.target?.closest?.('a[href*="#popup:"]')
  const id = a ? popupIdOf(a.getAttribute('href')) : ''
  if (!id || !popups.value.some((p) => p.id === id)) return
  // Before the router's own link handling (capture phase), so the address stays as it is.
  e.preventDefault()
  e.stopPropagation()
  openById(id)
}
function onOpenEvent(e) {
  openById(e.detail?.id)
}
function openFromHash() {
  const id = popupIdOf(route.hash)
  if (!id || !popups.value.some((p) => p.id === id)) return
  openById(id)
  router.replace({ path: route.path, query: route.query, hash: '' })
}

watch(() => route.path, () => {
  // A link inside a popup that goes to another page closes it.
  if (shown.value && !previewId) close()
  arm()
})
watch(() => route.hash, openFromHash)

let unsubscribe = () => {}
onMounted(async () => {
  document.addEventListener('click', onClick, true)
  window.addEventListener('qwoo:popup', onOpenEvent)
  unsubscribe = subscribeToLiveConfig('popups', (data) => {
    popups.value = Array.isArray(data?.popups) ? data.popups : []
    // The live preview: the popup being edited stays open.
    previewId = isEditorMode() ? String(data?.preview_popup || '') : ''
    if (previewId) {
      const p = popups.value.find((x) => x.id === previewId)
      if (p) { current.value = p; shown.value = true }
    } else if (isEditorMode()) {
      close()
    }
  })
  if (!isEditorMode()) {
    const config = await loadPageConfig('popups', false).catch(() => null)
    popups.value = Array.isArray(config?.popups) ? config.popups : []
    await arm()
    // A "#popup:" link tapped before this host was ready (popups.js catchEarlyPopupLinks).
    const early = hostReady()
    if (early) openById(early)
    openFromHash()
  }
})
onBeforeUnmount(() => {
  hostGone()
  document.removeEventListener('click', onClick, true)
  window.removeEventListener('qwoo:popup', onOpenEvent)
  unsubscribe()
  disarm()
})
</script>

<style>
/* The page behind an open popup doesn't scroll. Quasar locks it by adding
   q-document--prevent-scroll to <html> and moving <body> up by the scroll
   (style.top); its own `body { position: fixed }` rule is missing from the
   build. Only while a popup is open: the drawers keep their behaviour. */
html.q-document--prevent-scroll:has(.qwoo-popup) { overscroll-behavior: none; }
html.q-document--prevent-scroll:has(.qwoo-popup) body { position: fixed !important; width: 100%; }
.qwoo-popup .q-dialog__backdrop { background: var(--qp-backdrop, rgba(0, 0, 0, .45)); }
/* Quasar's `.q-dialog__inner > div { pointer-events: all }` is missing from the
   build, so the card inherited `no-pointer-events` and every click inside it
   reached the backdrop (closing the popup). */
.qwoo-popup__card {
  pointer-events: all;
  position: relative;
  width: var(--qp-w-now, 560px);
  max-width: var(--qp-maxw-now, 100%);
  /* No background of its own: the page background (--q-primary), like the page around it. --q-bg is white on
     dark stores that set none (gchlim run 3: a white sign-in popup with pink fields on a black store). */
  background: var(--qp-bg, var(--q-primary, var(--q-bg, #fff)));
  border-radius: var(--qp-radius, 16px);
  box-shadow: 0 24px 60px rgba(0, 0, 0, .25);
  overflow: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  /* Quasar's `.q-dialog__inner--minimized > div { max-height }` is missing from the build too:
     a popup taller than a phone ran off the screen and couldn't scroll (the page is locked). */
  max-height: calc(100vh - 32px);
  max-height: calc(100dvh - 32px);
}
.qwoo-popup--top .qwoo-popup__card,
.qwoo-popup--bottom .qwoo-popup__card { width: var(--qp-w-now, 100vw); max-height: 100vh; max-height: 100dvh; }
.qwoo-popup--left .qwoo-popup__card,
.qwoo-popup--right .qwoo-popup__card { width: var(--qp-w-now, 380px); height: 100vh; max-height: 100vh; height: 100dvh; max-height: 100dvh; }
.q-dialog__inner--maximized > .qwoo-popup__card { width: 100vw; height: 100vh; max-height: 100vh; height: 100dvh; max-height: 100dvh; border-radius: 0; }
.qwoo-popup__close {
  position: absolute;
  top: 8px;
  inset-inline-end: 8px;
  z-index: 2;
}
/* The dialog library holds every popup at 560px on computers. A Max Width the owner set wins over it. */
.q-dialog__inner--minimized > .qwoo-popup__card.qp-maxw { max-width: var(--qp-maxw-now, 100%); }
/* A screen with no value of its own takes the bigger screen's; with none at all the
   variable is invalid and the card's own fallback (560px / 100%) applies. */
@media (min-width: 1024px) {
  .qp-w { --qp-w-now: var(--qp-w); }
  .qp-maxw { --qp-maxw-now: var(--qp-maxw); }
}
@media (min-width: 768px) and (max-width: 1023px) {
  .qp-w { --qp-w-now: var(--qp-w-t, var(--qp-w)); }
  .qp-maxw { --qp-maxw-now: var(--qp-maxw-t, var(--qp-maxw)); }
}
@media (max-width: 767px) {
  .qp-w { --qp-w-now: var(--qp-w-m, var(--qp-w-t, var(--qp-w))); }
  .qp-maxw { --qp-maxw-now: var(--qp-maxw-m, var(--qp-maxw-t, var(--qp-maxw))); }
}
</style>
