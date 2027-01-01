/**
 * Scroll scenes and moving backgrounds (Store builder, 2026-11-22; plan: plans/scroll-scenes.md in the platform notes).
 *
 * A top-level section with "When scrolling" = Move sideways or Play a story is drawn by SectionTemplate as
 *   <div class="sb-scene" v-scene="conf"> <section class="sb-scene-pin"> … </section> </div>
 * The outer box is tall (the pinned screen + the scroll the scene uses, --sc-run); the section inside is
 * `position: sticky` under the header, so the browser holds it in place with no script (smooth on iPhones).
 * This file only measures and, while a scene is near the screen, turns the scroll position into progress
 * (0-1) once per frame and writes transforms / opacity: never anything that makes the browser lay the page out.
 *
 * No animation library: GSAP's licence forbids tools that let people build animations without code, and the
 * native CSS scroll timelines are too new (Firefox 159, iOS 26) and can't count numbers or move videos.
 *
 * Less motion (the device's setting, or "Stop animations" in the accessibility tool): a story's stops become screens one under
 * the other, each with the film's picture of that stop (story-still.js).
 * Off (the section is just a normal section, everything visible): visitors who asked for less motion, phones
 * when the owner chose "A normal section", and a sideways row on phones with "Simpler" (a swipe row, app.css).
 * The server's HTML and visitors without scripts get the CSS state, never a blank.
 *
 * Also here: "Depth While Scrolling" on any section's background (v-bg-depth), the Store builder's "Preview at"
 * message (scene_preview) and the "Tilt toward the mouse" hover effect (installTilt).
 */
import { isEditorMode, isEditorMessage } from './config-loader.js'
import { filmOf, stillStory } from './story-still.js'

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const isPhone = () => window.innerWidth < 768
// Read at the element itself: 0 for an opening the header floats over (app.css .header-opening), the header's height elsewhere.
const headerOffset = (el) => parseFloat(getComputedStyle(el || document.documentElement).getPropertyValue('--qwoo-header-stuck')) || 0

const EASE = {
  smooth: (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
  soft: (k) => 1 - Math.pow(1 - k, 3),
  steady: (k) => k,
  bouncy: (k) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2) },
}
const SPEED = { slow: 1.5, normal: 1, fast: 0.7 }

/* ------------------------------------------------------------------ */
/* One loop for every scene and moving background on the page          */
/* ------------------------------------------------------------------ */

const scenes = new Set()
const depths = new Set()
const watchers = new Set()
let frame = 0
let frameAt = 0
let installed = false
let io = null

function drawAll() {
  frame = 0
  for (const s of scenes) if (s.near) { s.update(); ownSwipes(s) }
  for (const d of depths) if (d.near) d.update()
  for (const w of watchers) if (w.near) w.update()
}
let fallback = 0
const FILM_MS = 7000 // the shortest time a film that follows the scroll may take from end to end

function schedule() {
  // A frame asked for while the tab was in the background (or a throttled frame) may never come: ask again
  // after a moment, and draw from a timer if no frame came at all, so a scene never stays at a stale point.
  if (frame && performance.now() - frameAt < 250) return
  if (frame) cancelAnimationFrame(frame)
  frameAt = performance.now()
  frame = requestAnimationFrame(drawAll)
  clearTimeout(fallback)
  fallback = setTimeout(() => { if (frame) { cancelAnimationFrame(frame); drawAll() } }, 150)
}
// "Settle on a step": when scrolling stops between two steps of a story, glide to the nearest one.
let idle = 0
let settling = false
let lastY = 0
let wentDown = true
function onScroll() {
  const y = window.scrollY
  if (Math.abs(y - lastY) > 1) { wentDown = y > lastY; lastY = y }
  schedule()
  clearTimeout(idle)
  if (!settling && !gliding) idle = setTimeout(settle, touching ? 1e6 : listening ? 90 : 180)
}

/* "Carries on by itself" (scene_carry, 2026-12-30): one scroll, swipe or key takes the shopper to the story's next stop, at the
   story's own pace, and back; from the last stop on to the section after it. A wheel and an up / down swipe that start on the story
   are taken over while it fills the screen (2026-12-30, owner: "every scroll takes me to the next item"; before, one hard swipe ran
   past several stops). Sideways swipes, pinches and a zoomed page stay the browser's. */
let gliding = null
let touching = false
let wheelAt = 0
let wheelSize = 0
let wheelLock = false
const TOUCHES = ['touchstart', 'touchmove', 'touchend', 'touchcancel']
let listening = false
/** These listeners are here only while a story that carries on by itself is on the page: a wheel listener that may stop the scroll slows every scroll. */
function carryListeners() {
  let want = false
  for (const s of scenes) {
    if (s.conf.carry) want = true
    if (s.conf.carry && !s.swipeOff) s.swipeOff = swipeOn(s)
    else if (!s.conf.carry && s.swipeOff) { s.swipeOff(); s.swipeOff = null }
  }
  if (want === listening) return
  listening = want
  const on = want ? 'addEventListener' : 'removeEventListener'
  window[on]('wheel', onWheel, { passive: false })
  window[on]('keydown', onKey)
  for (const t of TOUCHES) window[on](t, onTouch, { passive: true })
  window.visualViewport?.[on]('resize', schedule)
  if (!want) { stopGlide(); touching = false }
}
const carryScene = () => { for (const s of scenes) if (s.near && !s.off && s.conf.carry) { const top = s.el.getBoundingClientRect().top - s.header; if (top <= 2 && top > -s.run - 2) return s } return null }
/** Told to the browser itself, not only asked for in touchmove: a phone that is busy when the finger lands (the first touch of a fresh page)
    doesn't wait for the script, scrolls on its own and runs past every stop (owner's coffee store, 2026-12-31). Only the ways this story
    carries on are taken; sideways, pinches and a zoomed page stay the browser's. Safari doesn't know pan-up / pan-down: nothing is set there. */
function ownSwipes(s) {
  let ways = ''
  if (s.conf.carry && !s.held && !((window.visualViewport?.scale || 1) > 1.01) && carryScene() === s) {
    const up = canCarry(s, -1)
    const down = canCarry(s, 1)
    if (up || down) ways = `pan-x${up ? '' : ' pan-up'}${down ? '' : ' pan-down'} pinch-zoom`
  }
  if (s.ways === ways) return
  s.ways = ways
  s.el.style.touchAction = ''
  if (ways) s.el.style.touchAction = ways
}
/** One swipe = one stop. The listeners sit on the story itself, never on the page: a touch listener that may stop the scroll slows it. */
let swipe = null
let swipedAt = 0
function swipeOn(s) {
  const el = s.el
  const move = (e) => {
    if (!swipe || swipe.s !== s) return
    if (e.touches.length > 1) { swipe = null; return }
    const x = e.touches[0].clientX - swipe.x
    const y = e.touches[0].clientY - swipe.y
    if (!swipe.way) {
      if (Math.abs(x) < 3 && Math.abs(y) < 3) return
      const way = y < 0 ? 1 : -1
      // Not cancelable = the browser scrolls already, or (ownSwipes) it knows it may not and doesn't ask.
      if (Math.abs(x) >= Math.abs(y) || (!e.cancelable && !s.ways) || !canCarry(s, way)) { swipe = null; return }
      swipe.way = way
    }
    if (e.cancelable) e.preventDefault()
    if (!swipe.done && y * -swipe.way > 18) { swipe.done = true; swipedAt = performance.now(); carryOn(s, swipe.way) }
  }
  const start = (e) => {
    const own = e.target.closest?.('.q-menu, .q-dialog, .q-drawer, [data-own-scroll], input, textarea, select')
    const zoomed = (window.visualViewport?.scale || 1) > 1.01
    swipe = e.touches.length === 1 && !own && !zoomed && s.conf.carry && carryScene() === s ? { s, x: e.touches[0].clientX, y: e.touches[0].clientY, way: 0, done: false } : null
  }
  // A swipe that began on a card or a button never opens it.
  const click = (e) => { if (performance.now() - swipedAt < 450 && e.detail) { e.preventDefault(); e.stopPropagation() } }
  const end = () => { if (swipe?.done) swipedAt = performance.now(); swipe = null }
  el.addEventListener('touchstart', start, { passive: true })
  el.addEventListener('touchmove', move, { passive: false })
  el.addEventListener('touchend', end, { passive: true })
  el.addEventListener('touchcancel', end, { passive: true })
  el.addEventListener('click', click, true)
  return () => {
    el.removeEventListener('touchstart', start)
    el.removeEventListener('touchmove', move)
    el.removeEventListener('touchend', end)
    el.removeEventListener('touchcancel', end)
    el.removeEventListener('click', click, true)
  }
}
/** Is there something that way: another stop, or (down) the section after the story? */
/** A short story (Length ÷ Steps under a third of a screen) ends at its last stop: from there the page scrolls on as usual, by the shopper's own
    hand (owner, 2026-12-31: "after it's done, the user will be able to continue the scroll normally"). A longer one is carried on to the next section. */
const freeEnd = (s) => s.run / s.steps() < window.innerHeight * 0.34
const canCarry = (s, way) => s.nextStop(way) != null || (way > 0 && !freeEnd(s) && s.progress() < 0.999)
/** To the next stop that way; from the last one on to the section after the story. Asked again on the way: one stop further once most of the way is done, or back. */
function carryOn(s, way) {
  const g = gliding
  let next
  if (g && g.s === s) {
    if (g.way === way && (g.goal == null || g.k < 0.55)) return
    next = g.way === way ? Math.round(g.goal * s.steps() + way) : null
    next = next == null ? s.nextStop(way) : next < 0 ? 0 : next > s.steps() - 1 ? null : next / s.steps()
  } else next = s.nextStop(way)
  if (next != null) glideTo(s, next)
  else if (way > 0 && !freeEnd(s)) glideOut(s)
}
/** Where the section after a story starts, right under the header (with the row that only opens after the story: AppHeader.vue measures it). */
function afterScene(el) {
  const under = document.querySelector('header.header-over') ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--qwoo-header-stuck')) || 0 : 0
  return window.scrollY + el.getBoundingClientRect().top + el.offsetHeight - under
}
function glideOut(s) { glideY(s, afterScene(s.el), null) }
function stopGlide() { if (gliding) { cancelAnimationFrame(gliding.raf); gliding = null } }
/** A story's skip button: the page glides on to what comes after the story. The film doesn't race by: the picture on screen
    stands still and slides away, as if the story ended right here (owner, 2026-12-30). Any touch, wheel or key stops the glide. */
export function skipScene(e) { skipStory(e.currentTarget.closest('.sb-scene')) }
/** The same for a link inside a story to a section further down (useAnchorSpy.js): `target` is that section, `under` what stays on screen above it. */
export function skipStory(box, target = null, under = 0) {
  const s = [...scenes].find((x) => x.el === box)
  if (!box) return
  stopGlide()
  const top = () => window.scrollY + box.getBoundingClientRect().top
  if (s) {
    s.held = true
    s.skip?.classList.remove('is-on')
    s.chapters?.classList.remove('is-on')
    window.scrollTo({ top: Math.ceil(top() - s.header + s.run), behavior: 'instant' })
  }
  const from = window.scrollY
  const after = afterScene(box)
  const to = target ? Math.max(after, target.getBoundingClientRect().top + window.scrollY - under) : after
  const g = { raf: 0, way: 1, at: performance.now() }
  gliding = g
  const stops = ['wheel', 'touchstart', 'keydown']
  const end = () => {
    if (gliding === g) stopGlide()
    for (const n of stops) window.removeEventListener(n, end)
    // The story catches up with the scroll once it's out of sight, or when the shopper takes over.
    if (s) { s.held = false; s.p = -1 }
    schedule()
  }
  for (const n of stops) window.addEventListener(n, end, { passive: true })
  const time = 1250
  const start = performance.now()
  const step = (now) => {
    if (gliding !== g) return
    const k = clamp((now - start) / time)
    const y = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(2 - 2 * k, 3) / 2
    window.scrollTo({ top: from + (to - from) * y, behavior: 'instant' })
    if (k < 1) g.raf = requestAnimationFrame(step)
    else end()
  }
  g.raf = requestAnimationFrame(step)
}
function glideTo(s, p) { glideY(s, Math.max(0, window.scrollY + s.el.getBoundingClientRect().top - s.header + clamp(p) * s.run), clamp(p)) }
// A long step (a film that walks from stop to stop) starts and lands softly and keeps one pace between: never more than half again as fast as its average.
const softRide = (k) => {
  const a = 0.3; const b = 0.4; const top = 1 / (1 - a / 2 - b / 2)
  const ramp = (q) => q * q * q - q * q * q * q / 2
  if (k < a) return top * a * ramp(k / a)
  if (k < 1 - b) return top * (a / 2 + k - a)
  return 1 - top * b * ramp((1 - k) / b)
}
function glideY(s, to, goal) {
  stopGlide()
  const from = window.scrollY
  const dist = Math.abs(to - from)
  if (dist < 2) return
  const one = s.run / s.steps()
  // A step longer than about a screen of scrolling takes its time (Length ÷ Steps): 1.9 seconds, up to 3.2.
  // Speed (scene_speed): Slow takes 1.45 times as long at one even pace, Fast three quarters of the time.
  const pace = s.conf.speed === 'slow' ? 1.45 : s.conf.speed === 'fast' ? 0.75 : 1
  const slow = Math.min(1.7, Math.max(1, Math.sqrt(one / window.innerHeight / 1.2)))
  const time = pace * Math.min(2600 * slow, Math.max(700, 1900 * slow * Math.sqrt(dist / one)))
  const g = { raf: 0, way: to > from ? 1 : -1, at: performance.now(), s, goal, k: 0, y: from }
  gliding = g
  const start = performance.now()
  const step = (now) => {
    if (gliding !== g) return
    // Something else moved the page a good way (a tap at the top of an iPhone, a link, Back): the glide lets go instead of
    // pulling it back to a stop the shopper has left (2026-12-30).
    if (Math.abs(window.scrollY - g.y) > window.innerHeight * 0.3) { gliding = null; onScroll(); return }
    const k = clamp((now - start) / time)
    g.k = k
    // Leaves quickly, lands softly.
    const e = slow > 1.15 || pace > 1 ? softRide(k) : k < 0.28 ? 4.7 * k * k : 1 - 1.692 * Math.pow(1 - k, 3)
    window.scrollTo({ top: from + (to - from) * clamp(e), behavior: 'instant' })
    g.y = window.scrollY
    if (k < 1) g.raf = requestAnimationFrame(step)
    else { gliding = null; schedule() }
  }
  g.raf = requestAnimationFrame(step)
}
function onWheel(e) {
  if (e.ctrlKey || e.defaultPrevented || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
  const s = carryScene()
  if (!s) return
  // A menu, drawer or list that scrolls inside itself keeps its wheel.
  if (e.target.closest?.('.q-menu, .q-dialog, .q-drawer, [data-own-scroll]')) return
  const way = e.deltaY > 0 ? 1 : -1
  const now = performance.now()
  const size = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 30 : 1)
  const fresh = now - wheelAt > 170 || size > wheelSize * 1.7 + 12
  wheelAt = now
  wheelSize = size
  if (gliding) {
    e.preventDefault()
    if (way !== gliding.way && now - gliding.at > 250 && s.nextStop(way) != null) { wheelLock = true; carryOn(s, way) }
    return
  }
  // Above the first stop (or past the end): the page scrolls on as usual, but not with what is left of the same push.
  if (!canCarry(s, way)) { if (wheelLock && !fresh) e.preventDefault(); else wheelLock = false; return }
  e.preventDefault()
  if (wheelLock && !fresh) return
  wheelLock = true
  carryOn(s, way)
}
function onKey(e) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, textarea, select, [contenteditable], .q-dialog, .q-menu')) return
  const way = e.key === 'PageDown' || e.key === 'ArrowDown' || (e.key === ' ' && !e.shiftKey) ? 1 : e.key === 'PageUp' || e.key === 'ArrowUp' || (e.key === ' ' && e.shiftKey) ? -1 : 0
  if (!way || (e.key === ' ' && e.target.closest?.('button, a, [role=button]'))) return
  const s = carryScene()
  if (!s || !canCarry(s, way)) return
  e.preventDefault()
  if (!gliding) carryOn(s, way)
}
function onTouch(e) {
  touching = e.type === 'touchstart' || (e.type === 'touchmove') || e.touches?.length > 0
  // A finger on the story doesn't stop the ride (its next swipe says where to); anywhere else, or on the way out of it, it does.
  if (e.type === 'touchstart') { if (!gliding?.s || !gliding.s.el.contains(e.target) || carryScene() !== gliding.s) stopGlide(); clearTimeout(idle) }
  if (!touching) { clearTimeout(idle); idle = setTimeout(settle, 90) }
}

function settle() {
  const c = carryScene()
  if (c && !gliding && !touching) {
    const p = c.progress()
    const n = c.steps()
    const last = (n - 1) / n
    if (p > last + 0.002) { if (!wentDown) glideTo(c, last); return }
    // The way the shopper was going; a hair's breadth goes back to where it was.
    const at = p * n
    const target = wentDown ? (at % 1 < 0.04 ? Math.floor(at) : Math.ceil(at)) : (at % 1 > 0.96 ? Math.ceil(at) : Math.floor(at))
    if (Math.abs(target / n - p) * c.run > 2) glideTo(c, target / n)
    return
  }
  for (const s of scenes) {
    if (!s.near || s.off || s.conf.carry || !s.conf.snap || s.conf.mode !== 'story') continue
    const p = s.progress()
    if (p <= 0.001 || p >= 0.999) continue
    const n = s.steps()
    const target = (Math.min(n - 1, Math.floor(p * n)) + 0.5) / n
    if (Math.abs(target - p) * s.run < 24) continue
    settling = true
    s.scrollTo(target, true)
    setTimeout(() => { settling = false }, 700)
    return
  }
}
function remeasureAll() {
  for (const s of scenes) s.measure()
  for (const d of depths) d.measure()
  for (const w of watchers) w.measure?.()
  schedule()
}
let resizeTimer = 0
function install() {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('scroll', onScroll, { passive: true })
  // Only width changes re-measure: an iPhone's address bar changes the height while scrolling.
  let lastW = window.innerWidth
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
      if (window.innerWidth !== lastW || !isPhone()) { lastW = window.innerWidth; remeasureAll() } else schedule()
    }, 120)
  }, { passive: true })
  window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', remeasureAll)
  document.fonts?.ready?.then(remeasureAll)
  window.addEventListener('message', onEditorMessage)
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const item = e.target.__scScene || e.target.__scDepth || e.target.__scWatch
        if (!item) continue
        item.near = e.isIntersecting
        item.onNear?.(e.isIntersecting)
      }
      schedule()
    }, { rootMargin: '50% 0px 50% 0px' })
  }
}
function watchNear(el, item) {
  item.near = !io
  if (io) io.observe(el)
}

/* ------------------------------------------------------------------ */
/* A scene                                                              */
/* ------------------------------------------------------------------ */

class Scene {
  constructor(el, conf) {
    this.el = el
    this.conf = conf || {}
    this.near = false
    this.off = true
    this.p = -1
    this.step = 0
    el.__scScene = this
    // Re-measure only when a watched box really changes size (observe() itself reports once: that one is skipped).
    this.sizes = new WeakMap()
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver((entries) => {
      let changed = false
      for (const e of entries) {
        const key = Math.round(e.contentRect.width) + 'x' + Math.round(e.contentRect.height)
        if (this.sizes.has(e.target) && this.sizes.get(e.target) !== key) changed = true
        this.sizes.set(e.target, key)
      }
      if (changed) this.soon()
    }) : null
    // Only keyboard focus moves the page (2026-12-01, gchlim): Chrome focuses a card's link on mousedown, and scrolling
    // then made the row jump under the pointer, so the first click never opened the product.
    this.pointerAt = 0
    this.onPointer = () => { this.pointerAt = performance.now() }
    el.addEventListener('pointerdown', this.onPointer, true)
    this.onFocus = (e) => this.focusInto(e.target)
    el.addEventListener('focusin', this.onFocus)
    // SectionBgVideo draws its <video> only once the section is near: it says so, and the scene takes it then.
    this.onVideo = () => { if (this.conf.video && !this.off) { this.takeVideo(); this.p = -1; schedule() } }
    el.addEventListener('sb-video', this.onVideo)
    // The Store builder changes blocks while the preview is open: find them again.
    if (isEditorMode() && typeof MutationObserver !== 'undefined') {
      this.mo = new MutationObserver(() => this.soon())
      this.mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-sc'] })
    }
    this.measure()
  }

  watch(target) {
    if (!this.ro || this.watched === target) return
    if (this.watched) this.ro.unobserve(this.watched)
    this.ro.observe(target)
    this.watched = target
  }

  soon() {
    if (this.pending && performance.now() - this.pendingAt < 250) return
    if (this.pending) cancelAnimationFrame(this.pending)
    this.pendingAt = performance.now()
    this.pending = requestAnimationFrame(() => { this.pending = 0; this.measure(); schedule() })
  }

  measure() {
    const el = this.el
    const c = this.conf
    this.pin = el.firstElementChild
    this.inner = this.pin?.querySelector(':scope > .sb-inner') || null
    if (!this.pin || !this.inner) return
    const phone = isPhone()
    // Hidden on this screen (hide_on: display none) = no scene, no tall empty box, no video.
    const hidden = !this.pin.getClientRects().length
    const off = hidden || reduced() || (phone && c.phone === 'off') || (c.mode === 'sideways' && phone && c.phone === 'simple')
    // Everything is measured before anything is written: a measure after a write makes the browser style the whole page again.
    const top = el.getBoundingClientRect().top
    const rtl = getComputedStyle(el).direction === 'rtl'
    const header = headerOffset(el)
    const stage = off || el.classList.contains('sc-off') ? 0 : this.pin.offsetHeight
    // A story without motion: its stops one under the other. Built once; measured again only when something in it changed.
    const still = off && !hidden && c.mode === 'story' && reduced() && !(phone && c.phone === 'off') && this.inner.classList.contains('sc-layers')
    const layers = still ? [...this.inner.querySelectorAll(':scope > .sb-block:not([aria-hidden=true])')] : []
    const film = still && c.video ? filmOf(this.pin) : { src: '', poster: '' }
    const key = still ? JSON.stringify([film, this.steps(), !!c.carry, layers.map((n) => n.dataset.sc || '')]) : ''
    if (still && this.still?.key === key) return
    this.reset()
    this.video = null
    this.off = off
    el.classList.toggle('sc-off', off)
    el.classList.toggle('sc-still', still)
    el.classList.toggle('sc-still-film', still && !!(film.src || film.poster))
    // The opening came in by itself on the first paint (app.css .sc-t0): it stays as it is until it goes. Said before the
    // script takes over: said after it, the browser saw a moment without it and played the opening again (2026-12-31).
    if (!off && !this.seen && c.mode === 'story' && this.inner.querySelector('.sc-t0') && top > header - (stage || window.innerHeight) * (Number(c.length) || 3) * 0.01) el.classList.add('sc-early')
    // From here the script draws every block; the CSS-only first state (later blocks hidden) stops.
    el.classList.toggle('sc-live', !off)
    if (off) {
      el.style.removeProperty('--sc-run')
      if (this.watched) { this.ro?.unobserve(this.watched); this.watched = null }
      if (still) {
        const n = this.steps()
        this.still = stillStory(this.inner, [...this.inner.querySelectorAll(':scope > .sb-block')].map((box) => ({ el: box, ...(box.dataset.sc ? parseItem(box.dataset.sc) : { f: 0, t: 1 }) })), Array.from({ length: n }, (x, i) => (c.carry ? i : i + 0.5) / n), film)
        this.still.key = key
        if (this.near) this.still.draw()
      }
      return
    }
    this.rtl = rtl
    this.header = header
    this.stage = stage || this.pin.offsetHeight || window.innerHeight
    if (c.mode === 'sideways') {
      // The row's own width minus what the screen shows: how far it moves.
      this.travel = Math.max(0, this.inner.scrollWidth - this.pin.clientWidth)
      const fits = this.travel < 8
      el.classList.toggle('sc-fits', fits)
      this.run = fits ? 0 : Math.round(this.travel * (SPEED[c.speed] || 1))
      // Depth items: where each sits in the row (layout position, not moved by transforms), and how far it may drift:
      // never more than the gap to its neighbours, so a slower or faster card never covers another or leaves a hole.
      const gap = parseFloat(getComputedStyle(this.inner).columnGap) || 16
      this.drift = Math.max(6, Math.min(48, gap * 0.9))
      this.items = [...this.inner.querySelectorAll(':scope > .sb-block[data-sc-speed]')].map((n) => ({ el: n, speed: n.dataset.scSpeed, center: n.offsetLeft + n.offsetWidth / 2 }))
      this.innerLeft = this.inner.offsetLeft
      // Cards pushed sideways by transforms count as off-screen for lazy loading, so their pictures started only as
      // they slid in (empty dark cards, 2026-11-30). The row is in view now: load them all.
      if (!fits) for (const img of this.inner.querySelectorAll('img[loading="lazy"]:not([aria-hidden="true"])')) img.loading = 'eager'
      this.watch(this.inner)
    } else {
      const len = Math.min(24, Math.max(1, Number(c.length) || 3)) * (phone && c.phone === 'simple' ? 0.7 : 1)
      this.run = Math.round(this.stage * len)
      const all = [...el.querySelectorAll('[data-sc]')].map((n) => ({ el: n, o: parseItem(n.dataset.sc) }))
      for (const it of all) if (it.o.c) it.nums = numberNodes(it.el)
      // "By itself": played in time once the story gets there. Blocks "with the box around it" play together with that box.
      this.timed = all.filter((it) => it.o.p === 'time')
      const boxed = all.filter((it) => it.o.p === 'box')
      for (const it of this.timed) it.kids = boxed.filter((k) => k.el.parentElement?.closest('[data-sc*=\'"p":"time"\']') === it.el)
      this.masks = [...this.timed, ...boxed].filter((it) => it.o.i === 'words' || it.o.i === 'letters')
      this.items = all.filter((it) => !it.o.p)
      this.chapters = el.querySelector(':scope > .sb-scene-pin > :is(.sb-chapters, .sb-choices)')
      this.dots = [...el.querySelectorAll('.sb-scene-dots > i')]
      this.skip = el.querySelector(':scope > .sb-scene-pin > .sb-scene-skip')
      // The skip button goes when the closing texts and buttons come in: there is nothing left to skip.
      this.skipTo = Math.min(0.92, Math.max(0, ...all.filter((it) => it.o.t >= 1 && it.o.f > 0.5).map((it) => it.o.f)) || 0.92)
      this.watch(this.pin)
    }
    // A short story that carries on by itself lets go of the screen right at its last stop (freeEnd): no stretch where nothing moves.
    const held = c.carry && c.mode === 'story' && freeEnd(this) ? Math.round(this.run * (this.steps() - 1) / this.steps()) : this.run
    el.style.setProperty('--sc-run', `${held}px`)
    if (c.video) this.takeVideo()
    this.bg = c.bgm && c.bgm !== 'none' ? c.bgm : ''
    this.p = -1
    this.top = top
    this.seen = true
    // Drawn at once: a frame later is one frame with every text of the story on screen (seen as a flash, and the
    // closing heading counted as the page's main content in speed tests, 2026-12-30).
    this.update()
    this.top = null
    ownSwipes(this)
    this.maskSoon()
  }

  /** Cuts the words of the stops that aren't on screen, one text at a time while the phone has nothing else to do. */
  maskSoon() {
    if (this.masking || !this.masks?.some(waiting)) return
    this.masking = true
    const next = () => {
      this.masking = false
      const it = this.masks?.find(waiting)
      if (it) maskWords(it.el, it.o.i)
      this.maskSoon()
    }
    if (typeof requestIdleCallback === 'function') requestIdleCallback(next)
    else setTimeout(next, 120)
  }

  /** Near the screen (the page's one observer says so). */
  onNear(on) { if (on) this.still?.draw() }

  reset() {
    this.still?.destroy()
    this.still = null
    if (this.inner) this.inner.style.transform = ''
    for (const it of this.items || []) {
      it.el.style.opacity = ''; it.el.style.transform = ''; it.el.style.filter = ''; it.el.style.clipPath = ''
      it.el.removeAttribute('aria-hidden')
      if (it.nums) for (const n of it.nums) n.node.nodeValue = n.text
    }
    this.pin?.style.removeProperty('--sc-bgt')
    this.pin?.style.removeProperty('--sc-bgf')
    this.items = []
    for (const it of this.timed || []) for (const k of [it, ...(it.kids || [])]) { k.el.classList.remove('sc-in'); k.el.removeAttribute('aria-hidden'); cancelAnimationFrame(k.raf); if (k.nums) for (const n of k.nums) n.node.nodeValue = n.text }
    this.timed = []
    this.chapter = null
  }

  steps() { return Math.min(16, Math.max(1, Math.round(Number(this.conf.steps)) || 4)) }

  /** The next stop that way (0-1), or null past the ends. */
  nextStop(way) {
    const n = this.steps()
    const at = this.progress() * n
    const next = way > 0 ? Math.floor(at + 0.03) + 1 : Math.ceil(at - 0.03) - 1
    return next < 0 || next > n - 1 ? null : next / n
  }

  progress() {
    if (!this.run) return 0
    const top = this.top ?? this.el.getBoundingClientRect().top
    return clamp((this.header - top) / this.run)
  }

  /**
   * A drawn film never runs faster than this (owner, 2026-12-30): after a hard flick the whole scene, its cards too,
   * glides to where the scroll is instead of racing there. The page itself scrolls as always: never slow the finger.
   * Off screen (a link, Back, a reload further down) it is there at once.
   */
  glide(to) {
    if (this.conf.carry || !this.video?.filmTo || this.p < 0) { this.glideAt = 0; return to }
    const now = performance.now()
    const dt = Math.min(100, now - (this.glideAt || now))
    this.glideAt = now
    const box = this.pin.getBoundingClientRect()
    if (box.bottom <= 0 || box.top >= window.innerHeight) { this.glideAt = 0; return to }
    const left = to - this.p
    // A little faster the further behind it is.
    let most = (dt / FILM_MS) * (1 + 2 * Math.abs(left))
    // The film falls behind on a slow phone: the cards wait for it.
    const film = this.video.filmAt?.()
    if (film != null && (this.p - film) * Math.sign(left) > 0.04) most *= 0.3
    if (Math.abs(left) <= most) { this.glideAt = 0; return to }
    schedule()
    return this.p + Math.sign(left) * most
  }

  update() {
    if (this.off || !this.inner || this.held) return
    const p = this.glide(this.progress())
    if (Math.abs(p - this.p) < 0.0005) return
    this.p = p
    // Only on the bar that shows it: a value on the section is passed down to every block of the story, and the browser
    // then restyles all of them in every picture (25 ms a picture with eleven stops, 2026-12-30).
    this.pin.querySelector(':scope > .sb-scene-line > b')?.style.setProperty('--sc-p', p.toFixed(4))
    if (this.chapters) { const n = this.steps(); this.chapters.querySelector('.sb-chapters__fill')?.style.setProperty('--sc-ch', clamp(p * n / (n - 1 || 1)).toFixed(4)) }
    if (this.conf.mode === 'sideways') this.drawRow(p)
    else this.drawStory(p)
    if (this.bg) this.drawBg(p)
    if (this.conf.video) this.scrub(p)
  }

  /** "Play the background video with the scroll": the pinned section's own <video> (drawn late, see onVideo). */
  takeVideo() {
    // A film drawn on a canvas (scroll-film.js) needs no seeking: it's only told where the scroll is.
    const v = this.pin?.querySelector(':scope > canvas.sb-bg-film') || this.pin?.querySelector(':scope > video.sb-bg-video') || null
    this.video = v
    if (!v || v.filmTo) return
    v.pause?.()
    v.loop = false
    v.autoplay = false
    v.muted = true
    if (v.__scTaken) return
    v.__scTaken = true
    v.addEventListener('loadedmetadata', () => { if (this.video === v) { this.p = -1; schedule() } })
    v.addEventListener('seeked', () => { if (this.video === v) this.seekNext() })
    // iPhones may not load anything (or show no frame on seeks) until the video has played once: one muted, inline
    // play that stops at once. Only for this video, only once.
    if (v.readyState < 2 && typeof v.play === 'function') {
      v.__scPriming = true
      const done = () => { v.__scPriming = false; v.pause(); this.seekNext() }
      try {
        const r = v.play()
        if (r && typeof r.then === 'function') r.then(done, () => { v.__scPriming = false })
        else done()
      } catch { v.__scPriming = false }
    }
  }

  scrub(p) {
    if (!this.video) this.takeVideo()
    const v = this.video
    if (!v) return
    this.videoAt = p
    if (v.filmTo) { v.filmTo(p); return }
    if (!v.seeking) this.seekNext()
  }

  /** One seek at a time: the next one waits for 'seeked', then goes to wherever the scroll is by then. */
  seekNext() {
    const v = this.video
    if (!v || v.filmTo || v.__scPriming || v.seeking || this.videoAt == null) return
    const d = v.duration
    if (!d || !Number.isFinite(d)) return
    const at = clamp(this.videoAt) * Math.max(0, d - 0.05)
    if (Math.abs(v.currentTime - at) < 0.02) return
    if (!v.paused) v.pause()
    v.currentTime = at
  }

  drawRow(p) {
    const dir = this.rtl ? 1 : -1
    const x = dir * p * this.travel
    this.inner.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`
    for (const it of this.items) {
      // Slower / faster: a drift by the card's distance from the middle of the screen (2026-11-22: it grew with the
      // whole row before, hundreds of pixels on phones, and cards covered each other).
      const rel = this.innerLeft + x + it.center - this.pin.clientWidth / 2
      const depth = clamp(rel * 0.12, -this.drift, this.drift)
      const extra = it.speed === 'fixed' ? -x : it.speed === 'slower' ? -depth : it.speed === 'faster' ? depth : 0
      it.el.style.transform = extra ? `translate3d(${extra.toFixed(1)}px,0,0)` : ''
    }
  }

  drawStory(p) {
    const steps = this.steps()
    const step = Math.min(steps, Math.floor(p * steps) + 1)
    if (step !== this.step) {
      this.step = step
      this.dots?.forEach((d, i) => d.classList.toggle('on', i + 1 === step))
    }
    const sign = this.rtl ? -1 : 1
    for (const it of this.items) drawItem(it, p, sign)
    for (const it of this.timed) {
      const on = p >= it.o.f - 0.0005 && (p < it.o.t || it.o.t >= 1)
      if (on === it.on) continue
      it.on = on
      const early = it.el.classList.contains('sc-t0') && this.el.classList.contains('sc-early')
      if (on && !early) cutNow([it, ...it.kids])
      for (const k of [it, ...it.kids]) playItem(k, on)
      if (early && !on) { this.el.classList.remove('sc-early'); setTimeout(() => this.maskSoon(), 800) }
    }
    if (this.chapters) this.drawChapters(p, steps)
    this.skip?.classList.toggle('is-on', p > 0.04 && p < this.skipTo)
  }

  /** The chapters' rail (SceneChapters.vue): which name is on, the film's clock. */
  drawChapters(p, steps) {
    const at = this.conf.carry ? Math.min(steps - 1, Math.floor(p * steps + 0.5)) : this.step - 1
    if (at !== this.chapter) {
      this.chapter = at
      for (const n of this.chapters.querySelectorAll('[data-step]')) {
        const on = Number(n.dataset.step) === at
        n.classList.toggle('on', on)
        n.classList.toggle('past', Number(n.dataset.step) < at)
        if (n.tagName === 'BUTTON') { if (on) n.setAttribute('aria-current', 'step'); else n.removeAttribute('aria-current') }
        if (on && n.dataset.ink) this.chapters.style.setProperty('--ch-ink', n.dataset.ink)
        if (on && n.dataset.no) { const c = this.chapters.querySelector('.sb-chapters__no'); if (c) c.textContent = n.dataset.no }
      }
      this.named = !!this.chapters.querySelector('button.on')
    }
    // Gone before the film's last bit, where it hands over to the next section.
    this.chapters.classList.toggle('is-on', this.named && p < 1 - 0.45 / steps)
    // nodeValue, never textContent: a new text node makes the browser check every :has() rule again (900 blocks a picture).
    const clock = this.chapters.querySelector('.sb-chapters__clock')
    if (clock) { const f = Math.round(p * steps * 48); const two = (x) => String(x).padStart(2, '0'); if (clock.firstChild) clock.firstChild.nodeValue = `00:00:${two(Math.floor(f / 24))}:${two(f % 24)}` }
  }

  drawBg(p) {
    const s = this.pin.style
    switch (this.bg) {
      case 'zoom_in': s.setProperty('--sc-bgt', `scale(${(1 + 0.25 * p).toFixed(4)})`); break
      case 'zoom_out': s.setProperty('--sc-bgt', `scale(${(1.25 - 0.25 * p).toFixed(4)})`); break
      case 'move_up': s.setProperty('--sc-bgt', `translate3d(0,${(6 - 12 * p).toFixed(2)}%,0) scale(1.15)`); break
      case 'move_down': s.setProperty('--sc-bgt', `translate3d(0,${(-6 + 12 * p).toFixed(2)}%,0) scale(1.15)`); break
      case 'move_side': s.setProperty('--sc-bgt', `translate3d(${((this.rtl ? -1 : 1) * (6 - 12 * p)).toFixed(2)}%,0,0) scale(1.15)`); break
      case 'blur_in': s.setProperty('--sc-bgf', `blur(${(12 * (1 - p)).toFixed(1)}px)`); s.setProperty('--sc-bgt', 'scale(1.06)'); break
      case 'darken': s.setProperty('--sc-bgf', `brightness(${(1 - 0.6 * p).toFixed(3)})`); break
    }
  }

  /** Keyboard: a card in the row that gets focus scrolls the page to where the row shows it. */
  focusInto(target) {
    if (this.off || this.conf.mode !== 'sideways' || !this.travel) return
    if (performance.now() - this.pointerAt < 500) return
    try { if (!target.matches(':focus-visible')) return } catch { /* old browsers: keep following focus */ }
    if (!target.closest?.('.sb-scene-pin > .sb-inner > .sb-block')) return
    // The focused card itself, not the whole block (a Products Grid is one block: every card went to the same spot).
    const b = target.getBoundingClientRect()
    const pin = this.pin.getBoundingClientRect()
    if (b.width && b.left >= pin.left && b.right <= pin.right) return
    const r = this.inner.getBoundingClientRect()
    // Its distance from the row's start edge (the row's own movement cancels out).
    const dist = this.rtl ? r.right - b.right : b.left - r.left
    this.scrollTo(clamp((dist - this.pin.clientWidth * 0.1) / this.travel), false)
  }

  scrollTo(p, smooth) {
    const top = window.scrollY + this.el.getBoundingClientRect().top - this.header + clamp(p) * this.run
    window.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' })
  }

  /** A chapter's name was pressed: near ones are travelled to, far ones are cut to (the film would race by). */
  goTo(p) {
    if (Math.abs(p - this.progress()) * this.steps() <= 1.5) glideTo(this, p)
    else { stopGlide(); this.scrollTo(p, false) }
  }

  destroy() {
    this.swipeOff?.()
    this.swipeOff = null
    if (gliding?.s === this) stopGlide()
    this.reset()
    this.masks = null
    this.ro?.disconnect()
    this.mo?.disconnect()
    io?.unobserve(this.el)
    this.el.removeEventListener('focusin', this.onFocus)
    this.el.removeEventListener('pointerdown', this.onPointer, true)
    this.el.removeEventListener('sb-video', this.onVideo)
    cancelAnimationFrame(this.pending)
    delete this.el.__scScene
    scenes.delete(this)
    carryListeners()
  }
}

/* A block in a story: "f,t,i,o,w,e,c,…" packed by SectionTemplate (scItem). */
function parseItem(text) {
  let o = {}
  try { o = JSON.parse(text || '{}') } catch { o = {} }
  const f = clamp((Number(o.f) || 0) / 100)
  const t = clamp((Number.isFinite(Number(o.t)) ? Number(o.t) : 100) / 100)
  return {
    f, t: Math.max(t, f + 0.01),
    p: o.p || '', i: o.i || 'fade', o: o.o || 'same', w: o.w || 'none', e: EASE[o.e] ? o.e : 'smooth', c: !!o.c,
    mx: Number(o.mx) || 0, my: Number(o.my) || 0, s0: Number(o.s0) || 100, s1: Number(o.s1) || 100, r: Number(o.r) || 0, fo: Number(o.fo) || 0, d: Number(o.d) || 0, at: o.at || '',
  }
}

/** How a block looks while it comes in or goes out: `a` 0 = in place, 1 = fully away. */
function away(kind, a, out, sign, t) {
  switch (kind) {
    case 'rise': t.y += out ? -48 * a : 48 * a; break
    case 'drop': t.y += out ? 48 * a : -48 * a; break
    case 'from_start': case 'to_start': t.x += -80 * a * sign; break
    case 'from_end': case 'to_end': t.x += 80 * a * sign; break
    case 'grow': t.s *= out ? 1 + 0.25 * a : 1 - 0.25 * a; break
    case 'shrink': t.s *= out ? 1 - 0.25 * a : 1 + 0.25 * a; break
    case 'blur': t.b += 12 * a; break
    case 'turn': t.r += (out ? 12 : -12) * a; break
    case 'flip': t.rx += 70 * a; break
    case 'wipe_up': t.clip = `inset(${(100 * a).toFixed(1)}% 0 0 0)`; t.noFade = true; break
    case 'wipe_side': t.clip = sign > 0 ? `inset(0 ${(100 * a).toFixed(1)}% 0 0)` : `inset(0 0 0 ${(100 * a).toFixed(1)}%)`; t.noFade = true; break
  }
}
const OUT_AS_IN = { from_start: 'to_start', from_end: 'to_end' }

/** A block that plays by itself: app.css does the moving (.sc-t / .sc-in), numbers count here. */
function playItem(it, on) {
  const el = it.el
  el.classList.toggle('sc-in', on)
  if (on) el.removeAttribute('aria-hidden')
  else el.setAttribute('aria-hidden', 'true')
  if (!it.nums) return
  cancelAnimationFrame(it.raf)
  if (!on) return
  const wait = Number(it.o.d) || 0
  for (const n of it.nums) n.node.nodeValue = n.fill(0)
  const t0 = performance.now() + wait
  const step = (now) => {
    const k = clamp((now - t0) / 1500)
    const e = 1 - Math.pow(1 - k, 4)
    for (const n of it.nums) n.node.nodeValue = k >= 1 ? n.text : n.fill(e)
    if (k < 1) it.raf = requestAnimationFrame(step)
  }
  it.raf = requestAnimationFrame(step)
}

/** Words that wait to be cut: not the ones on screen (cutting them would play them again). */
const waiting = (it) => !it.el.__scMasked && !it.el.classList.contains('sc-in')
/** A stop that comes before its turn in maskSoon(): cut now, with one look at the page so the words start from below. */
function cutNow(items) {
  const cut = items.filter((it) => (it.o.i === 'words' || it.o.i === 'letters') && !it.el.__scMasked)
  for (const it of cut) maskWords(it.el, it.o.i)
  if (cut.length) void cut[0].el.offsetWidth
}

/** Each word (or letter) in a little window of its own, so it can rise into it. Texts stay readable: the block keeps its text as a label. */
function maskWords(el, kind) {
  if (el.__scMasked) return
  el.__scMasked = true
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim() && !n.parentElement.closest('button, svg, style, script, .q-btn, .sc-w') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) })
  const nodes = []
  while (walker.nextNode() && nodes.length < 60) nodes.push(walker.currentNode)
  // Joined scripts (Arabic) can't be cut into letters.
  const letters = kind === 'letters' && !/[\u0600-\u06ff]/.test(el.textContent)
  // Cut up, Latin words would run backwards on a right-to-left page: a paragraph without Hebrew or Arabic goes left to right, on its own side.
  for (const box of new Set(nodes.map((n) => n.parentElement.closest('h1, h2, h3, h4, h5, h6, p, li, div')))) {
    if (!box || !/[a-z]/i.test(box.textContent) || /[\u0590-\u06ff]/.test(box.textContent)) continue
    const css = getComputedStyle(box)
    if (css.direction !== 'rtl') continue
    const side = css.textAlign === 'start' ? 'right' : css.textAlign === 'end' ? 'left' : css.textAlign
    box.style.direction = 'ltr'
    box.style.textAlign = side
  }
  let i = 0
  const heading = nodes[0]?.parentElement.closest('h1, h2, h3, h4, h5, h6')
  if (letters && heading) heading.setAttribute('aria-label', heading.textContent.trim())
  for (const n of nodes) {
    const f = document.createDocumentFragment()
    for (const part of n.nodeValue.split(/(\s+)/)) {
      if (!part) continue
      if (/^\s+$/.test(part)) { f.append(part); continue }
      const w = document.createElement('span')
      w.className = 'sc-w'
      for (const bit of letters ? Array.from(part) : [part]) {
        const s = document.createElement('span')
        s.className = 'sc-wi'
        s.style.setProperty('--wi', i++)
        s.textContent = bit
        w.append(s)
      }
      f.append(w)
    }
    n.replaceWith(f)
  }
  el.style.setProperty('--wn', i)
}

/**
 * "Opens from a small circle to the full screen": before its start only a small round piece shows, on the spot of the block
 * named in Open From (a small empty box in a line of text, for example). Then it grows until it fills the section.
 */
function drawOpen(it, p) {
  const o = it.o
  const el = it.el
  if (!it.hole) {
    const w = el.offsetWidth
    const h = el.offsetHeight
    let x = w / 2
    let y = h / 2
    let r = Math.min(w, h) * 0.05
    const pin = el.closest('.sb-scene-pin')
    const mark = o.at && pin ? pin.querySelector('#' + CSS.escape(o.at)) : null
    if (mark) {
      el.style.transform = ''
      const a = mark.getBoundingClientRect()
      const b = el.getBoundingClientRect()
      if (a.width) { x = a.left - b.left + a.width / 2; y = a.top - b.top + a.height / 2; r = Math.min(a.width, a.height) / 2 }
    }
    it.hole = { w, h, x, y, r }
  }
  const { w, h, x, y, r } = it.hole
  const k = clamp((p - o.f) / Math.max(0.01, o.t - o.f))
  const e = k * k * (3 - 2 * k)
  const cx = x + (w / 2 - x) * e
  const cy = y + (h / 2 - y) * e
  // Reaches the corners a little before its end.
  const full = Math.hypot(w, h) / 2 + 4
  const now = r * Math.pow(full / r, Math.pow(k, 0.92))
  // The picture itself is further away while the circle is small.
  const s = 0.42 + 0.58 * e
  const shift = (v, half) => v - half * s
  el.style.transformOrigin = '0 0'
  el.style.transform = k >= 1 ? '' : `translate3d(${shift(cx, w / 2).toFixed(1)}px,${shift(cy, h / 2).toFixed(1)}px,0) scale(${s.toFixed(4)})`
  el.style.clipPath = k >= 1 ? '' : `circle(${(now / s).toFixed(1)}px at 50% 50%)`
  el.classList.toggle('sc-open-full', k >= 1)
}

function drawItem(it, p, sign) {
  const o = it.o
  const el = it.el
  if (o.w === 'open') { drawOpen(it, p); return }
  const span = o.t - o.f
  const d = Math.min(0.08, span / 3)
  let k = 1
  let phase = ''
  if (o.f > 0 && p < o.f) { k = 0; phase = 'in' } else if (o.f > 0 && p < o.f + d) { k = (p - o.f) / d; phase = 'in' } else if (o.t < 1 && p >= o.t) { k = 0; phase = 'out' } else if (o.t < 1 && p > o.t - d) { k = (o.t - p) / d; phase = 'out' }
  const e = EASE[o.e](clamp(k))
  const t = { x: 0, y: 0, s: 1, r: 0, rx: 0, b: 0, clip: '', noFade: false }
  let opacity = 1
  if (phase) {
    let kind = phase === 'in' ? o.i : (o.o === 'same' ? (OUT_AS_IN[o.i] || o.i) : o.o)
    if (kind === 'none') opacity = k > 0 ? 1 : 0
    else {
      away(kind, 1 - e, phase === 'out', sign, t)
      opacity = t.noFade ? (k > 0 ? 1 : 0) : e
    }
  }
  // While shown: from its start to its end.
  const q = EASE.smooth(clamp((p - o.f) / span))
  switch (o.w) {
    case 'drift_up': t.y += -50 * q; break
    case 'drift_down': t.y += 50 * q; break
    case 'drift_side': t.x += 50 * q * sign; break
    case 'grow': t.s *= 1 + 0.12 * q; break
    case 'shrink': t.s *= 1 - 0.1 * q; break
    case 'zoom_out': t.s *= 2.2 + (1 - 2.2) * q; break
    case 'turn': t.r += 12 * q; break
    // Draws itself from the start side as the page scrolls; a first piece is there before the story begins.
    case 'draw': t.clip = `inset(0 ${sign > 0 ? `${(78 * (1 - q)).toFixed(1)}% 0 0` : `0 0 ${(78 * (1 - q)).toFixed(1)}%`})`; break
    case 'custom':
      t.x += o.mx * q * sign; t.y += o.my * q
      t.s *= (o.s0 + (o.s1 - o.s0) * q) / 100
      t.r += o.r * q
      opacity *= 1 - (o.fo / 100) * q
      break
  }
  el.style.opacity = opacity >= 0.999 ? '' : opacity.toFixed(3)
  const moved = t.x || t.y || t.s !== 1 || t.r || t.rx
  el.style.transform = moved ? `translate3d(${t.x.toFixed(1)}px,${t.y.toFixed(1)}px,0)${t.rx ? ` perspective(800px) rotateX(${t.rx.toFixed(1)}deg)` : ''} scale(${t.s.toFixed(4)}) rotate(${t.r.toFixed(2)}deg)` : ''
  el.style.filter = t.b ? `blur(${t.b.toFixed(1)}px)` : ''
  el.style.clipPath = t.clip
  // Texts that aren't on screen are only faded: still in the page for Google and screen readers' reading order.
  const hidden = opacity < 0.05 || (t.clip && k <= 0)
  if (hidden !== it.hidden) { it.hidden = hidden; if (hidden) el.setAttribute('aria-hidden', 'true'); else el.removeAttribute('aria-hidden') }
  if (it.nums) {
    const c = clamp((p - o.f) / Math.max(0.02, span * 0.4))
    for (const n of it.nums) n.node.nodeValue = n.fill(c)
  }
}

/** "Count numbers up": the text nodes of a block that hold numbers, with a way to write them at a fraction. */
function numberNodes(root) {
  const out = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const re = /\d[\d,.\u00a0]*/g
  for (let node = walker.nextNode(); node && out.length < 12; node = walker.nextNode()) {
    const text = node.nodeValue
    if (!/\d/.test(text)) continue
    const parts = []
    let last = 0
    for (const m of text.matchAll(re)) {
      const raw = m[0].replace(/[.,\u00a0]+$/, '')
      const decimals = (raw.match(/[.,](\d{1,2})$/) || [])[1]?.length || 0
      const value = parseFloat(decimals ? raw.replace(/[,\u00a0](?=\d{3})/g, '').replace(',', '.') : raw.replace(/[^\d]/g, ''))
      parts.push(text.slice(last, m.index), { value, decimals, sep: /\d[,\u00a0]\d{3}/.test(raw) ? raw.match(/\d([,\u00a0])\d{3}/)[1] : '' })
      last = m.index + raw.length
    }
    parts.push(text.slice(last))
    out.push({
      node, text,
      fill: (k) => parts.map((x) => {
        if (typeof x === 'string') return x
        const v = x.value * k
        let s = x.decimals ? v.toFixed(x.decimals) : String(Math.round(v))
        if (x.sep) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, x.sep)
        return s
      }).join(''),
    })
  }
  return out
}

/* ------------------------------------------------------------------ */
/* Depth While Scrolling (any section's background)                     */
/* ------------------------------------------------------------------ */

class Depth {
  constructor(el, level) {
    this.el = el
    this.level = level
    el.__scDepth = this
    this.measure()
  }
  measure() {
    this.amount = reduced() ? 0 : (this.level === 'strong' ? (isPhone() ? 0.13 : 0.18) : 0.08)
    // The picture layer reaches this far past the section's top and bottom (% of the section's height): always more
    // than the furthest it moves, so its edge never shows (Strong moved past the old fixed 14%).
    const spare = (this.amount || 0.12) + 0.02
    this.el.style.setProperty('--sc-depth-spare', `${(spare * 100).toFixed(1)}%`)
    this.el.style.setProperty('--sc-depth-scale', (1 + 2 * spare).toFixed(3))
  }
  update() {
    if (!this.amount) { this.el.style.removeProperty('--sc-bgy'); return }
    const r = this.el.getBoundingClientRect()
    const vh = window.innerHeight
    const t = clamp((r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2), -1, 1)
    // In pixels of the section's own height (a % of the taller layer moved further than its spare).
    this.el.style.setProperty('--sc-bgy', `${(t * this.amount * r.height).toFixed(1)}px`)
  }
  destroy() {
    io?.unobserve(this.el)
    this.el.style.removeProperty('--sc-bgy')
    this.el.style.removeProperty('--sc-depth-spare')
    this.el.style.removeProperty('--sc-depth-scale')
    delete this.el.__scDepth
    depths.delete(this)
  }
}

/* ------------------------------------------------------------------ */
/* The Store builder's "Preview at" (a story's strip)                   */
/* ------------------------------------------------------------------ */

function onEditorMessage(e) {
  if (!isEditorMessage(e) || e.data?.type !== 'scene_preview') return
  const id = String(e.data.id || '')
  for (const s of scenes) {
    if (s.el.dataset.sceneId !== id) continue
    if (s.off) { s.el.scrollIntoView({ block: 'start' }); return }
    s.scrollTo(Number(e.data.progress) || 0, false)
    schedule()
    return
  }
}

/* ------------------------------------------------------------------ */
/* Other scroll-driven parts (the 3D Model block's scroll story)        */
/* ------------------------------------------------------------------ */

/**
 * Runs update() once a frame while el is near the screen and the page scrolls (the same one listener and frame as the
 * scenes), and measure() on a width change. Returns a stop function.
 */
export function watchScroll(el, { update, measure } = {}) {
  if (typeof window === 'undefined' || !el) return () => {}
  install()
  const w = { el, near: false, update: update || (() => {}), measure }
  el.__scWatch = w
  watchers.add(w)
  watchNear(el, w)
  schedule()
  return () => {
    io?.unobserve(el)
    watchers.delete(w)
    delete el.__scWatch
  }
}

/**
 * "Words light up as you scroll" (entrance animation light_up, 2026-12-23): each word goes from faint and soft to clear as
 * the text crosses the screen, and back. Follows the visitor's own scroll and never holds the page. Texts keep their
 * place and are always readable by screen readers (only opacity / blur change). `off` puts the text back.
 */
export function lightUp(el, off = false) {
  if (typeof window === 'undefined' || !el) return
  el.__scLight?.()
  delete el.__scLight
  if (off || reduced()) return
  splitWords(el)
  const words = [...el.querySelectorAll('.sb-w')]
  if (!words.length) return
  const last = new Array(words.length).fill(-1)
  // Phones: light only. A soft edge on every changing word is painted again on every frame.
  const soft = window.innerWidth >= 768
  const update = () => {
    const r = el.getBoundingClientRect()
    const vh = window.innerHeight
    // Starts when its top is 88% down the screen, all lit when its bottom is 56% down (long texts: a little more scroll).
    const from = vh * 0.88
    const p = clamp((from - r.top) / (r.height + vh * 0.32))
    const reach = 5 // words that are changing at the same time
    const head = p * (words.length + reach)
    for (let i = 0; i < words.length; i++) {
      const k = clamp((head - i) / reach)
      if (Math.abs(k - last[i]) < 0.02 && k !== 0 && k !== 1) continue
      if (k === last[i]) continue
      last[i] = k
      words[i].style.opacity = k >= 1 ? '' : (0.14 + 0.86 * k).toFixed(3)
      if (soft) words[i].style.filter = k >= 1 || k <= 0 ? '' : `blur(${(5 * (1 - k)).toFixed(1)}px)`
    }
  }
  const stop = watchScroll(el, { update })
  el.__scLight = () => { stop(); for (const w of words) { w.style.opacity = ''; w.style.filter = '' } }
}
/** Words of a text block in their own spans (a heading's come from the server already: HeadingBlock.vue). */
function splitWords(el) {
  if (el.querySelector('.sb-w')) return
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim() && !n.parentElement.closest('button, svg, style, script, .q-btn') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) })
  const nodes = []
  while (walker.nextNode() && nodes.length < 60) nodes.push(walker.currentNode)
  for (const n of nodes) {
    const f = document.createDocumentFragment()
    for (const part of n.nodeValue.split(/(\s+)/)) {
      if (!part) continue
      if (/^\s+$/.test(part)) { f.append(part); continue }
      const s = document.createElement('span')
      s.className = 'sb-w'
      s.textContent = part
      f.append(s)
    }
    n.replaceWith(f)
  }
}

/**
 * Section effects that don't hold the page (Layout → When scrolling, 2026-12-23):
 *  grow   "Opens to the full screen": comes in as a rounded card and grows to the edges by the time it reaches the header.
 *  under  "The next section slides over it": CSS sticky does it (app.css .sb-under); here only how far up a section taller than
 *         the screen has to be before it stays, and the shade that falls on it as it's covered.
 */
export const vSectionMove = {
  mounted(el, binding) {
    el.__scMove = sectionMove(el, binding.value)
  },
  updated(el, binding) {
    if (binding.value === binding.oldValue) return
    el.__scMove?.()
    el.__scMove = sectionMove(el, binding.value)
  },
  unmounted(el) { el.__scMove?.() },
}
function sectionMove(el, kind) {
  if (!['grow', 'under'].includes(kind) || typeof window === 'undefined') return () => {}
  const target = kind === 'under' ? el.firstElementChild : el
  if (!target) return () => {}
  let header = 0
  let h = 0
  const clean = () => { target.style.clipPath = ''; target.style.removeProperty('--un-top'); target.style.removeProperty('--un-dim') }
  const measure = () => {
    header = headerOffset()
    h = target.offsetHeight
    if (kind === 'under') target.style.setProperty('--un-top', `${Math.min(header, window.innerHeight - h).toFixed(0)}px`)
  }
  const update = () => {
    if (reduced()) { clean(); return }
    const vh = window.innerHeight
    if (kind === 'grow') {
      const top = target.getBoundingClientRect().top
      const k = EASE.soft(clamp((vh * 0.95 - top) / (vh * 0.95 - header)))
      const a = 1 - k
      target.style.clipPath = a < 0.002 ? '' : `inset(${(a * 7).toFixed(2)}% ${(a * 9).toFixed(2)}% ${(a * 4).toFixed(2)}% round ${(a * 48).toFixed(1)}px)`
    } else {
      // The wrapper's bottom edge is where the next section has come to.
      const covered = clamp((vh - (el.getBoundingClientRect().bottom - vh)) / vh)
      target.style.setProperty('--un-dim', (covered * 0.55).toFixed(3))
    }
  }
  measure()
  const stop = watchScroll(el, { update, measure })
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (Math.abs(target.offsetHeight - h) > 2) { measure(); schedule() } }) : null
  ro?.observe(target)
  return () => { stop(); ro?.disconnect(); clean() }
}

/** Asks for one more frame (a part whose state changed without a scroll). */
export const redrawScroll = () => { if (typeof window !== 'undefined') schedule() }

/* ------------------------------------------------------------------ */
/* Directives                                                           */
/* ------------------------------------------------------------------ */

export const vScene = {
  mounted(el, binding) {
    install()
    const s = new Scene(el, binding.value)
    scenes.add(s)
    carryListeners()
    watchNear(el, s)
    schedule()
  },
  updated(el, binding) {
    const s = el.__scScene
    if (!s) return
    const next = JSON.stringify(binding.value || {})
    if (next !== s.confText) { s.confText = next; s.conf = binding.value || {}; carryListeners() }
    s.soon()
  },
  unmounted(el) { el.__scScene?.destroy() },
}

export const vBgDepth = {
  mounted(el, binding) {
    if (!binding.value) return
    install()
    const d = new Depth(el, binding.value)
    depths.add(d)
    watchNear(el, d)
    schedule()
  },
  updated(el, binding) {
    const d = el.__scDepth
    if (d && !binding.value) d.destroy()
    else if (d) { d.level = binding.value; d.measure(); schedule() } else if (binding.value) vBgDepth.mounted(el, binding)
  },
  unmounted(el) { el.__scDepth?.destroy() },
}

/* ------------------------------------------------------------------ */
/* Tilt toward the mouse (Hover Effect: tilt), computers only           */
/* ------------------------------------------------------------------ */

let tiltOn = false
export function installTilt() {
  if (tiltOn || typeof window === 'undefined') return
  tiltOn = true
  if (!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return
  let current = null
  let next = null
  let raf = 0
  const draw = () => {
    raf = 0
    if (!next) return
    const { el, x, y } = next
    el.style.transform = `perspective(900px) rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 7).toFixed(2)}deg)`
  }
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || reduced()) return
    const el = e.target.closest?.('.sb-hover-tilt')
    if (el !== current) {
      if (current) { current.style.transform = ''; current.classList.remove('sc-tilting') }
      current = el
      if (el) el.classList.add('sc-tilting')
    }
    if (!el) { next = null; return }
    const r = el.getBoundingClientRect()
    next = { el, x: clamp((e.clientX - r.left) / r.width) - 0.5, y: clamp((e.clientY - r.top) / r.height) - 0.5 }
    if (!raf) raf = requestAnimationFrame(draw)
  }, { passive: true })
  document.addEventListener('pointerleave', () => { if (current) { current.style.transform = ''; current.classList.remove('sc-tilting'); current = null } }, true)
}
