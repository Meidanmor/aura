<template>
  <Model3dStage v-if="byHand && src" :key="src" :d="d" :src="src" :poster="poster" :alt="String(d.alt || '').trim() || p?.product?.name || t('3D model')" />
  <div
      v-else-if="src || editor"
      ref="rootEl"
      class="m3d"
      :class="[`m3d--${mode}`, `m3d-look-${lookClass}`, mode === 'travel' ? `m3d-ly-${layer}` : null, editor ? 'm3d--edit' : null, { 'm3d--ready': shown, 'm3d--closeups': closeups, 'm3d--picking': picking, 'm3d--open': openPoint >= 0 }]"
      :style="vars"
  >
    <div ref="stageEl" class="m3d-stage" :style="{ backgroundColor: (mode !== 'travel' && bgNow) || undefined }">
      <!-- Spinning the model must not pull in a drawer (MainLayout listens for swipes on window), as AppCarousel. -->
      <div ref="viewEl" class="m3d-view" :class="`m3d-lt-${lightNow}`" @pointerdown.stop>
        <!-- The still picture: the server's HTML, the right size from the start; the model takes its place once drawn. -->
        <picture v-if="poster" class="pic">
          <source v-if="posterWebp" type="image/webp" :srcset="posterWebp" :sizes="/\s\d+w/.test(posterWebp) ? POSTER_SIZES : undefined" />
          <img class="m3d-poster" :src="poster" :srcset="posterSet" :sizes="posterSet ? POSTER_SIZES : undefined" alt="" aria-hidden="true" :loading="first ? 'eager' : 'lazy'" :fetchpriority="first ? 'high' : undefined" decoding="async" draggable="false" />
        </picture>
        <!-- A model that switches on (scroll-model.js, glow): its light, drawn over it and on the words under it. -->
        <div v-if="mode === 'travel'" ref="shineEl" class="m3d-shine" aria-hidden="true"><i /><i /></div>
        <div v-if="!src && editor" class="m3d-empty">{{ emptyNote }}</div>
      </div>
      <svg class="m3d-line" aria-hidden="true" focusable="false"><line ref="lineEl" x1="0" y1="0" x2="0" y2="0" /></svg>
      <div v-if="mode === 'story' && angles.length > 1" class="m3d-dots" aria-hidden="true">
        <i v-for="(a, i) in angles" :key="i" :class="{ on: i === active }" />
      </div>
      <div ref="textsEl" class="m3d-texts" :aria-live="mode === 'turn' ? 'polite' : undefined">
        <template v-if="mode === 'story'">
          <div v-for="(a, i) in angles" :key="i" class="m3d-step" :class="{ on: i === active, 'm3d-step--arrow': look === 'arrow' && !!a.spot }" :data-i="i">
            <p v-if="a.kicker" class="m3d-kicker" v-bind="kickerText">{{ a.kicker }}</p>
            <h3 v-if="a.title" class="m3d-title" v-bind="titleText">{{ a.title }}</h3>
            <p v-if="a.body" class="m3d-body" v-bind="bodyText">{{ a.body }}</p>
          </div>
        </template>
        <div v-else-if="openPoint >= 0 && points[openPoint]" class="m3d-step on m3d-step--point" :class="{ 'm3d-step--arrow': look === 'arrow' }">
          <button type="button" class="m3d-close" :aria-label="t('Close')" @click="closePoint">×</button>
          <h3 class="m3d-title" v-bind="titleText">{{ points[openPoint].title }}</h3>
          <p v-if="points[openPoint].body" class="m3d-body" v-bind="bodyText">{{ points[openPoint].body }}</p>
          <div v-if="closeups && points.length > 1" class="m3d-nav">
            <button type="button" :aria-label="t('Previous part')" @click="stepPoint(-1)"><span aria-hidden="true">‹</span></button>
            <span dir="ltr">{{ openPoint + 1 }} / {{ points.length }}</span>
            <button type="button" :aria-label="t('Next part')" @click="stepPoint(1)"><span aria-hidden="true">›</span></button>
          </div>
        </div>
        <button v-else-if="closeups && shown" type="button" class="m3d-hint" @click="togglePoint(0)">{{ t('Tap a dot to see the part up close') }}</button>
      </div>
      <div v-if="picking" class="m3d-pick-note" role="status">{{ t('Tap the model where the point goes.') }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { t } from 'src/i18n/index.js'
import { setResponsiveVar, toCssLength } from 'src/composables/useSectionStyle.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { isEditorMode, isEditorMessage, getTrustedAdminOrigin } from 'src/utils/config-loader.js'
import { redrawScroll, watchScroll } from 'src/utils/scroll-scene.js'
import { srcsetOf, POSTER_SIZES } from 'src/utils/responsive-image.js'
import { webpSrcsetOf } from 'src/utils/webp.js'
import {
  loadModelViewer, reflectOf, whenNear, whenWanted, createModelViewer, sameOrigin, viewOf, spotOf, viewAtSpot, mixViews, setView, readView, setLight, ZOOM,
} from 'src/utils/model-viewer.js'

/**
 * Store builder → 3D Model (2026-12-07, plans/3d-sections.md; approved prototype plans/3d-sections-proto).
 * Turn and look: shoppers spin and zoom the model; points on it turn the model to them and show their text.
 * Travels through its section (2026-12-23): the stage covers its whole section and stays on screen while the section's own
 * blocks scroll by as usual; the model moves from side to side, one angle per inner section. The page is never held.
 * Scroll story: a sticky stage while the page scrolls; the camera moves between the saved angles (src/utils/scroll-scene.js
 * runs the one scroll loop), a text per angle in one of five looks. "Arrow to the part": a line from the dot on the model
 * to the text, which sits on the free side of the dot and always inside the stage (measured in screen pixels, so it is
 * the same on RTL pages); phones show the text under the model.
 * The model is <model-viewer>, loaded and made by script once the block is near the screen (src/utils/model-viewer.js).
 * In the Store builder's preview the dashboard asks for the camera ("Save this angle") or a tap on the model
 * ("Place on the model"): { type: 'model3d' } messages, answered with { type: 'model3d', ask, view | spot | error }.
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const p = inject('productPage', null)
const d = computed(() => props.data.data || {})
// "Turned by hand, with labels" is its own small part (Model3dStage.vue).
const Model3dStage = defineAsyncComponent(() => import('components/blocks/Model3dStage.vue'))
const byHand = computed(() => d.value.mode === 'hand')

const productModel = computed(() => {
  const m = p?.product?.extensions?.qwoo?.model_3d || p?.product?.model_3d
  return m && typeof m === 'object' && m.url ? m : null
})
const urlOf = (v) => (typeof v === 'string' ? v : v && typeof v === 'object' ? String(v.url || '') : '')
const src = computed(() => (d.value.source === 'file' ? urlOf(d.value.model_file) : urlOf(productModel.value)))
const poster = computed(() => urlOf(d.value.poster) || (d.value.source === 'file' ? '' : urlOf(productModel.value?.poster)))
// Its smaller sizes and WebP copies; the page's first picture when the block opens the page (src/utils/priority-image.js).
const posterPayload = computed(() => { const v = d.value.poster; return urlOf(v) && typeof v === 'object' ? v : null })
const posterSet = computed(() => srcsetOf(posterPayload.value))
const posterWebp = computed(() => webpSrcsetOf(posterPayload.value))
const priority = inject('sbPriority', null)
const first = computed(() => !!props.blockId && !!priority?.value?.blocks?.has(props.blockId))
const LOOKS = ['arrow', 'card', 'big', 'steps', 'caption']
const look = computed(() => (LOOKS.includes(d.value.text_look) ? d.value.text_look : 'arrow'))
// Turn and look shows one point's text at a time: the arrow, or else a card.
const lookClass = computed(() => (mode.value === 'story' || look.value === 'arrow' ? look.value : 'card'))
const angles = computed(() => (Array.isArray(d.value.angles) ? d.value.angles : []).map((a) => ({
  kicker: String(a?.kicker || ''), title: String(a?.title || ''), body: String(a?.body || ''),
  view: viewOf(a?.view), spot: spotOf(a?.spot), zoom: a?.zoom || '',
  bg: resolveGlobalColor(a?.bg || ''), light: a?.light || '', variant: String(a?.variant || '').trim(),
  side: ['start', 'end'].includes(a?.side) ? a.side : 'center',
  size: Math.min(250, Math.max(40, Number(a?.size) || 100)) / 100, phone: Math.min(200, Math.max(50, Number(a?.size_phone) || 100)) / 100, raise: Math.min(50, Math.max(-50, Number(a?.raise) || 0)),
})))
const points = computed(() => (Array.isArray(d.value.points) ? d.value.points : [])
  .map((pt) => ({ title: String(pt?.title || ''), body: String(pt?.body || ''), spot: spotOf(pt?.spot), view: viewOf(pt?.view) }))
  .filter((pt) => pt.title && pt.spot))
// Points with their own close-up: the camera flies to the part, arrows go on to the next one, closing shows the whole model again.
const closeups = computed(() => mode.value === 'turn' && points.value.some((pt) => pt.view))
const mode = computed(() => (['story', 'travel'].includes(d.value.mode) && angles.value.length ? d.value.mode : 'turn'))
// Moved by the scroll (a story or a travelling model), not by the shopper's hand.
const moves = computed(() => mode.value !== 'turn')
const layer = computed(() => (['behind', 'front'].includes(d.value.layer) ? d.value.layer : 'between'))
// "Its movement follows the scroll": a model with its own movement (a machine that works, a cup that fills) plays it
// with the page: scrolling down plays it on, scrolling up plays it back. Angle i lines up with i / (angles - 1) of it.
const scrub = computed(() => moves.value && !!d.value.scrub)
const PACE = { short: 0.6, normal: 0.9, long: 1.3 }
const baseBg = computed(() => resolveGlobalColor(d.value.bg || ''))
const baseLight = computed(() => (['day', 'warm', 'studio'].includes(d.value.light) ? d.value.light : 'day'))

const vars = computed(() => {
  const out = {}
  setResponsiveVar(out, '--m3-h', d.value.height || '560px', toCssLength)
  setResponsiveVar(out, '--m3-maxw', d.value.max_width, toCssLength)
  const accent = resolveGlobalColor(d.value.accent || 'global:secondary')
  if (accent) out['--m3-accent'] = accent
  const card = resolveGlobalColor(d.value.card_bg || '')
  if (card) out['--m3-card'] = card
  const r = toCssLength(d.value.radius)
  if (r) out['--m3-r'] = r
  // Travelling: the canvas is only as wide as the model can need (a screen-wide one cost most of every frame).
  if (mode.value === 'travel') out['--m3-cw'] = `${Math.round(118 * Math.max(1, ...angles.value.map((a) => a.size)))}svh`
  // Where the first angle stands, before any script runs (the same numbers as standAt below).
  if (mode.value === 'travel') {
    const a = angles.value[0]
    const mid = a.side === 'center'
    out['--m3-x0'] = mid ? '0' : a.side === 'start' ? '-21' : '21'
    out['--m3-y0'] = `${-a.raise}%`
    out['--m3-y0m'] = `${-a.raise - (mid ? 9 : 17)}%`
    out['--m3-k0'] = String(a.size)
    out['--m3-k0m'] = String(a.size * a.phone * (mid ? 0.9 : 0.74))
  }
  out['--m3-len'] = String(1 + Math.max(0, angles.value.length - 1) * (PACE[d.value.pace] || PACE.normal))
  return out
})
const kickerText = computed(() => textStyle(d.value, tsKeys('kicker')))
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('body')))
const emptyNote = computed(() => (d.value.source === 'file'
  ? t('Choose a 3D file in this block\'s settings.')
  : t('This product has no 3D model yet. Make one in Products → the product → 3D model.')))

// What the stage shows now: the same on the server and in the browser until the page is live.
const active = ref(0)
const openPoint = ref(-1)
const bgNow = ref((moves.value && angles.value[0]?.bg) || baseBg.value)
const lightNow = ref((moves.value && angles.value[0]?.light) || baseLight.value)
const ready = ref(false)
const shown = ref(false) // the model stands where the picture does and may take its place
const picking = ref(false)
const editor = ref(false)

const rootEl = ref(null)
const stageEl = ref(null)
const viewEl = ref(null)
const textsEl = ref(null)
const lineEl = ref(null)
const shineEl = ref(null)
let mv = null
let baseView = null
let gone = false
const stops = []
let calm = null
const reduced = () => { calm = calm || window.matchMedia?.('(prefers-reduced-motion: reduce)') || { matches: false }; return calm.matches }
const phone = () => window.innerWidth < 768

/* ---------------- the model ---------------- */

// A travelling model on the page itself is drawn by us (src/utils/scroll-model.js); the Store builder keeps the viewer,
// whose camera the owner turns, and so does an angle saved without a view.
let sm = null
const ours = () => mode.value === 'travel' && !editor.value && angles.value.every((a) => a.view)
let starting = false
async function startOurs() {
  if (starting) return
  starting = true
  try {
    const { createScrollModel } = await import('src/utils/scroll-model.js')
    if (gone || !viewEl.value) return
    const made = await createScrollModel(viewEl.value, src.value, {
      alt: String(d.value.alt || '').trim() || p?.product?.name || t('3D model'), reflection: !!d.value.reflection, shadow: d.value.shadow !== false,
    })
    if (gone) { made.dispose(); return }
    const first = angles.value[0]
    made.setView(first.view)
    await made.prepare(angles.value.map((a) => a.variant), [baseLight.value, ...angles.value.map((a) => a.light).filter(Boolean)])
    if (gone) { made.dispose(); return }
    sm = made
    ready.value = true
    lightApplied = false
    flow.at = -1
    measure()
    update()
    requestAnimationFrame(() => { if (!gone) shown.value = true })
  } catch (e) {
    console.warn('3D model did not start', e) // its still picture stays
  } finally { starting = false }
}
// One frame of a travelling model: the place on the way glides a little after the scroll (it hides the steps a finger's
// scroll comes in), and place, camera and movement are all drawn from it at once.
const flow = { at: -1, goal: 0, time: 0, raf: 0, lx: 0, ly: 0 }
function frame(now) {
  flow.raf = 0
  if (!sm || gone) return
  const dt = Math.min(64, Math.max(1, now - flow.time))
  flow.time = now
  const k = reduced() ? 1 : 1 - Math.exp(-dt / 70)
  flow.at = flow.at < 0 ? flow.goal : flow.at + (flow.goal - flow.at) * k
  if (Math.abs(flow.goal - flow.at) < 0.0004) flow.at = flow.goal
  flow.lx += (lean.x - flow.lx) * k
  flow.ly += (lean.y - flow.ly) * k
  const leaning = Math.abs(lean.x - flow.lx) + Math.abs(lean.y - flow.ly) > 0.002
  const playing = !scrub.value && sm.moving && !reduced()
  if (playing) sm.play(dt / 1000)
  pose(flow.at)
  sm.draw(now)
  shine()
  if (near && (playing || leaning || flow.at !== flow.goal)) flow.raf = requestAnimationFrame(frame)
}
/** A model that switches on: its glare, its pool of light, and the last stop's words, which only its light shows. */
let power = -1
function shine() {
  const g = sm.glow()
  const el = shineEl.value
  if (!g || !el || (!g.k && !power)) return
  if (g.k !== power) {
    power = g.k
    el.style.opacity = g.at.length ? power : 0 // lamps with no "glow" points light the scene only
    fadeWords()
  }
  if (!power) return
  const W = viewEl.value.offsetWidth
  const H = viewEl.value.offsetHeight
  const xs = g.at.map((p) => p[0] * W)
  const ys = g.at.map((p) => p[1] * H)
  const mid = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1)
  el.style.transform = `translate3d(${mid(xs).toFixed(1)}px,${mid(ys).toFixed(1)}px,0)`
  ;[...el.children].forEach((c, i) => { if (g.at[i]) c.style.transform = `translate3d(${(xs[i] - mid(xs)).toFixed(1)}px,${(ys[i] - mid(ys)).toFixed(1)}px,0)` })
}
function run(f) {
  flow.goal = f
  if (flow.raf) return
  const now = performance.now()
  if (now - flow.time > 60) flow.time = now - 16
  frame(now)
}

async function start() {
  if (!src.value || mv || sm) return
  if (ours()) { startOurs(); return }
  const ok = await loadModelViewer()
  if (!ok || gone || mv || !viewEl.value) return
  mv = createModelViewer(viewEl.value, {
    src: src.value,
    alt: String(d.value.alt || '').trim() || p?.product?.name || t('3D model'),
    controls: mode.value === 'turn' || editor.value,
    autoRotate: mode.value === 'turn' && !!d.value.auto_rotate && !reduced(),
    ar: !!d.value.ar,
    arLabel: t('See it in your room'),
    // Phones: with the finger, no glide (it looked like lag, and it drew the model on after the scroll had stopped).
    decay: moves.value ? (phone() ? '1' : '140') : '90',
    scrub: scrub.value,
  })
  // Close-ups: the dots zoom, and the wheel keeps scrolling the page.
  if (closeups.value) mv.setAttribute('disable-zoom', '')
  // A story is turned by the scroll: in the Store builder the owner may turn it, but the wheel keeps scrolling.
  if (moves.value) mv.setAttribute('disable-zoom', '')
  mv.addEventListener('load', onLoad)
  mv.addEventListener('camera-change', onCamera)
  setLight(mv, lightNow.value, d.value.shadow !== false)
  buildHotspots()
}
function onLoad() {
  if (!mv) return
  ready.value = true
  baseView = readView(mv)
  if (needBounds()) buildBounds()
  // The movement only applies once it has started: start it and hold it; the scroll sets its time.
  if (scrub.value) { mv.removeAttribute('autoplay'); mv.play?.(); mv.pause?.() }
  if (moves.value) { lastF = -1; update() } else { followOption(); if (openPoint.value >= 0) turnToPoint(openPoint.value) }
  placeSoon(true)
  // The color versions are known a moment after the model itself: a page opened in the middle kept the first color.
  setTimeout(() => { if (gone || !mv) return; if (moves.value) { lightApplied = false; setActive(active.value) } else followOption(); reveal() }, 120)
}
/** The model takes the picture's place only once it is drawn from the right angle: it used to flash big, over the picture. */
function reveal() {
  const now = mv
  now.jumpCameraToGoal?.()
  requestAnimationFrame(() => requestAnimationFrame(() => { if (!gone && mv === now && ready.value) shown.value = true }))
}
watch(src, (next) => {
  if (sm) { sm.dispose(); sm = null; ready.value = false; shown.value = false }
  if (!mv) { if (next) start(); return }
  ready.value = false
  shown.value = false
  baseView = null
  if (next) mv.setAttribute('src', sameOrigin(next))
})

/** The dots on the model: one per angle with a point (story), one per point (turn and look). */
function buildHotspots() {
  if (!mv) return
  for (const el of [...mv.querySelectorAll('.m3d-dot')]) el.remove()
  const list = mode.value === 'travel' ? [] : mode.value === 'story'
    ? angles.value.map((a, i) => (a.spot && look.value === 'arrow' ? { name: `hotspot-a${i}`, spot: a.spot, i, label: a.title } : null)).filter(Boolean)
    : points.value.map((pt, i) => ({ name: `hotspot-p${i}`, spot: pt.spot, i, label: pt.title }))
  for (const h of list) {
    const b = document.createElement(mode.value === 'story' ? 'span' : 'button')
    b.slot = h.name
    b.className = 'm3d-dot'
    b.dataset.position = `${h.spot.p[0]}m ${h.spot.p[1]}m ${h.spot.p[2]}m`
    b.dataset.normal = `${h.spot.n[0]} ${h.spot.n[1]} ${h.spot.n[2]}`
    if (mode.value === 'story') {
      b.setAttribute('aria-hidden', 'true')
      b.classList.toggle('on', h.i === active.value)
    } else {
      b.type = 'button'
      b.setAttribute('aria-label', h.label)
      b.addEventListener('click', (e) => { e.stopPropagation(); if (!picking.value) togglePoint(h.i) })
    }
    mv.appendChild(b)
  }
}
// Only for what uses them (the arrow look, the reflection): each one is placed again on every frame.
const needBounds = () => mode.value !== 'travel' || !!d.value.reflection
/** Eight hidden points on the corners of the model's box: where the model is on the screen, so the arrow's text sits beside it. */
function buildBounds() {
  if (!mv) return
  for (const el of [...mv.querySelectorAll('.m3d-bb')]) el.remove()
  const c = mv.getBoundingBoxCenter?.()
  const s = mv.getDimensions?.()
  if (!c || !s) return
  let i = 0
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const el = document.createElement('span')
    el.slot = `hotspot-bb${i++}`
    el.className = 'm3d-bb'
    el.setAttribute('aria-hidden', 'true')
    el.dataset.position = `${c.x + (x * s.x) / 2}m ${c.y + (y * s.y) / 2}m ${c.z + (z * s.z) / 2}m`
    mv.appendChild(el)
  }
  const floor = document.createElement('span')
  floor.slot = 'hotspot-bbf'
  floor.className = 'm3d-bb'
  floor.setAttribute('aria-hidden', 'true')
  floor.dataset.position = `${c.x}m ${c.y - s.y / 2}m ${c.z}m`
  mv.appendChild(floor)
}
/** The model's left and right edges on the stage (screen pixels from the stage's left), or null. */
function modelSpan(offsetX) {
  let l = Infinity
  let r = -Infinity
  for (let i = 0; i < 8; i++) {
    const h = mv.queryHotspot(`hotspot-bb${i}`)
    if (!h) return null
    l = Math.min(l, offsetX + h.canvasPosition.x)
    r = Math.max(r, offsetX + h.canvasPosition.x)
  }
  return Number.isFinite(l) && r > l ? { l, r } : null
}
watch(() => JSON.stringify([mode.value, look.value, angles.value.map((a) => [a.spot, a.title]), points.value]), () => nextTick(() => { buildHotspots(); placeSoon(true) }))

/* ---------------- scroll story ---------------- */

let header = 0
let lastF = -1
let held = null // the Store builder showed one angle: the scroll doesn't move the camera until the owner scrolls on
// Travelling: the middle of each inner section, from the top of the section they all sit in (one stop per angle).
let host = null
let stopsAt = []
let stageW = 0
let stopEls = []
let firstAt = Infinity // where the opening words stand before any scroll: they are never faded there
function measureTravel() {
  host = rootEl.value?.closest('.sb-container') || null
  const own = rootEl.value?.closest('.sb-block')
  if (!host || !own?.parentElement) { stopsAt = []; return }
  stageW = stageEl.value?.offsetWidth || window.innerWidth
  const top = host.getBoundingClientRect().top
  const inner = [...own.parentElement.children]
    .filter((b) => b !== own && b.classList.contains('sb-block--section') && b.getClientRects().length)
    .slice(0, angles.value.length)
  stopEls = inner.map((b) => b.querySelector('.sb-inner')?.firstElementChild || b)
  firstAt = stopEls[0] ? stopEls[0].getBoundingClientRect().top + window.scrollY : Infinity
  stopsAt = inner.map((b) => { const r = b.getBoundingClientRect(); return r.top - top + r.height / 2 })
  // Phones: a section that opens the page stands at its first angle until the page moves, as its still picture does.
  const rest = top + window.scrollY
  if (phone() && stopsAt.length > 1 && rest < window.innerHeight / 2) stopsAt[0] = Math.max(stopsAt[0], Math.min(stopsAt[1] - 1, readLine() - rest))
}
// Phones: a stop's words come up under the model and wait there (CSS sticky, below); as they leave they fade before they
// reach it, so no text is ever read over the picture (NN/g: people can't read text that moves over a moving picture).
function fadeWords() {
  const on = phone() && layer.value !== 'front' && !reduced()
  const vh = window.innerHeight
  for (const el of stopEls) {
    // The last stop's words leave together with the picture, so they never reach it.
    let o = on && (el !== stopEls.at(-1) || stopEls.length < 2) ? Math.min(1, Math.max(0, 1 + (el.getBoundingClientRect().top - (el === stopEls[0] ? Math.min(firstAt, vh * 0.6) : vh * 0.6)) / (vh * 0.1))) : 1
    if (sm && power >= 0 && el === stopEls.at(-1) && stopEls.length > 1 && !reduced()) o = Math.min(o, 0.08 + 0.92 * power)
    const v = o >= 1 ? '' : o.toFixed(2)
    if (el.style.opacity !== v) { el.style.opacity = v; el.style.pointerEvents = o < 0.3 ? 'none' : '' }
  }
}
const readLine = () => header + (window.innerHeight - header) * (phone() ? 0.84 : 0.5)
/** How far along the angles a travelling model is: angle i when inner section i is in the middle of the screen. */
function travelAt(n) {
  if (!host) return 0
  const r = host.getBoundingClientRect()
  if (stopsAt.length < 2) {
    const run = r.height - (window.innerHeight - header)
    return run > 0 ? Math.min(1, Math.max(0, (header - r.top) / run)) * Math.max(0, n - 1) : 0
  }
  // Phones: the words come in from the bottom of the screen, so the model changes as they arrive.
  const y = readLine() - r.top
  if (y <= stopsAt[0]) return 0
  for (let i = 1; i < stopsAt.length; i++) if (y < stopsAt[i]) return i - 1 + (y - stopsAt[i - 1]) / Math.max(1, stopsAt[i] - stopsAt[i - 1])
  return stopsAt.length - 1
}
// Where the model stands on the stage (% of it), eased to like the camera (frame-rate independent).
const stand = { x: 0, y: 0, tx: 0, ty: 0, at: 0, raf: 0 }
function standAt(a) {
  const small = phone()
  const rtl = getComputedStyle(stageEl.value).direction === 'rtl'
  const x = small || a.side === 'center' ? 0 : (a.side === 'start') === rtl ? 21 : -21
  return { x, y: -(a.raise || 0) - (small ? (a.side === 'center' ? 9 : 17) : 0), z: small ? (a.side === 'center' ? 0.9 : 0.74) * a.phone : 1 }
}
function moveStand(x, y) {
  stand.tx = x
  stand.ty = y
  if (!stand.at || phone() || sm) { stand.x = x; stand.y = y; stand.at = performance.now(); drawStand(); return }
  if (!stand.raf) { stand.at = performance.now(); stand.raf = requestAnimationFrame(stepStand) }
}
function stepStand(now) {
  stand.raf = 0
  const k = reduced() ? 1 : 1 - Math.exp(-Math.max(1, now - stand.at) / 120)
  stand.at = now
  stand.x += (stand.tx - stand.x) * k
  stand.y += (stand.ty - stand.y) * k
  const more = Math.abs(stand.tx - stand.x) > 0.02 || Math.abs(stand.ty - stand.y) > 0.02
  if (!more) { stand.x = stand.tx; stand.y = stand.ty }
  drawStand()
  if (more && !gone) stand.raf = requestAnimationFrame(stepStand)
}
function drawStand() {
  if (viewEl.value) viewEl.value.style.transform = stand.x || stand.y ? `translate3d(${((stand.x / 100) * stageW).toFixed(1)}px,${stand.y.toFixed(2)}%,0)` : ''
}
// "Leans toward the mouse" (computers): a small turn of the camera, on top of the scroll's.
const lean = { x: 0, y: 0 }
function onPointer(e) {
  if (e.pointerType !== 'mouse' || reduced() || !near || editor.value) return
  lean.x = e.clientX / window.innerWidth - 0.5
  lean.y = e.clientY / window.innerHeight - 0.5
  if (sm) { run(flow.goal); return }
  lastF = -1
  redrawScroll()
}
let near = false
// Reflection on the floor: a mirror of the drawing under the model's lowest point (WebKit and Chromium).
let reflectAt = -1
function reflect() {
  if (!mv || !viewEl.value || !ready.value) return
  if (!d.value.reflection || !CSS.supports?.('-webkit-box-reflect', 'below 0px')) { if (reflectAt !== -1) { viewEl.value.style.webkitBoxReflect = ''; reflectAt = -1 } return }
  const H = viewEl.value.offsetHeight
  let low = 0
  for (let i = 0; i < 8; i++) { const h = mv.queryHotspot(`hotspot-bb${i}`); if (h) low = Math.max(low, h.canvasPosition.y) }
  // The box's corners stick out past a round base: bring the line in to where the base meets the floor.
  const mid = mv.queryHotspot('hotspot-bbf')?.canvasPosition.y
  const th = mv.getCameraOrbit().theta
  if (mid) low = mid + ((low - mid) * 0.72) / (Math.abs(Math.cos(th)) + Math.abs(Math.sin(th)))
  // The points are measured in the element's own size, which phones draw smaller (easeSharpness).
  const y = Math.round(Math.min(H, (low * H) / (mv.offsetHeight || H)))
  if (!y || Math.abs(y - reflectAt) < 3) return
  reflectAt = y
  viewEl.value.style.webkitBoxReflect = reflectOf(y, H)
}

// Color versions named like the product's options ("Sand", "Forest"): choosing one on the product page colors the model.
const chosenNames = computed(() => {
  const chosen = p?.selectedVariations
  if (d.value.source === 'file' || !chosen || typeof chosen !== 'object') return ''
  const out = []
  for (const [name, value] of Object.entries(chosen)) {
    if (value == null || value === '') continue
    const term = (p.product?.attributes || []).find((a) => a.name === name)?.terms?.find((x) => String(x.slug).toLowerCase() === String(value).toLowerCase())
    out.push(String(term?.name || ''), String(value))
  }
  return out.filter(Boolean).map((x) => x.trim().toLowerCase()).join('|')
})
function followOption() {
  if (!mv || moves.value || !ready.value) return
  const names = chosenNames.value.split('|')
  const hit = (mv.availableVariants || []).find((v) => names.includes(String(v).trim().toLowerCase()))
  if (hit && mv.variantName !== hit) mv.variantName = hit
}
watch(chosenNames, followOption)

function measure() {
  sm?.resize()
  if (mode.value === 'travel') { header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--qwoo-header-stuck')) || 0; measureTravel() }
  header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--qwoo-header-stuck')) || 0
  lastF = -1
  placeSoon(true)
}
function viewAt(i) {
  const a = angles.value[i]
  const v = a?.view || baseView
  if (!v) return null
  const z = ZOOM[a?.zoom]
  return z ? { ...v, fov: v.fov * z } : v
}
function update() {
  if (!moves.value || !rootEl.value || !stageEl.value) return
  if (held !== null) {
    if (Math.abs(window.scrollY - held) < 80) return
    held = null
  }
  const n = angles.value.length
  const travel = mode.value === 'travel'
  let f
  let prog
  if (travel) {
    f = Math.min(n - 1, travelAt(n))
    prog = n > 1 ? f / (n - 1) : 0
  } else {
    const run = rootEl.value.offsetHeight - stageEl.value.offsetHeight
    prog = run > 0 ? Math.min(1, Math.max(0, (header - rootEl.value.getBoundingClientRect().top) / run)) : 0
    f = prog * Math.max(0, n - 1)
  }
  if (travel) fadeWords()
  if (sm) { run(f); return }
  if (Math.abs(f - lastF) < 0.0005 && !(scrub.value && n < 2)) return
  lastF = f
  pose(f, prog)
}
/** Everything at one place on the way: the angle, the color, the movement, where it stands. */
function pose(f, prog = angles.value.length > 1 ? f / (angles.value.length - 1) : 0) {
  const n = angles.value.length
  const travel = mode.value === 'travel'
  setActive(Math.min(n - 1, Math.round(f)))
  const live = !!(mv || sm) && ready.value
  // Until the model is there its still picture takes the same way.
  if (!live && !travel) return
  if (live && scrub.value && sm) sm.setTime(prog * sm.duration)
  else if (live && scrub.value && mv.duration > 0) mv.currentTime = Math.min(mv.duration - 0.001, prog * mv.duration)
  const i = Math.min(n - 1, Math.floor(f))
  // Each angle rests a moment before the camera moves on.
  let k = Math.min(1, Math.max(0, (f - i - 0.18) / 0.64))
  k = reduced() ? Math.round(f - i) : k * k * (3 - 2 * k)
  const A = angles.value[i]
  const B = angles.value[Math.min(n - 1, i + 1)]
  const sa = travel ? standAt(A) : null
  const sb = travel ? standAt(B) : null
  if (travel) moveStand(sa.x + (sb.x - sa.x) * k, sa.y + (sb.y - sa.y) * k)
  if (!live) return
  const a = viewAt(i)
  const b = viewAt(Math.min(n - 1, i + 1))
  if (!a || !b) return
  if (!travel) { setView(mv, mixViews(a, b, k)); return }
  const v = mixViews(a, b, k)
  // Size is a wider or narrower lens, so the model stays sharp.
  v.fov = Math.min(60, v.fov / ((A.size * sa.z) * (1 - k) + (B.size * sb.z) * k))
  const by = sm ? { x: flow.lx, y: flow.ly } : lean
  if (d.value.lean !== false) { v.theta -= by.x * 0.3; v.phi -= by.y * 0.12 }
  if (sm) sm.setView(v)
  else setView(mv, v)
}
let lightApplied = false
function setActive(i) {
  if (i === active.value && lightApplied) return
  active.value = i
  const a = angles.value[i] || {}
  bgNow.value = a.bg || baseBg.value
  // A light stays until another angle changes it.
  let lt = baseLight.value
  for (let j = 0; j <= i; j++) if (angles.value[j]?.light) lt = angles.value[j].light
  lightNow.value = lt
  if (sm) { lightApplied = true; sm.setLight(lt); sm.setVariant(a.variant) }
  if (mv) {
    lightApplied = true
    setLight(mv, lt, d.value.shadow !== false)
    const names = mv.availableVariants || []
    if (a.variant && names.includes(a.variant)) mv.variantName = a.variant
    else if (mv.variantName) mv.variantName = null
    for (const el of mv.querySelectorAll('.m3d-dot')) el.classList.toggle('on', el.slot === `hotspot-a${i}`)
  }
  placeSoon(true)
}
watch(() => [d.value.light, d.value.bg, d.value.shadow, JSON.stringify(angles.value.map((a) => [a.bg, a.light, a.variant]))], () => {
  lightApplied = false
  if (moves.value) setActive(active.value)
  else {
    bgNow.value = baseBg.value
    lightNow.value = baseLight.value
    if (mv) setLight(mv, baseLight.value, d.value.shadow !== false)
  }
})

// Travelling: a stop's color fills the whole section, behind its blocks.
function paintHost() {
  const el = mode.value === 'travel' ? host : null
  if (!el) return
  el.style.transition = 'background-color .8s ease'
  el.style.backgroundColor = bgNow.value || ''
}
watch(bgNow, paintHost)

/* ---------------- turn and look: points ---------------- */

function turnToPoint(i) {
  const pt = points.value[i]
  if (!mv || !ready.value || !pt) return
  mv.autoRotate = false
  // From how it stood before the first point: it used to come closer with every tap.
  home = home || readView(mv)
  setView(mv, pt.view || viewAtSpot(pt.spot, home.radius * 0.9, home.fov))
}
let home = null
function stepPoint(by) {
  const n = points.value.length
  const next = (openPoint.value + by + n) % n
  if (next !== openPoint.value) togglePoint(next)
}
function togglePoint(i) {
  if (openPoint.value === i) { closePoint(); return }
  openPoint.value = i
  turnToPoint(i)
  for (const el of mv?.querySelectorAll('.m3d-dot') || []) el.classList.toggle('on', el.slot === `hotspot-p${i}`)
  placeSoon(true)
}
function closePoint() {
  openPoint.value = -1
  for (const el of mv?.querySelectorAll('.m3d-dot') || []) el.classList.remove('on')
  if (mv && home && closeups.value) setView(mv, home)
  home = null
  if (mv && d.value.auto_rotate && !reduced()) mv.autoRotate = true
  placeSoon(true)
}
watch(() => points.value.length, () => { if (openPoint.value >= points.value.length) openPoint.value = -1 })

/* ---------------- the line to the part ---------------- */

let side = ''
let boxY = null
let placeFrame = 0
let placeFresh = false
function placeSoon(fresh = false) {
  if (fresh) placeFresh = true
  if (placeFrame || typeof window === 'undefined') return
  placeFrame = requestAnimationFrame(() => {
    placeFrame = 0
    const f = placeFresh
    placeFresh = false
    place(f)
  })
}
let reflectRaf = 0
function onCamera() {
  if (mode.value !== 'travel') placeSoon(false)
  if (!d.value.reflection) return
  // The points move with the drawing, a frame after the camera: once more then (without a glide this is the last event).
  reflect()
  if (!reflectRaf) reflectRaf = requestAnimationFrame(() => { reflectRaf = requestAnimationFrame(() => { reflectRaf = 0; if (!gone) reflect() }) })
}

function hideLine() {
  if (lineEl.value) lineEl.value.style.opacity = '0'
}
/** The text box of the arrow look: where the line goes now (or null). */
function arrowTarget() {
  if (mode.value === 'story') {
    const a = angles.value[active.value]
    return look.value === 'arrow' && a?.spot ? { hotspot: `hotspot-a${active.value}`, box: textsEl.value?.querySelector(`.m3d-step[data-i="${active.value}"]`) } : null
  }
  return openPoint.value >= 0 && look.value === 'arrow' ? { hotspot: `hotspot-p${openPoint.value}`, box: textsEl.value?.querySelector('.m3d-step--point') } : null
}
function place(fresh) {
  const target = arrowTarget()
  const stage = stageEl.value
  // Every box the script moved goes back to its CSS place first (another look, phones).
  for (const el of textsEl.value?.querySelectorAll('.m3d-step') || []) {
    if (phone() || !el.classList.contains('m3d-step--arrow')) {
      el.style.transform = ''
      delete el.dataset.placed
    }
  }
  if (!target || !target.box || !stage || !mv || !ready.value || phone()) { hideLine(); side = ''; boxY = null; return }
  const h = mv.queryHotspot(target.hotspot)
  if (!h) { hideLine(); return }
  const sr = stage.getBoundingClientRect()
  const vr = viewEl.value.getBoundingClientRect()
  const W = sr.width
  const H = sr.height
  const dx = vr.left - sr.left + h.canvasPosition.x
  const dy = vr.top - sr.top + h.canvasPosition.y
  const box = target.box
  const bw = box.offsetWidth
  const bh = box.offsetHeight
  const M = 16
  const GAP = 56
  // Beside the model where there's room (the text never covers it), else next to the dot.
  // A close-up fills the middle of the stage: its text stands at the edge, on the dot's side.
  const near3 = mode.value === 'turn' && !!points.value[openPoint.value]?.view
  const span = near3 ? null : modelSpan(vr.left - sr.left)
  const rStart = span ? Math.max(dx + GAP, span.r + 24) : dx + GAP
  const lEnd = span ? Math.min(dx - GAP, span.l - 24) : dx - GAP
  const room = { r: W - M - rStart, l: lEnd - M }
  // The free side: away from the middle of the model, where the box fits. A new angle or point may pick again;
  // while the camera moves, the side holds unless the box no longer fits there (no flapping, no jumping).
  if (fresh || !side || room[side] < bw * 0.6) {
    let want = dx >= (span ? (span.l + span.r) / 2 : W / 2) ? 'r' : 'l'
    const other = want === 'r' ? 'l' : 'r'
    if (room[want] < bw && room[other] >= bw) want = other
    else if (room[want] < bw && room[other] < bw) want = room.r >= room.l ? 'r' : 'l'
    side = want
  }
  // No room beside the model: the stage's edge, covering as little of it as it can.
  let x = near3 ? (side === 'r' ? W * 0.94 - bw : W * 0.06) : side === 'r' ? rStart : lEnd - bw
  x = Math.min(W - M - bw, Math.max(M, x))
  const ty = Math.min(H - M - bh, Math.max(M, dy - bh / 2))
  boxY = fresh || boxY === null ? ty : boxY + (ty - boxY) * 0.35
  if (Math.abs(boxY - ty) > 0.5) placeSoon(false)
  const rtl = getComputedStyle(stage).direction === 'rtl'
  // The box is anchored at the stage's inline start (CSS); the move is the same in screen pixels either way.
  const tx = rtl ? -(W - x - bw) : x
  box.style.transform = `translate3d(${tx.toFixed(1)}px,${boxY.toFixed(1)}px,0)`
  box.dataset.placed = '1'
  // The line: from the dot's edge to the near side of the box, at the dot's height when the box reaches it.
  const ax = side === 'r' ? x : x + bw
  const ay = Math.min(boxY + bh - 14, Math.max(boxY + 14, dy))
  const len = Math.hypot(ax - dx, ay - dy) || 1
  const sx = dx + ((ax - dx) / len) * 10
  const sy = dy + ((ay - dy) / len) * 10
  const line = lineEl.value
  line.setAttribute('x1', sx.toFixed(1))
  line.setAttribute('y1', sy.toFixed(1))
  line.setAttribute('x2', ax.toFixed(1))
  line.setAttribute('y2', ay.toFixed(1))
  line.style.opacity = h.facingCamera === false || len < 24 ? '0' : '1'
}

/* ---------------- Store builder preview ---------------- */

function reply(msg) {
  const origin = getTrustedAdminOrigin()
  if (origin) window.parent.postMessage({ source: 'qwoo-frontend', type: 'model3d', ...msg }, origin)
}
let pickAsk = ''
function onPickClick(e) {
  if (!picking.value || !mv || !viewEl.value?.contains(e.target)) return
  // The tap is for placing the point: not a pick of the block, not a camera move.
  e.preventDefault()
  e.stopPropagation()
  e.stopImmediatePropagation()
  const hit = mv.positionAndNormalFromPoint(e.clientX, e.clientY)
  if (!hit) return
  const r = (x) => Math.round(x * 100000) / 100000
  picking.value = false
  reply({ ask: pickAsk, spot: { p: [r(hit.position.x), r(hit.position.y), r(hit.position.z)], n: [r(hit.normal.x), r(hit.normal.y), r(hit.normal.z)] } })
}
function onEditorMessage(e) {
  if (!isEditorMessage(e) || e.data?.type !== 'model3d' || String(e.data.id || '') !== props.blockId) return
  const m = e.data
  const ask = String(m.ask || '').slice(0, 40)
  if (m.do === 'cancel') { picking.value = false; return }
  if (!mv || !ready.value) { if (m.do !== 'show') reply({ ask, error: 'no_model' }); return }
  if (m.do === 'view') {
    const v = readView(mv)
    // Travelling: the size of the stop is on top of the saved lens, so it's taken off here.
    if (mode.value === 'travel') { const a = angles.value[active.value]; if (a) v.fov = Math.round(v.fov * a.size * 100) / 100 }
    reply({ ask, view: v })
  } else if (m.do === 'spot') {
    pickAsk = ask
    picking.value = true
    rootEl.value?.scrollIntoView?.({ block: 'nearest' })
  } else if (m.do === 'show') {
    held = window.scrollY
    const v = viewOf(m.view)
    const s = spotOf(m.spot)
    mv.autoRotate = false
    if (v) setView(mv, v)
    else if (s) setView(mv, viewAtSpot(s, readView(mv).radius, readView(mv).fov))
  }
}

onMounted(() => {
  editor.value = isEditorMode()
  if (!rootEl.value) return
  stops.push(whenNear(rootEl.value, () => {
    if (gone || !src.value) return
    if (editor.value) { start(); return }
    stops.push(whenWanted(start, { poster: !!poster.value, own: !scrub.value, src: src.value }))
  }))
  if (moves.value) stops.push(watchScroll(rootEl.value, { update, measure }))
  if (mode.value === 'travel') {
    measureTravel()
    paintHost()
    // Pictures and fonts that load late move the stops.
    if (host && typeof ResizeObserver !== 'undefined') {
      let last = 0
      const ro = new ResizeObserver(() => { const h = host?.offsetHeight || 0; if (Math.abs(h - last) > 2) { last = h; measure(); redrawScroll() } })
      ro.observe(host)
      stops.push(() => { ro.disconnect(); if (host) { host.style.backgroundColor = ''; host.style.transition = '' } })
    }
    if (d.value.lean !== false && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) {
      window.addEventListener('pointermove', onPointer, { passive: true })
      stops.push(() => window.removeEventListener('pointermove', onPointer))
    }
    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver((e) => { near = e[e.length - 1].isIntersecting; if (near && sm) run(flow.goal) })
      io.observe(rootEl.value)
      stops.push(() => io.disconnect())
    }
  }
  if (typeof ResizeObserver !== 'undefined' && stageEl.value) {
    const ro = new ResizeObserver(() => placeSoon(true))
    ro.observe(stageEl.value)
    stops.push(() => ro.disconnect())
  }
  measure()
  if (editor.value) {
    window.addEventListener('message', onEditorMessage)
    window.addEventListener('click', onPickClick, true)
    stops.push(() => { window.removeEventListener('message', onEditorMessage); window.removeEventListener('click', onPickClick, true) })
  }
  const onKey = (e) => { if (e.key === 'Escape' && openPoint.value >= 0) closePoint() }
  window.addEventListener('keydown', onKey)
  stops.push(() => window.removeEventListener('keydown', onKey))
})
// Story ↔ turn changed in the Store builder: the scroll loop and the camera rules follow.
watch(mode, (m) => {
  lastF = -1
  openPoint.value = -1
  if (m !== 'turn' && rootEl.value && !rootEl.value.__scWatch) stops.push(watchScroll(rootEl.value, { update, measure }))
  if (mv) {
    mv.toggleAttribute('camera-controls', m === 'turn' || editor.value)
    mv.autoRotate = m === 'turn' && !!d.value.auto_rotate && !reduced()
  }
  nextTick(() => { buildHotspots(); measure() })
})
watch(() => [d.value.auto_rotate, d.value.ar], () => {
  if (!mv) return
  mv.autoRotate = mode.value === 'turn' && !!d.value.auto_rotate && !reduced() && openPoint.value < 0
  mv.toggleAttribute('ar', !!d.value.ar)
})
onBeforeUnmount(() => {
  gone = true
  for (const stop of stops) stop()
  cancelAnimationFrame(placeFrame)
  cancelAnimationFrame(stand.raf)
  cancelAnimationFrame(reflectRaf)
  cancelAnimationFrame(flow.raf)
  sm?.dispose()
  sm = null
  mv?.remove()
  mv = null
})
</script>

<style>
.m3d { width: 100%; max-width: var(--m3-maxw, 100%); margin-inline: auto; position: relative; --m3-accent-c: var(--m3-accent, var(--q-secondary)); }
.m3d-stage {
  position: relative; overflow: hidden; overflow: clip; border-radius: var(--m3-r, 0);
  height: var(--m3-h, 560px); transition: background-color .7s ease;
}
.m3d-view { position: absolute; inset: 0; transition: filter .7s ease; }
/* model-viewer's own direction is ltr (set by src/utils/model-viewer.js). */
.m3d-view model-viewer { display: block; width: 100%; height: 100%; --poster-color: transparent; background: transparent; }
.m3d-bb { display: block; width: 0; height: 0; visibility: hidden; pointer-events: none; }
.m3d-view model-viewer::part(default-progress-bar) { display: none; }
.m3d-lt-warm model-viewer { filter: sepia(.2) saturate(1.12) hue-rotate(-6deg); }
.m3d-lt-studio model-viewer { filter: contrast(1.06); }
.m3d-poster { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; transition: opacity .5s ease; pointer-events: none; }
.m3d--ready .m3d-poster { opacity: 0; transition-delay: .12s; } /* the model is on the screen first */
/* Hidden until it stands where the picture does (reveal); then the picture goes at once, or two of them show. */
.m3d:not(.m3d--ready) .m3d-view :is(model-viewer, .m3d-canvas) { opacity: 0; }
.m3d-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
:is(.m3d--travel, .m3d--story) .m3d-poster { transition-duration: .12s; }
/* rtl:begin:ignore */
.m3d-shine { position: absolute; top: 0; left: 0; width: 0; height: 0; opacity: 0; pointer-events: none; will-change: transform, opacity; }
/* The pool of light: out of the lamp, down over the words. */
.m3d-shine::before { content: ''; position: absolute; left: -75svh; top: -46svh; width: 150svh; height: 130svh; background: radial-gradient(50% 50% at 50% 35%, rgba(255, 244, 220, .2), rgba(255, 232, 186, .1) 34%, rgba(255, 226, 170, .035) 66%, transparent); }
.m3d-shine i { position: absolute; left: -21svh; top: -21svh; width: 42svh; height: 42svh; background: radial-gradient(closest-side, rgba(255, 252, 244, .95) 0, rgba(255, 247, 228, .5) 14%, rgba(255, 238, 202, .2) 32%, rgba(255, 230, 180, .06) 62%, transparent); }
@media (max-width: 767px) { .m3d-shine i { left: -17svh; top: -17svh; width: 34svh; height: 34svh; } }
/* rtl:end:ignore */
.m3d-empty { position: absolute; inset: 16px; display: grid; place-items: center; padding: 24px; border: 1px dashed currentColor; border-radius: 12px; opacity: .65; text-align: center; font-size: 14px; }

/* Travels through its section: the block covers the section it sits in, the stage stays on screen, the section's own blocks
   scroll by. Nothing here takes a click: buttons under the model still work.
   The m3-… classes come from SectionTemplate.vue (travel): never :has() here, it slowed every page. Doubled = the same weight as before. */
.sb-container.m3-box.m3-box.m3-box { position: relative; }
.sb-inner.m3-in.m3-in { position: static; }
.sb-block.m3-trip { position: absolute !important; inset: 0; width: 100% !important; max-width: none !important; margin: 0 !important; pointer-events: none; z-index: 1; }
.sb-inner.m3-in.m3-in > .sb-block--section { position: relative; z-index: 2; }
.sb-inner.m3-behind.m3-behind > .sb-block:not(.m3-trip) { position: relative; z-index: 2; }
.sb-block.m3-front { z-index: 6; }
/* The Store builder: the owner turns the model to save an angle. */
.m3d--travel.m3d--edit .m3d-view { pointer-events: auto; }
.m3d--travel { height: 100%; max-width: none; }
.m3d--travel .m3d-stage { position: sticky; top: var(--qwoo-header-stuck, 0px); height: calc(100svh - var(--qwoo-header-stuck, 0px)); overflow: clip; border-radius: 0; }
.m3d--travel .m3d-view { inset-inline: max(0px, calc((100% - var(--m3-cw, 118svh)) / 2)); will-change: transform; transition: none; }
/* --m3-flip turns it around for Hebrew: left alone by the build, whose own [dir] copies also beat the phones' rule below. */
/* rtl:begin:ignore */
.m3d--travel .m3d-view { transform: translate3d(calc(var(--m3-x0, 0) * var(--m3-flip, 1) * 1vw), var(--m3-y0, 0%), 0); }
/* rtl:end:ignore */
:is([dir="rtl"], .q-body--rtl) .m3d--travel { --m3-flip: -1; }
.m3d--travel .m3d-line, .m3d--travel .m3d-texts { display: none; }

.m3d--travel .m3d-poster { transform: scale(var(--m3-k0, 1)); }

@media (max-width: 767px) {
  .m3d--travel .m3d-view { transform: translate3d(0, var(--m3-y0m, 0%), 0); }
  .m3d--travel .m3d-poster { transform: scale(var(--m3-k0m, 1)); }
  /* The look's own filter is one more pass over the whole picture on every frame. */
  :is(.m3d--travel, .m3d--story) .m3d-lt-studio model-viewer { filter: none; }
  /* Every stop after the first: its words wait under the model while the stop goes by. */
  .sb-inner.m3-under.m3-under.m3-under > .sb-block--section ~ .sb-block--section > .sb-container > .sb-inner.sb-one.sb-one { justify-content: flex-start !important; padding-top: 10svh; }
  .sb-inner.m3-under.m3-under.m3-under > .sb-block--section ~ .sb-block--section > .sb-container > .sb-inner.sb-one > .sb-block { position: sticky; top: 63svh; }
}
@media (max-width: 767px) and (prefers-reduced-motion: reduce) {
  .sb-inner.m3-under.m3-under.m3-under > .sb-block--section ~ .sb-block--section > .sb-container > .sb-inner.sb-one > .sb-block { position: static; }
}

/* The dots on the model. */
.m3d-dot {
  display: block; width: 16px; height: 16px; padding: 0; border: 0; border-radius: 50%; cursor: pointer;
  background: var(--m3-accent-c); box-shadow: 0 0 0 5px color-mix(in srgb, var(--m3-accent-c) 28%, transparent);
  transition: opacity .3s, transform .3s; --min-hotspot-opacity: 0;
}
.m3d--story .m3d-dot { opacity: 0; transform: scale(.6); pointer-events: none; }
.m3d--story .m3d-dot.on { opacity: 1; transform: none; }
.m3d--turn .m3d-dot.on { transform: scale(1.25); }
.m3d-dot:focus-visible { outline: 2px solid var(--m3-accent-c); outline-offset: 4px; }
.m3d-line { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.m3d-line line { stroke: var(--m3-accent-c); stroke-width: 1.5; opacity: 0; transition: opacity .3s; }
.m3d-ar {
  position: absolute; inset-block-end: 14px; inset-inline-end: 14px; border: 0; border-radius: 99px; padding: 9px 16px;
  background: var(--m3-card, #fff); color: inherit; font: inherit; font-weight: 600; font-size: 14px; cursor: pointer;
  box-shadow: 0 6px 18px -8px rgba(0, 0, 0, .4);
}

/* The texts. */
.m3d-texts { position: absolute; inset: 0; pointer-events: none; }
.m3d-step { transition: opacity .45s ease, transform .45s ease; opacity: 0; }
.m3d-step.on { opacity: 1; }
.m3d-step .m3d-kicker { margin: 0 0 2px; font-size: 13px; font-weight: 700; color: var(--m3-accent-c); }
.m3d-step .m3d-title { margin: 0 0 6px; font-size: clamp(22px, 2.6vw, 32px); line-height: 1.15; }
.m3d-step .m3d-body { margin: 0; opacity: .8; white-space: pre-line; }
.m3d-card-box, .m3d-look-card .m3d-step, .m3d-step--point:not(.m3d-step--arrow), .m3d-look-arrow .m3d-step:not(.m3d-step--arrow) {
  background: var(--m3-card, color-mix(in srgb, var(--q-light, #fff) 92%, transparent)); border-radius: 16px; padding: 20px;
  box-shadow: 0 18px 40px -24px rgba(0, 0, 0, .35); border: 1px solid color-mix(in srgb, currentColor 10%, transparent);
}
.m3d-step--point { pointer-events: auto; }
.m3d-close { position: absolute; inset-block-start: 6px; inset-inline-end: 8px; border: 0; background: none; font-size: 22px; line-height: 1; cursor: pointer; color: inherit; padding: 4px 8px; }
.m3d-step--point .m3d-title { padding-inline-end: 28px; }
.m3d-nav { display: flex; align-items: center; gap: 12px; margin-top: 16px; font-size: 14px; font-variant-numeric: tabular-nums; }
.m3d-nav button { width: 44px; height: 44px; display: grid; place-items: center; padding: 0; border: 1px solid color-mix(in srgb, currentColor 30%, transparent); border-radius: 50%; background: none; color: inherit; font-size: 24px; line-height: 1; cursor: pointer; }
.m3d-nav button:hover { border-color: var(--m3-accent-c); color: var(--m3-accent-c); }
.m3d-nav button:focus-visible, .m3d-hint:focus-visible { outline: 2px solid var(--m3-accent-c); outline-offset: 3px; }
.m3d-nav button span { transform: translateY(-2px); }
:is([dir="rtl"], .q-body--rtl) .m3d-nav button span { transform: translateY(-2px) scaleX(-1); }
.m3d-hint { position: absolute; inset-block-end: 24px; inset-inline-start: 5%; width: fit-content; max-width: 90%; padding: 10px 18px; min-height: 44px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); border-radius: 99px; background: none; color: inherit; font: inherit; font-size: 15px; pointer-events: auto; cursor: pointer; }
.m3d--closeups .m3d-dot { animation: m3d-pulse 2.6s ease-out infinite; }
.m3d--closeups .m3d-dot.on { animation: none; }
/* A finger needs more than the dot's own 16px. */
.m3d--closeups .m3d-dot::after { content: ""; position: absolute; inset: -14px; border-radius: 50%; }
@keyframes m3d-pulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--m3-accent-c) 55%, transparent); } 70%, 100% { box-shadow: 0 0 0 14px transparent; } }
@media (prefers-reduced-motion: reduce) { .m3d--closeups .m3d-dot { animation: none; } }

/* Arrow to the part: the script places the box (from the inline start) and draws the line. */
.m3d-step--arrow { position: absolute; inset-block-start: 0; inset-inline-start: 0; width: min(280px, 38%); transition: opacity .45s ease; }
.m3d-step--arrow .m3d-title { font-size: clamp(20px, 2vw, 26px); }
/* Until the model is drawn (or when it can't be), the text waits at the side, not in the corner. */
.m3d-step--arrow:not([data-placed]) { inset-block-start: 50%; inset-inline-start: auto; inset-inline-end: 5%; transform: translateY(-50%); }
/* Side card (and the arrow look's angles without a point). */
.m3d-look-card .m3d-step, .m3d-look-arrow .m3d-step:not(.m3d-step--arrow), .m3d-step--point:not(.m3d-step--arrow) {
  position: absolute; inset-inline-end: 5%; inset-block-start: 50%; width: min(380px, 38%); transform: translateY(calc(-50% + 20px));
}
.m3d-look-card .m3d-step.on, .m3d-look-arrow .m3d-step.on:not(.m3d-step--arrow), .m3d-step--point.on:not(.m3d-step--arrow) { transform: translateY(-50%); }
.m3d--story.m3d-look-card .m3d-view { inset-inline-end: 36%; }
/* Big words. */
.m3d-look-big .m3d-step { position: absolute; inset-inline: 5%; inset-block-end: 7%; text-align: center; transform: scale(.96); }
.m3d-look-big .m3d-step.on { transform: none; }
.m3d-look-big .m3d-title { font-size: clamp(40px, 7vw, 88px); margin: 0; }
.m3d-look-big .m3d-kicker, .m3d-look-big .m3d-body { display: none; }
/* Steps list. */
.m3d-look-steps .m3d-texts { inset-inline-start: 5%; inset-inline-end: auto; inset-block: 50% auto; transform: translateY(-50%); width: min(340px, 36%); display: grid; gap: 14px; }
.m3d-look-steps .m3d-step { position: relative; opacity: .38; border-inline-start: 3px solid color-mix(in srgb, currentColor 18%, transparent); padding-inline-start: 14px; }
.m3d-look-steps .m3d-step.on { opacity: 1; border-color: var(--m3-accent-c); }
.m3d-look-steps .m3d-step .m3d-title { font-size: 22px; }
.m3d-look-steps .m3d-step:not(.on) .m3d-body, .m3d-look-steps .m3d-step:not(.on) .m3d-kicker { display: none; }
.m3d--story.m3d-look-steps .m3d-view { inset-inline-start: 36%; }
/* Short caption. */
.m3d-look-caption .m3d-step { position: absolute; inset-block-end: 5%; inset-inline: 0; margin-inline: auto; width: fit-content; max-width: 90%; transform: translateY(12px); background: var(--m3-card, #1f241c); color: #fff; border-radius: 99px; padding: 10px 22px; text-align: center; }
.m3d-look-caption .m3d-step.on { transform: none; }
.m3d-look-caption .m3d-title { font-size: 18px; margin: 0; }
.m3d-look-caption .m3d-kicker, .m3d-look-caption .m3d-body { display: none; }

/* Scroll story: a tall box, the stage held under the header while it scrolls by. */
.m3d--story { height: calc((100svh - var(--qwoo-header-stuck, 0px)) * var(--m3-len, 1)); }
.m3d--story .m3d-stage { position: sticky; top: var(--qwoo-header-stuck, 0px); height: calc(100svh - var(--qwoo-header-stuck, 0px)); }
.m3d-dots { position: absolute; inset-inline-start: 18px; inset-block-start: 50%; transform: translateY(-50%); display: grid; gap: 10px; }
.m3d-dots i { width: 8px; height: 8px; border-radius: 50%; background: color-mix(in srgb, currentColor 22%, transparent); transition: .3s; }
.m3d-dots i.on { background: var(--m3-accent-c); transform: scale(1.4); }
.m3d-look-steps .m3d-dots { display: none; }

.m3d--picking .m3d-view, .m3d--picking .m3d-view * { cursor: crosshair; }
.m3d-pick-note { position: absolute; inset-block-start: 12px; inset-inline: 12px; margin: auto; width: fit-content; padding: 8px 14px; border-radius: 99px; background: #2563eb; color: #fff; font-size: 14px; pointer-events: none; }

@media (max-width: 1023px) {
  .m3d { max-width: var(--m3-maxw-t, var(--m3-maxw, 100%)); }
  .m3d--turn .m3d-stage { height: var(--m3-h-t, var(--m3-h, 560px)); }
}
/* Phones: the model on top, the text under it. */
@media (max-width: 767px) {
  .m3d { max-width: var(--m3-maxw-m, var(--m3-maxw-t, var(--m3-maxw, 100%))); }
  .m3d--turn .m3d-stage { height: auto; overflow: visible; }
  .m3d--turn .m3d-view { position: relative; height: var(--m3-h-m, var(--m3-h-t, var(--m3-h, 560px))); overflow: hidden; overflow: clip; border-radius: var(--m3-r, 0); }
  .m3d--turn .m3d-line { display: none; }
  .m3d .m3d-view { inset: 0 !important; }
  .m3d--story .m3d-view { inset-block-end: 40% !important; }
  .m3d-line { display: none; }
  .m3d--story .m3d-texts { inset: 60% 0 0 !important; width: auto !important; transform: none !important; display: block; }
  .m3d--story .m3d-step, .m3d--story.m3d-look-steps .m3d-step {
    position: absolute !important; inset: 0 16px auto !important; width: auto !important; transform: translateY(12px) !important;
    border-inline-start: 0; padding: 14px 4px; background: none; box-shadow: none; border: 0; border-radius: 0; text-align: start; color: inherit; opacity: 0;
  }
  .m3d--story .m3d-step.on { opacity: 1; transform: none !important; }
  .m3d--story .m3d-step .m3d-body, .m3d--story .m3d-step .m3d-kicker { display: block !important; }
  .m3d--story .m3d-title { font-size: 24px !important; }
  .m3d-dots { inset-block-start: 30%; inset-inline-start: 10px; }
  .m3d--turn .m3d-texts { position: static; }
  .m3d--turn .m3d-step--point { position: relative !important; inset: auto !important; width: auto !important; transform: none !important; margin-top: 12px; }
  .m3d--turn .m3d-step--point.m3d-step--arrow { padding: 0 16px 16px; }
  /* Close-ups: the text's place is kept, so the page never jumps when a part opens. */
  .m3d--closeups .m3d-texts { min-height: 210px; }
  .m3d--closeups .m3d-hint { position: static; display: block; margin: 16px auto 0; }
}
</style>
