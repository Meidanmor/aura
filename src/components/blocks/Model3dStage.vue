<template>
  <!-- 3D Model → "Turned by hand, with labels" (2026-12-30): the model stands in the page, a finger or the mouse turns it,
       it opens by itself when it arrives, and its labels hold on to its parts with thin lines (or hang on them as small signs). -->
  <div ref="rootEl" class="m3s" :class="[`m3s--${look}`, { 'is-live': live, 'is-turning': turning, 'is-open': opened, 'is-far': !inView }]" :style="vars">
    <div v-if="ring === 'around'" class="m3s-around" aria-hidden="true"><i /><i /></div>
    <svg v-if="ring === 'floor'" class="m3s-floor" aria-hidden="true" focusable="false"><path v-for="(p, i) in floorPaths" :key="i" :d="p" /><path ref="arcEl" class="m3s-arc" pathLength="360" :d="floorPaths[0] || ''" /></svg>
    <picture v-if="poster" class="pic"><img class="m3s-poster" :src="poster" alt="" aria-hidden="true" loading="lazy" decoding="async" draggable="false" /></picture>
    <div ref="viewEl" class="m3s-view" tabindex="0" role="group" :aria-label="alt" @pointerdown.stop="down" @keydown="key" />
    <svg class="m3s-lines" aria-hidden="true" focusable="false"><g v-for="(l, i) in labels" :key="i" :ref="(el) => (lineEls[i] = el)"><path /><circle r="3" /></g></svg>
    <ul class="m3s-labels">
      <li v-for="(l, i) in labels" :key="i" :ref="(el) => (labelEls[i] = el)" :class="[i % 2 ? 'at-end' : 'at-start', `n-${i}`]" :style="{ '--i': i }">
        <span v-if="l.kicker" class="m3s-kicker">{{ l.kicker }}</span>
        <strong>{{ l.title }}</strong>
        <span v-if="l.body" class="m3s-body">{{ l.body }}</span>
      </li>
    </ul>
    <p v-if="hint" class="m3s-hint"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 0 1 12.9-5.2L20 9.5M20 4.5v5h-5M19.500 12a7.500 7.500 0 0 1-12.900 5.200L4 14.500M4 19.500v-5h5" /></svg>{{ hint }}</p>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { setResponsiveVar, toCssLength } from 'src/composables/useSectionStyle.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { spotOf, viewOf, whenNear } from 'src/utils/model-viewer.js'

const props = defineProps({ d: { type: Object, required: true }, src: { type: String, required: true }, poster: { type: String, default: '' }, alt: { type: String, default: '' } })

const look = computed(() => (props.d.label_look === 'signs' ? 'signs' : 'lines'))
const ring = computed(() => (['floor', 'around'].includes(props.d.ring) ? props.d.ring : ''))
const hint = computed(() => String(props.d.turn_hint || '').trim())
const labels = computed(() => (Array.isArray(props.d.points) ? props.d.points : [])
  .map((p) => ({ kicker: String(p?.kicker || ''), title: String(p?.title || ''), body: String(p?.body || ''), part: String(p?.part || '').trim(), spot: spotOf(p?.spot) }))
  .filter((p) => p.title && (p.part || p.spot)))
const vars = computed(() => {
  const out = {}
  setResponsiveVar(out, '--m3-h', props.d.height || '560px', toCssLength)
  const accent = resolveGlobalColor(props.d.accent || 'global:secondary')
  if (accent) out['--m3-accent'] = accent
  return out
})

const rootEl = ref(null)
const viewEl = ref(null)
const arcEl = ref(null)
const lineEls = []
const labelEls = []
const floorPaths = ref([])
const live = ref(false)
const turning = ref(false)
const opened = ref(false)
const inView = ref(false)
let sm = null
let gone = false
let raf = 0
const stops = []
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const phone = () => window.innerWidth < 768

const base = computed(() => viewOf(props.d.start_view) || { theta: -0.6, phi: 1.2, radius: 2.4, tx: 0, ty: 0, tz: 0, fov: 28 })
// Where it stands now: the turn asked for (`to`), the one drawn (`at`), and how far it has opened (0 to 1).
const s = { to: 0, at: 0, tilt: 0, tiltAt: 0, spin: 0, open: 0, last: 0, touched: 0, drift: 0, dirty: true, placed: false }

/* ---- the hand ---- */
let hand = null
function down(e) {
  if (e.pointerType === 'mouse' && e.button) return
  hand = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp, mouse: e.pointerType === 'mouse' }
  s.spin = 0
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}
function move(e) {
  if (!hand || e.pointerId !== hand.id) return
  const dx = e.clientX - hand.x
  const w = viewEl.value.clientWidth || 400
  if (!turning.value && Math.hypot(e.clientX - hand.x0, e.clientY - hand.y0) > 5) turning.value = true
  if (!turning.value) return
  s.to -= (dx / w) * 3.6
  if (hand.mouse) s.tilt = Math.max(-0.4, Math.min(0.3, s.tilt - ((e.clientY - hand.y) / w) * 1.4))
  s.spin = (-(dx / w) * 3.6) / Math.max(8, e.timeStamp - hand.t)
  Object.assign(hand, { x: e.clientX, y: e.clientY, t: e.timeStamp })
  s.touched = performance.now()
  wake()
}
function up(e) {
  if (!hand || e.pointerId !== hand.id) return
  if (!turning.value && e.type === 'pointerup' && props.d.opens) opened.value = !opened.value // a tap closes and opens it
  if (e.timeStamp - hand.t > 90) s.spin = 0
  hand = null
  s.touched = performance.now()
  dropHand()
  wake()
}
function dropHand() { for (const n of ['pointermove', 'pointerup', 'pointercancel']) window.removeEventListener(n, n === 'pointermove' ? move : up) }
function key(e) {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); s.to += e.key === 'ArrowRight' ? -0.35 : 0.35; s.touched = performance.now(); wake() } else if (props.d.opens && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); opened.value = !opened.value; wake() }
}

/* ---- one frame ---- */
function wake() { if (!raf && sm && inView.value && !gone) { s.last = performance.now(); raf = requestAnimationFrame(frame) } }
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(2 - 2 * k, 3) / 2)
function frame(now) {
  raf = 0
  if (!sm || gone) return
  const dt = Math.min(64, Math.max(1, now - s.last))
  s.last = now
  const still = calm()
  const idle = now - s.touched
  if (!hand) {
    s.to += s.spin * dt
    s.spin *= Math.exp(-dt / 420)
    if (Math.abs(s.spin) < 0.00004) s.spin = 0
    if (turning.value && !s.spin && idle > 350) turning.value = false
    // Left alone it goes on: a slow turn, or back to where its labels read best.
    if (props.d.auto_rotate) { if (!still && idle > 900) s.to += dt * 0.00012 } else if (s.touched && idle > 2600) { const home = Math.round(s.to / 6.28319) * 6.28319; s.to += (home - s.to) * (1 - Math.exp(-dt / 620)); s.tilt *= Math.exp(-dt / 620) }
  }
  const k = 1 - Math.exp(-dt / 70)
  s.at += (s.to - s.at) * k
  s.tiltAt += (s.tilt - s.tiltAt) * k
  if (!still && !props.d.auto_rotate) s.drift += dt
  // Turned by hand a model that opens draws itself together a little, so it stays easy to read.
  const want = opened.value ? 1 : 0
  const was = s.open
  s.open = still ? want : Math.max(0, Math.min(1, s.open + (Math.sign(want - s.open) * dt) / 1700))
  if (Math.abs(want - s.open) < 0.002) s.open = want
  if (props.d.opens) { if (was !== s.open || s.dirty) sm.setTime(ease(s.open) * sm.duration * Math.min(100, Math.max(1, Number(props.d.open_share) || 100)) / 100) } else if (sm.moving && !still) sm.play(dt / 1000)
  draw(now)
  s.dirty = false
  if (inView.value) raf = requestAnimationFrame(frame)
}
function draw(now) {
  const b = base.value
  const share = Math.max(30, Math.min(250, Number(phone() ? props.d.size_phone : 100) || 100)) / 100
  const sway = props.d.auto_rotate ? 0 : Math.sin(s.drift / 2600) * 0.07
  sm.setView({ ...b, theta: b.theta + s.at + sway, phi: Math.max(0.2, Math.min(1.56, b.phi + s.tiltAt)), fov: b.fov / share })
  sm.draw(now)
  if (ring.value === 'floor') floor()
  hold()
}

/* ---- the ring on the floor: a circle in the model's own space, so it lies under it from every side ---- */
let floorKey = ''
function floor() {
  const W = viewEl.value.offsetWidth
  const H = viewEl.value.offsetHeight
  const key = [W, H, s.tiltAt.toFixed(3)].join()
  if (key !== floorKey) {
    floorKey = key
    const r0 = sm.reach
    const c = (k, a) => { const p = sm.project(sm.middle[0] + Math.cos(a) * r0 * k, sm.floor, sm.middle[2] + Math.sin(a) * r0 * k); return `${(p[0] * W).toFixed(1)},${(p[1] * H).toFixed(1)}` }
    const round = (k) => 'M' + Array.from({ length: 73 }, (_, i) => c(k, (i / 72) * 6.28319)).join('L')
    let ticks = ''
    for (let i = 0; i < 72; i++) ticks += `M${c(1.28, (i / 72) * 6.28319)}L${c(i % 6 ? 1.3 : 1.34, (i / 72) * 6.28319)}`
    floorPaths.value = [round(1.24), round(0.86), ticks]
  }
  arcEl.value?.style.setProperty('stroke-dashoffset', String((-(s.at + base.value.theta) * 57.3) % 360))
}

/* ---- the labels hold on to the parts ---- */
const signs = []
function hold() {
  const W = viewEl.value.offsetWidth
  const H = viewEl.value.offsetHeight
  if (!W) return
  const box = rootEl.value.getBoundingClientRect()
  labels.value.forEach((l, i) => {
    const el = labelEls[i]
    const g = lineEls[i]
    if (!el || !g) return
    const p = l.part ? sm.pin(l.part) : l.spot ? sm.project(...l.spot.p) : null
    if (!p) { g.style.opacity = 0; return }
    const x = p[0] * W
    const y = p[1] * H
    const dot = g.lastElementChild
    dot.setAttribute('cx', x.toFixed(1))
    dot.setAttribute('cy', y.toFixed(1))
    if (look.value === 'signs') {
      const w = el.offsetWidth
      const h = el.offsetHeight
      const right = x > W / 2
      const tx = Math.max(0, Math.min(W - w, right ? x + 26 - (x + 26 + w > W ? w + 52 : 0) : x - 26 - w < 0 ? x + 26 : x - 26 - w))
      const ty = Math.max(0, Math.min(H - h, y + (y > H / 2 ? 18 : -18 - h)))
      const q = signs[i] || (signs[i] = { x: tx, y: ty })
      q.x += (tx - q.x) * 0.08
      q.y += (ty - q.y) * 0.08
      el.style.transform = `translate3d(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px,0)`
      g.firstElementChild.setAttribute('d', `M${x.toFixed(1)},${y.toFixed(1)}L${(q.x + w / 2 < x ? q.x + w : q.x).toFixed(1)},${(q.y + h / 2).toFixed(1)}`)
      return
    }
    const r = s.boxes?.[i] || ((s.boxes = s.boxes || [])[i] = ((b) => ({ l: b.left - box.left, r: b.right - box.left, b: b.bottom - box.top, t: b.top - box.top, w: b.width }))(el.getBoundingClientRect()))
    if (!r.w) { g.style.display = 'none'; return }
    g.style.display = ''
    const left = (r.l + r.r) / 2 < W / 2
    g.firstElementChild.setAttribute('d', `M${(left ? r.l : r.r).toFixed(1)},${r.b.toFixed(1)}H${(left ? r.r : r.l).toFixed(1)}L${x.toFixed(1)},${y.toFixed(1)}`)
  })
}

async function start() {
  if (sm || gone) return
  try {
    const { createScrollModel } = await import('src/utils/scroll-model.js')
    if (gone || !viewEl.value) return
    const made = await createScrollModel(viewEl.value, props.src, { alt: props.alt, reflection: !!props.d.reflection, shadow: props.d.shadow === true })
    if (gone) { made.dispose(); return }
    made.setView(base.value)
    await made.prepare([''], [['day', 'warm', 'studio'].includes(props.d.light) ? props.d.light : 'day'])
    if (gone) { made.dispose(); return }
    sm = made
    if (calm() && props.d.opens) { opened.value = true; s.open = 1 }
    wake()
    requestAnimationFrame(() => { live.value = true })
  } catch (e) { console.warn('3D model did not start', e) } // its still picture stays
}
onMounted(() => {
  if (!rootEl.value) return
  stops.push(whenNear(rootEl.value, start, '900px 0px'))
  const io = new IntersectionObserver((list) => {
    const e = list[list.length - 1]
    inView.value = e.isIntersecting
    if (e.intersectionRatio > 0.45 && props.d.opens && !s.met) { s.met = true; opened.value = true }
    if (e.isIntersecting) wake()
    else if (raf) { cancelAnimationFrame(raf); raf = 0 }
  }, { threshold: [0, 0.2, 0.46, 0.6] })
  io.observe(rootEl.value)
  const ro = new ResizeObserver(() => { sm?.resize(); s.boxes = null; floorKey = ''; s.dirty = true; wake() })
  ro.observe(rootEl.value)
  stops.push(() => io.disconnect(), () => ro.disconnect(), dropHand)
  document.fonts?.ready.then(() => { s.boxes = null })
})
onBeforeUnmount(() => {
  gone = true
  cancelAnimationFrame(raf)
  for (const f of stops) f()
  sm?.dispose()
  sm = null
})
defineExpose({ s })
</script>

<style>
.m3s { position: relative; width: 100%; height: var(--m3-h, 560px); --m3-accent-c: var(--m3-accent, var(--q-secondary)); isolation: isolate; user-select: none; -webkit-user-select: none; }
.m3s-view { position: absolute; inset: 0; z-index: 1; cursor: grab; touch-action: pan-y pinch-zoom; outline: none; -webkit-tap-highlight-color: transparent; }
.m3s-view:focus-visible { outline: 2px solid var(--m3-accent-c); outline-offset: 2px; border-radius: 12px; }
.m3s.is-turning .m3s-view { cursor: grabbing; }
.m3s-view .m3d-canvas, .m3s-poster { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.m3s-view .m3d-canvas { opacity: 0; transition: opacity .7s ease; }
.m3s.is-live .m3d-canvas { opacity: 1; }
.m3s-poster { object-fit: contain; pointer-events: none; transition: opacity .5s ease .2s; }
.m3s.is-live .m3s-poster { opacity: 0; }
.m3s-floor, .m3s-lines { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; fill: none; }
.m3s-floor { stroke: color-mix(in srgb, currentColor 20%, transparent); stroke-width: 1; opacity: 0; transition: opacity 1s ease; }
.m3s.is-live .m3s-floor { opacity: 1; }
.m3s-floor .m3s-arc { stroke: var(--m3-accent-c); stroke-width: 1.8; stroke-dasharray: 34 326; }
.m3s::before { content: ''; position: absolute; z-index: -1; inset: 34% 8% -4%; background: radial-gradient(50% 50% at 50% 55%, color-mix(in srgb, var(--m3-accent-c) 24%, transparent), transparent); pointer-events: none; }
.m3s-lines { z-index: 2; }
.m3s-lines path { stroke: color-mix(in srgb, currentColor 46%, transparent); stroke-width: 1; }
.m3s-lines circle { fill: var(--m3-accent-c); }
.m3s-lines g, .m3s-labels li { opacity: 0; transition: opacity .35s ease; }
.m3s-labels { position: absolute; inset: 0; z-index: 3; margin: 0; padding: 0; list-style: none; pointer-events: none; }
.m3s-labels strong { display: block; font-size: 17px; font-weight: 700; line-height: 1.25; letter-spacing: -.01em; }
.m3s-kicker, .m3s-body { display: block; font-size: 13px; line-height: 1.4; color: color-mix(in srgb, currentColor 62%, transparent); }
.m3s-hint { position: absolute; z-index: 3; inset-inline-end: 0; top: 0; margin: 0; display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 13px 0 11px; border-radius: 99px; font-size: 12.5px; line-height: 1; color: color-mix(in srgb, currentColor 75%, transparent); background: color-mix(in srgb, currentColor 7%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 14%, transparent); pointer-events: none; }
.m3s-hint svg { width: 14px; height: 14px; fill: none; stroke: var(--m3-accent-c); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }

/* Thin lines: the labels stand in two columns (phones: two above, two under), a line under each goes on to its part. */
.m3s--lines .m3s-labels li { position: absolute; width: min(24%, 230px); padding-bottom: 9px; }
.m3s--lines .at-start { inset-inline-start: 0; }
.m3s--lines .at-end { inset-inline-end: 0; }
.m3s--lines .n-0, .m3s--lines .n-1 { top: 13%; } .m3s--lines .n-2, .m3s--lines .n-3 { top: 41%; } .m3s--lines .n-4, .m3s--lines .n-5 { top: 69%; } .m3s--lines li:nth-child(n+7) { display: none; }
.m3s--lines.is-live.is-open:not(.is-turning) :is(.m3s-lines g, .m3s-labels li) { opacity: 1; transition: opacity .7s ease calc(1.25s + var(--i, 0) * .09s); }
.m3s--lines:not(:has(.m3s-kicker)) .m3s-labels li { padding-bottom: 8px; }
@media (max-width: 767px) {
  .m3s--lines .m3s-labels li { width: 43%; padding-bottom: 7px; }
  .m3s--lines .n-0, .m3s--lines .n-1 { top: 12%; } .m3s--lines .n-2, .m3s--lines .n-3 { top: auto; bottom: 3%; } .m3s--lines li:nth-child(n+5) { display: none; }
  .m3s-labels strong { font-size: 16px; }
  .m3s-kicker, .m3s-body { font-size: 12px; }
}

/* Small signs that hang on the parts and go along with them. */
.m3s--signs .m3s-labels { direction: ltr; }
.m3s--signs .m3s-labels li { position: absolute; top: 0; /*rtl:ignore*/ left: 0; padding: 11px 16px 12px 34px; border-radius: 15px; background: rgba(24, 24, 34, .62); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .13), 0 14px 40px rgba(0, 0, 0, .35); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); color: #fff; white-space: nowrap; will-change: transform; }
.m3s--signs .m3s-labels li::before { content: ''; position: absolute; left: 15px; top: 19px; width: 8px; height: 8px; border-radius: 50%; background: var(--m3-accent-c); }
.m3s--signs .m3s-labels li > * { direction: rtl; }
html:not([dir=rtl]) .m3s--signs .m3s-labels li > * { direction: ltr; }
.m3s--signs .m3s-labels strong { font-size: 14px; }
.m3s--signs .m3s-body { font-size: 12.5px; }
.m3s--signs.is-live :is(.m3s-lines g, .m3s-labels li) { opacity: 1; transition: opacity .8s ease .5s; }
.m3s--signs .m3s-hint { inset-inline: 0; top: auto; bottom: 4px; margin-inline: auto; width: max-content; background: none; box-shadow: none; }

.m3s-around { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
.m3s-around i { grid-area: 1 / 1; aspect-ratio: 1; height: 104%; border-radius: 50%; border: 1px dashed color-mix(in srgb, currentColor 17%, transparent); animation: m3s-round 90s linear infinite; }
.m3s-around i + i { height: 118%; border: 1px solid color-mix(in srgb, currentColor 7%, transparent); animation: none; }
.m3s.is-far .m3s-around i { animation-play-state: paused; }
@keyframes m3s-round { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .m3s-around i { animation: none; } .m3s-lines g, .m3s-labels li { transition: none !important; } }
</style>
