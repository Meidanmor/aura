<template>
  <!-- Follows the scroll: drawn picture by picture where the browser can (src/utils/scroll-film.js), else the <video> is moved. -->
  <canvas v-if="play && filmNow" ref="filmEl" class="sb-bg-video sb-bg-film" aria-hidden="true" />
  <video
      v-else-if="play && video.kind === 'file'"
      ref="videoEl"
      class="sb-bg-video"
      :class="{ 'sb-bg-video--scrub': scrubNow, 'sb-bg-video--wait': !drawn }"
      @loadeddata="firstPicture"
      @playing="firstPicture"
      :src="fileSrc"
      :poster="filePoster || undefined"
      :autoplay="!scrubNow && !still"
      muted
      :loop="!scrubNow && !still"
      playsinline
      disablepictureinpicture
      :preload="scrubNow ? 'auto' : 'metadata'"
      aria-hidden="true"
      tabindex="-1"
  />
  <div v-else-if="play" ref="frameBox" class="sb-bg-video sb-bg-video--embed" aria-hidden="true">
    <iframe
        :src="video.src"
        :style="frameSize"
        :title="t('Background video')"
        tabindex="-1"
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerpolicy="strict-origin-when-cross-origin"
        loading="lazy"
    />
  </div>
  <!-- The film's address stays here for a story without motion (story-still.js): it shows the film's own pictures. -->
  <span
      ref="anchor"
      class="sb-bg-video-anchor"
      hidden
      :data-film="isFilm ? video.src : undefined"
      :data-film-up="(isFilm && video.phone) || undefined"
      :data-film-wide="isFilm && !video.mobile ? '1' : undefined"
      :data-poster="(isFilm && video.poster) || undefined"
      :data-poster-up="(isFilm && video.phonePoster) || undefined"
  />
</template>

<script setup>
/**
 * Muted, looping background video behind a section/block's content — an
 * uploaded file (<video>) or a YouTube / Vimeo embed (<iframe>).
 * Rendered only on the client, after mount: the server markup (and the
 * first paint) shows the poster, which is also the element's CSS
 * background — so nothing shifts when the video starts. Not rendered for
 * visitors who prefer reduced motion, or on phones when the block asks
 * for the poster there. Starts only when its section comes near the screen
 * (a video far down the page isn't downloaded until then) and pauses off it.
 *
 * "Play the background video with the scroll" (a story scene, `scrub`): the
 * video never plays by itself — no autoplay, no loop, no play() here — and
 * src/utils/scroll-scene.js moves it frame by frame with the scroll. The
 * component tells the scene when the <video> appears (event `sb-video`),
 * since it's only drawn once the section is near.
 */
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { canDrawFilm, scrollFilm } from 'src/utils/scroll-film.js'

const props = defineProps({
  // { kind: 'file' | 'youtube' | 'vimeo', src, poster, mobile } from buildBackground()
  video: { type: Object, required: true },
  // Moved by the scroll scene: '' (no), 'all' (every screen), 'wide' (not on phones: the scene is off there).
  scrub: { type: String, default: '' },
})

const UPRIGHT = '(max-width: 1023px) and (orientation: portrait)'
const play = ref(false)
const still = ref(false) // less motion, and no cover picture: the video's first picture, standing
const isFilm = computed(() => props.video?.kind === 'file' && !!props.scrub)
const mobileNow = ref(false)
const upright = ref(false) // a phone or an upright tablet: the film made for them
const videoEl = ref(null)
const frameBox = ref(null)
const frameSize = ref({})
const anchor = ref(null)
const near = ref(false)
const filmEl = ref(null)
// This film can't be drawn here (an older browser, another format): the <video> takes over.
const noFilm = ref(false)
// The video has a picture of its own to show. Until then the poster under it stays: phones show an empty video as a black box.
const drawn = ref(false)
let film = null
let waiting = null
let seen = null
let queries = []
let resizeObserver = null

// Phones may have a film of their own (upright).
const fileSrc = computed(() => (upright.value && props.video?.phone) || props.video?.src)
const filePoster = computed(() => (upright.value && props.video?.phone ? props.video.phonePoster : '') || props.video?.poster)

const scrubNow = computed(() => props.video?.kind === 'file' && (props.scrub === 'all' || (props.scrub === 'wide' && !mobileNow.value)))

const filmNow = computed(() => scrubNow.value && !still.value && !noFilm.value && canDrawFilm())

/**
 * The page first, then its film (2026-12-30): a video of some megabytes used to load together with the page's own
 * scripts and pictures. It waits for the page to finish, or for the first scroll or touch; the poster shows until then.
 */
function afterPage(run) {
  if (document.readyState === 'complete') { run(); return () => {} }
  const signs = ['scroll', 'touchstart', 'pointerdown', 'wheel', 'keydown']
  let timer = 0
  const clean = () => {
    clearTimeout(timer)
    window.removeEventListener('load', soon)
    signs.forEach((n) => window.removeEventListener(n, go, true))
  }
  const go = () => { clean(); run() }
  const soon = () => { timer = setTimeout(go, 300) }
  window.addEventListener('load', soon)
  signs.forEach((n) => window.addEventListener(n, go, { capture: true, passive: true }))
  return clean
}

function endFilm() { film?.destroy(); film = null }
function startFilm() {
  const el = filmEl.value
  if (!el) return
  film = scrollFilm(el, fileSrc.value, { fail: () => { film = null; noFilm.value = true } })
  // The scroll scene moves whatever carries `filmTo` (scroll-scene.js takeVideo).
  el.filmTo = (p) => film?.to(p)
  el.filmAt = () => film?.at?.() ?? null
  el.filmState = () => film?.state()
  el.dispatchEvent(new CustomEvent('sb-video', { bubbles: true }))
}

function decide() {
  if (typeof window === 'undefined' || !window.matchMedia) return
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const mobile = window.matchMedia('(max-width: 767px)').matches
  mobileNow.value = mobile
  upright.value = window.matchMedia(UPRIGHT).matches
  const allowed = !!props.video?.src && (props.video.mobile || !mobile)
  // Less motion: the cover picture; without one, the video stands still on its first picture (any video file since 2026-12-31).
  still.value = reducedMotion && !props.video?.poster && props.video?.kind === 'file'
  play.value = near.value && allowed && (!reducedMotion || still.value)
}

// An iframe can't use object-fit: size the 16:9 player so it covers the
// box (like background-size: cover), centered by CSS.
function fitFrame() {
  const box = frameBox.value
  if (!box) return
  const w = box.clientWidth
  const h = box.clientHeight
  if (!w || !h) return
  const ratio = 16 / 9
  frameSize.value = w / h > ratio
      ? { width: `${w}px`, height: `${Math.ceil(w / ratio)}px` }
      : { width: `${Math.ceil(h * ratio)}px`, height: `${h}px` }
}

function firstPicture() {
  const el = videoEl.value
  if (!el || drawn.value) return
  const show = () => { drawn.value = true }
  // `loadeddata` comes a moment before the picture is on the screen.
  if (typeof el.requestVideoFrameCallback === 'function') el.requestVideoFrameCallback(show)
  setTimeout(show, 250)
}

async function start() {
  await nextTick()
  resizeObserver?.disconnect()
  resizeObserver = null
  endFilm()
  if (filmNow.value) { startFilm(); return }

  if (props.video.kind !== 'file') {
    if (frameBox.value && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(fitFrame)
      resizeObserver.observe(frameBox.value)
    }
    fitFrame()
    return
  }

  const el = videoEl.value
  if (!el) return
  // Autoplay is only allowed when muted; set the property explicitly
  // (the attribute alone isn't reliable in every browser).
  el.muted = true
  if (scrubNow.value) {
    el.pause?.()
    // The scroll scene picks it up from here (it only looked once, before the video was drawn).
    el.dispatchEvent(new CustomEvent('sb-video', { bubbles: true }))
    return
  }
  if (still.value) { el.pause?.(); return }
  el.play?.().catch(() => { /* blocked (e.g. low-power mode): the poster stays */ })
}

onMounted(() => { waiting = afterPage(begin) })

function begin() {
  waiting = null
  queries = ['(prefers-reduced-motion: reduce)', UPRIGHT, '(max-width: 767px)']
      .map((q) => window.matchMedia(q))
  queries.forEach((mq) => mq.addEventListener?.('change', decide))
  const box = anchor.value?.parentElement
  if (box && typeof IntersectionObserver !== 'undefined') {
    seen = new IntersectionObserver((entries) => {
      const on = entries.some((e) => e.isIntersecting)
      if (on && !near.value) { near.value = true; decide() }
      const el = videoEl.value
      if (el && near.value && !scrubNow.value && !still.value) { if (on) el.play?.().catch(() => {}); else el.pause?.() }
    }, { rootMargin: '300px 0px' })
    seen.observe(box)
  } else {
    near.value = true
  }
  decide()
}
onUnmounted(() => {
  waiting?.()
  seen?.disconnect()
  queries.forEach((mq) => mq.removeEventListener?.('change', decide))
  resizeObserver?.disconnect()
  endFilm()
})

watch(fileSrc, () => { noFilm.value = false; drawn.value = false })
watch(() => [props.video?.src, props.video?.mobile, props.scrub], decide)
watch([play, still, fileSrc, () => props.video?.kind, scrubNow, noFilm], ([on]) => { if (on) start(); else endFilm() })
</script>
