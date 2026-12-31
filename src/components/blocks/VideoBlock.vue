<template>
  <!-- Plays with the scroll (2026-12-14): a tall box, the video held under the header while it scrolls by;
       the scroll sets the video's time, scrolling up plays it back. -->
  <div v-if="scrub" ref="rootEl" class="video-block video-block--scrub" :class="[fillClasses, { 'vb-alpha': alpha, 'vb-lined': line, 'vb-still': calm && !captions.length }]" :style="cssVars">
    <div class="vb-stage">
      <div class="video-block__frame">
        <video
            ref="videoEl"
            class="video-block__media"
            :src="playSrc"
            :poster="(!alpha && posterSrc) || undefined"
            muted
            playsinline
            preload="auto"
            disablepictureinpicture
            :aria-label="d.title || t('Video')"
        />
        <!-- A transparent background: the file itself (colours above their mask) is never shown; each frame is
             drawn here. The cover image stands in until the first one (and where the browser can't draw). -->
        <template v-if="alpha">
          <img v-if="posterSrc && !drawn" :src="posterSrc" alt="" class="vb-alpha__pic" decoding="async" />
          <canvas v-show="!(calm && posterSrc)" :key="fileSrc" ref="canvasEl" class="vb-alpha__pic" aria-hidden="true" />
        </template>
      </div>
      <div v-if="captions.length || line" class="vb-caps" :class="`vb-look-${capLook}`">
        <div v-for="(c, i) in captions" :key="i" class="vb-cap" :class="{ on: i === active }" :aria-hidden="i === active ? undefined : 'true'">
          <p v-if="c.kicker" class="vb-kicker" :class="kickerText.class" :style="kickerText.style">{{ c.kicker }}</p>
          <h3 v-if="c.title" class="vb-title" :class="titleText.class" :style="titleText.style">{{ c.title }}</h3>
          <p v-if="c.body" class="vb-body" :class="bodyText.class" :style="bodyText.style">{{ c.body }}</p>
        </div>
        <!-- "Progress Line": how far the video is, in one place while the texts change. -->
        <div v-if="line" class="vb-line" aria-hidden="true"><i ref="lineEl" /></div>
      </div>
    </div>
  </div>
  <div v-else-if="hasVideo" class="video-block" :style="cssVars">
    <div class="video-block__frame">
      <!-- YouTube / Vimeo: a lightweight cover until the visitor presses play
           (the players are heavy), unless autoplay is on. -->
      <template v-if="embedId">
        <iframe
            v-if="playing"
            class="video-block__media"
            :src="embedSrc"
            :title="d.title || t('Video')"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowfullscreen
            loading="lazy"
            referrerpolicy="strict-origin-when-cross-origin"
        />
        <button
            v-else
            type="button"
            class="video-block__cover"
            :aria-label="d.title ? t('Play video: {title}', { title: d.title }) : t('Play video')"
            @click="playing = true"
        >
          <img v-if="coverSrc" :src="coverSrc" :alt="''" class="video-block__media" loading="lazy" decoding="async" />
          <span class="video-block__play" aria-hidden="true">
            <q-icon :name="matPlayArrow" size="40px" />
          </span>
        </button>
      </template>

      <!-- Uploaded file or direct file URL -->
      <video
          v-else
          ref="plainEl"
          class="video-block__media"
          :src="fileSrc"
          :poster="posterSrc || undefined"
          :controls="d.controls !== false"
          :autoplay="!!d.autoplay && !calm"
          :muted="!!d.autoplay"
          :loop="!!d.loop"
          playsinline
          preload="metadata"
          :aria-label="d.title || t('Video')"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { matPlayArrow } from '@quasar/extras/material-icons'
import { setResponsiveVar, toCssLength, alignToFlex, asResponsive } from 'src/composables/useSectionStyle.js'
import { youtubeId, vimeoId, youtubeThumbnail } from 'src/utils/video-embed.js'
import { watchScroll } from 'src/utils/scroll-scene.js'
import { alphaCanvas } from 'src/utils/alpha-video.js'
import { uploadsHere } from 'src/utils/uploads-address.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'

const props = defineProps({
  data: { type: Object, required: true },
  blockId: { type: String, default: '' },
})

const d = computed(() => props.data.data || {})
const source = computed(() => d.value.source || 'youtube')

const embedId = computed(() => {
  if (source.value === 'youtube') return youtubeId(d.value.url)
  if (source.value === 'vimeo') return vimeoId(d.value.url)
  return ''
})

const posterSrc = computed(() => d.value.poster?.url || '')
const coverSrc = computed(() => posterSrc.value
    || (source.value === 'youtube' ? youtubeThumbnail(embedId.value) : ''))

const fileSrc = computed(() => {
  if (source.value === 'file') return d.value.video_file?.url || ''
  // A file on this site or the WP backend (the plugin enforces that; the
  // CSP media-src would block anything else anyway).
  if (source.value === 'url') return /^(https?:\/\/|\/(?!\/))/i.test(d.value.url || '') ? d.value.url : ''
  return ''
})

const hasVideo = computed(() => !!(embedId.value || fileSrc.value))

// Autoplay skips the cover (browsers only allow muted autoplay).
const playing = ref(!!d.value.autoplay)
watch(() => d.value.autoplay, (v) => { playing.value = !!v })

const embedSrc = computed(() => {
  const id = embedId.value
  const auto = 1 // a click or autoplay setting both mean "start now"
  const muted = d.value.autoplay ? 1 : 0
  const loop = d.value.loop ? 1 : 0
  const controls = d.value.controls === false ? 0 : 1
  if (source.value === 'youtube') {
    const params = new URLSearchParams({ autoplay: auto, mute: muted, loop, controls, rel: 0, playsinline: 1 })
    if (loop) params.set('playlist', id) // YouTube only loops a playlist
    return `https://www.youtube-nocookie.com/embed/${id}?${params}`
  }
  const params = new URLSearchParams({ autoplay: auto, muted, loop, controls, dnt: 1 })
  return `https://player.vimeo.com/video/${id}?${params}`
})

/* ---------------- plays with the scroll ---------------- */

// Only an uploaded file or a file address can follow the scroll (YouTube / Vimeo can't be seeked smoothly).
const scrub = computed(() => !!d.value.scroll_play && !embedId.value && !!fileSrc.value)
// "The Video Has A Transparent Background": a file with its mask under the picture (src/utils/alpha-video.js).
const alpha = computed(() => scrub.value && !!d.value.video_alpha)
const captions = computed(() => (Array.isArray(d.value.captions) ? d.value.captions : []).filter((c) => c && (c.title || c.body || c.kicker)))
const line = computed(() => scrub.value && !!d.value.scroll_line)
const capLook = computed(() => (['card', 'caption', 'big'].includes(d.value.caption_look) ? d.value.caption_look : 'card'))
// Screens of scrolling the whole video takes (the stage itself is one of them).
const LEN = { short: 2, normal: 3.5, long: 6 }
const kickerText = computed(() => textStyle(d.value, tsKeys('kicker')))
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('body')))

const rootEl = ref(null)
const videoEl = ref(null)
const canvasEl = ref(null)
const plainEl = ref(null)
const lineEl = ref(null)
const drawn = ref(false)
let painter = null
// Less motion (the device's setting, or Stop animations in the accessibility tool): the film stands on its cover, or its first picture.
// Owner, 2026-12-31: the device's setting counts again (from 2026-12-15 the film moved with the scroll anyway).
const calm = ref(false)
let motion = null
const calmNow = () => { calm.value = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches }
const active = ref(0)
let header = 0
let want = -1 // the time the scroll asks for; set when the last seek finished (no pile of seeks)
let seeking = false
let seekAt = 0
let late = 0
let primed = false
let stop = null

// The shown time eases toward the scroll (a few frames), so a fast flick doesn't jump; one seek at a time.
let cur = -1
let raf = 0
function seek() {
  if (raf || want < 0) return
  raf = requestAnimationFrame(step)
}
function step() {
  raf = 0
  const v = videoEl.value
  if (!v || !(v.duration > 0)) return
  if (cur < 0) cur = want
  const gap = want - cur
  cur = Math.abs(gap) < 0.0015 ? want : cur + gap * 0.3
  // A phone may lose a "seeked" (the file swapped meanwhile, a busy decoder): don't wait for it forever.
  if (seeking && performance.now() - seekAt > 600) onSeeked()
  if (!seeking) {
    const to = Math.min(v.duration - 0.04, cur * v.duration)
    if (Math.abs(v.currentTime - to) > 0.008) {
      seeking = true
      seekAt = performance.now()
      v.currentTime = to
    }
  }
  if (cur !== want || seeking) raf = requestAnimationFrame(step)
}
function onSeeked() {
  seeking = false
  paint()
  if (!painter) return
  clearTimeout(late) // some phones hand over the new frame only a moment later
  late = setTimeout(paint, 150)
}
function paint() {
  const v = videoEl.value
  if (!painter || !v || (calm.value && posterSrc.value)) return
  if (painter.draw(v)) drawn.value = true
}
// The frame a seek lands on may reach the screen a moment after "seeked": drawn again when it does.
function onFrame() {
  if (!painter) return
  paint()
  videoEl.value?.requestVideoFrameCallback?.(onFrame)
}
function measure() {
  header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--qwoo-header-stuck')) || 0
}
function update() {
  const root = rootEl.value
  const stage = root?.firstElementChild
  if (!root || !stage) return
  const run = root.offsetHeight - stage.offsetHeight
  const prog = run > 0 ? Math.min(1, Math.max(0, (header - root.getBoundingClientRect().top) / run)) : 0
  const n = captions.value.length
  if (n) active.value = Math.min(n - 1, Math.floor(prog * n))
  want = calm.value ? 0 : prog
  if (lineEl.value) lineEl.value.style.width = `${(prog * 100).toFixed(2)}%`
  seek()
}
// iPhone Safari shows no frame for a seek until the video has played once: a muted play + pause at the start.
function prime() {
  const v = videoEl.value
  if (!v || primed) return
  primed = true
  v.addEventListener('seeked', onSeeked)
  v.addEventListener('loadedmetadata', () => { seeking = false; seek() })
  const p = v.play?.()
  if (p && p.then) p.then(() => { v.pause(); seek() }).catch(() => {})
  else v.pause?.()
}
function start() {
  if (stop || !scrub.value || !rootEl.value) return
  if (alpha.value && canvasEl.value) {
    painter = alphaCanvas(canvasEl.value)
    const v = videoEl.value
    v?.addEventListener('loadeddata', paint)
    v?.requestVideoFrameCallback?.(onFrame)
    paint() // already loaded (the switch turned on in the Store builder): no event comes
  }
  prime()
  stop = watchScroll(rootEl.value, { update, measure })
}
function end() {
  stop?.()
  stop = null
  if (raf) cancelAnimationFrame(raf)
  clearTimeout(late)
  raf = 0
  cur = -1
  const v = videoEl.value
  if (v) {
    v.removeEventListener('seeked', onSeeked)
    v.removeEventListener('loadeddata', paint)
  }
  painter?.destroy()
  painter = null
  drawn.value = false
  primed = false
  seeking = false
}
onMounted(() => {
  calmNow()
  motion = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null
  motion?.addEventListener?.('change', calmNow)
  measure()
  start()
})
// Stop animations pressed (or taken back) while the page is open.
watch(calm, (on) => {
  if (on && d.value.autoplay) playing.value = false
  if (!scrub.value) { if (on && d.value.autoplay) plainEl.value?.pause?.(); return }
  if (on && posterSrc.value) drawn.value = false
  if (!on) loadBlob(scrubSrc.value)
  nextTick(() => { measure(); cur = -1; update() })
})
// One watcher for all three: the canvas is drawn fresh each time (a used one can't start over).
watch(line, (on) => { if (on) nextTick(update) })
watch([scrub, alpha, fileSrc], ([on]) => { end(); if (on) nextTick(() => { measure(); start() }) })
onBeforeUnmount(() => { motion?.removeEventListener?.('change', calmNow); end(); dropBlob() })

// The whole clip in memory once it's near: seeking inside a blob is instant (over the network each seek may wait
// for bytes). Clips over 60 MB stay streamed.
const playSrc = ref('')
// Read by script, so from this address: the previews carry the store's own (a transparent video stood still there).
const scrubSrc = computed(() => uploadsHere(fileSrc.value))
let blobUrl = ''
function dropBlob() {
  if (blobUrl) URL.revokeObjectURL(blobUrl)
  blobUrl = ''
}
async function loadBlob(src) {
  dropBlob()
  playSrc.value = src
  if (!src || typeof window === 'undefined' || !window.fetch || calm.value) return
  try {
    const res = await fetch(src, { credentials: 'omit' })
    const size = Number(res.headers.get('content-length') || 0)
    if (!res.ok || size > 60e6 || src !== scrubSrc.value) return
    const blob = await res.blob()
    if (src !== scrubSrc.value || !scrub.value) return
    const v = videoEl.value
    const at = v?.currentTime || 0
    blobUrl = URL.createObjectURL(blob)
    playSrc.value = blobUrl
    if (v) {
      seeking = false
      v.addEventListener('loadedmetadata', () => {
        const p = v.play?.() // iPhone again: a new source shows frames only after one play
        if (p && p.then) p.then(() => v.pause()).catch(() => {})
        v.currentTime = at
        seek()
      }, { once: true })
    }
  } catch { /* stays streamed */ }
}
onMounted(() => { if (scrub.value) loadBlob(scrubSrc.value) })
watch([scrubSrc, scrub], ([src, on]) => { if (on) loadBlob(src); else dropBlob() })

// "Fill the screen" per screen size: the video covers the whole stage (cropped), else it shows whole.
const fillClasses = computed(() => {
  const r = asResponsive(d.value.scroll_fit || 'contain')
  let last = 'contain'
  const out = {}
  for (const [dev, cls] of [['desktop', 'vb-fill-d'], ['tablet', 'vb-fill-t'], ['mobile', 'vb-fill-m']]) {
    if (r[dev]) last = r[dev]
    if (last === 'cover') out[cls] = true
  }
  return out
})

const cssVars = computed(() => {
  const vars = {}
  vars['--vb-len'] = String(LEN[d.value.scroll_length] || LEN.normal)
  const card = resolveGlobalColor(d.value.caption_bg || '')
  if (card) vars['--vb-card'] = card
  const lineColor = resolveGlobalColor(d.value.scroll_line_color || '')
  if (lineColor) vars['--vb-line'] = lineColor
  const lineTrack = resolveGlobalColor(d.value.scroll_line_track || '')
  if (lineTrack) vars['--vb-track'] = lineTrack
  setResponsiveVar(vars, '--vb-ratio', d.value.aspect_ratio || '16/9', (v) => (v ? String(v).replace('/', ' / ') : null))
  setResponsiveVar(vars, '--vb-maxw', d.value.max_width, toCssLength)
  setResponsiveVar(vars, '--vb-align', d.value.alignment || 'center', alignToFlex)
  const radius = toCssLength(d.value.border_radius)
  if (radius) vars['--vb-radius'] = radius
  return vars
})
</script>

<style scoped>
.video-block { display: flex; justify-content: var(--vb-align, center); }
.video-block__frame {
  position: relative;
  width: 100%;
  max-width: var(--vb-maxw, 100%);
  aspect-ratio: var(--vb-ratio, 16 / 9);
  overflow: hidden;
  border-radius: var(--vb-radius, 0);
  background: #000;
}
.video-block__media {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  object-fit: cover;
  display: block;
}
video.video-block__media { object-fit: contain; }
.video-block__cover {
  position: absolute;
  inset: 0;
  padding: 0;
  border: 0;
  cursor: pointer;
  background: #111;
}
.video-block__play {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 72px;
  height: 72px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: rgba(0, 0, 0, 0.6);
  transition: transform 0.2s ease, background 0.2s ease;
}
.video-block__cover:hover .video-block__play,
.video-block__cover:focus-visible .video-block__play {
  transform: translate(-50%, -50%) scale(1.08);
  background: rgba(0, 0, 0, 0.8);
}
.video-block__cover:focus-visible { outline: 3px solid #fff; outline-offset: -3px; }

/* Plays with the scroll */
.video-block--scrub { display: block; height: calc((100svh - var(--qwoo-header-stuck, 0px)) * var(--vb-len, 3.5)); }
.video-block--scrub.vb-still { height: calc(100svh - var(--qwoo-header-stuck, 0px)); }
.vb-stage {
  position: sticky;
  top: var(--qwoo-header-stuck, 0px);
  height: calc(100svh - var(--qwoo-header-stuck, 0px));
  display: flex;
  align-items: center;
  justify-content: var(--vb-align, center);
  overflow: hidden;
  overflow: clip;
}
.video-block--scrub .video-block__frame { max-height: 100%; width: auto; max-width: min(100%, var(--vb-maxw, 100%)); height: 100%; background: transparent; }
.video-block--scrub video.video-block__media { object-fit: contain; }
/* A transparent video: the canvas in place of the file, which stays on the page. Not fully hidden: a phone may
   skip such a video and give the canvas no new frames, so it is a nearly invisible 2px dot. */
.vb-alpha video.video-block__media { inset: 50% auto auto 50%; width: 2px; height: 2px; opacity: .01; pointer-events: none; }
.vb-alpha__pic { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }
/* Fill the screen: the frame is the whole stage and the video is cropped to it. */
@media (min-width: 1024px) {
  .vb-fill-d .video-block__frame { width: 100%; height: 100%; max-width: 100%; aspect-ratio: auto; border-radius: 0; }
  .vb-fill-d :is(video.video-block__media, .vb-alpha__pic) { object-fit: cover; }
}
@media (min-width: 768px) and (max-width: 1023px) {
  /* The whole screen also once the browser's bars slide away (app.css .sb-scene); the texts stay above them. */
  .video-block--scrub.vb-fill-t { height: calc((100lvh - var(--qwoo-header-stuck, 0px)) * var(--vb-len, 3.5)); }
  .vb-fill-t .vb-stage { height: calc(100lvh - var(--qwoo-header-stuck, 0px)); }
  .vb-fill-t .vb-caps { bottom: calc(100lvh - 100svh); }
  .vb-fill-t .video-block__frame { width: 100%; height: 100%; max-width: 100%; aspect-ratio: auto; border-radius: 0; }
  .vb-fill-t :is(video.video-block__media, .vb-alpha__pic) { object-fit: cover; }
}
.vb-caps { position: absolute; inset: 0; pointer-events: none; }
.vb-cap { position: absolute; opacity: 0; transition: opacity .35s ease, transform .35s ease; }
.vb-cap.on { opacity: 1; }
.vb-cap > * { margin: 0; }
.vb-kicker { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; opacity: .8; margin-block-end: 6px !important; }
.vb-title { font-size: clamp(22px, 3vw, 34px); line-height: 1.2; }
.vb-body { margin-block-start: 8px !important; opacity: .85; white-space: pre-line; }
.vb-look-card .vb-cap { inset-block-end: 8%; inset-inline-start: 5%; max-width: min(420px, 90%); padding: 20px 24px; border-radius: 14px; background: var(--vb-card, rgba(20, 20, 20, .78)); color: #fff; transform: translateY(14px); }
.vb-look-card .vb-cap.on, .vb-look-caption .vb-cap.on, .vb-look-big .vb-cap.on { transform: none; }
.vb-look-caption .vb-cap { inset-block-end: 6%; inset-inline: 0; margin-inline: auto; width: fit-content; max-width: 90%; padding: 10px 22px; border-radius: 99px; background: var(--vb-card, rgba(20, 20, 20, .78)); color: #fff; text-align: center; transform: translateY(12px); }
.vb-look-caption .vb-title { font-size: 18px; }
.vb-look-caption .vb-kicker, .vb-look-caption .vb-body { display: none; }
.vb-look-big .vb-cap { inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; padding: 6%; color: #fff; text-shadow: 0 2px 18px rgba(0, 0, 0, .45); transform: scale(.97); }
.vb-look-big .vb-title { font-size: clamp(30px, 6vw, 72px); }
@media (prefers-reduced-motion: reduce) { .vb-cap { transition: none; } }
/* Progress Line: at the bottom of the screen, the text moved up to make room for it. The fill grows from the side
   the language starts on. Empty colours: the text's. */
.vb-line { --vb-l: var(--vb-line, currentColor); position: absolute; inset-block-end: 6%; inset-inline: 0; margin-inline: auto; width: 120px; height: 3px; border-radius: 3px; overflow: hidden; background: rgba(128, 128, 128, .35); background: var(--vb-track, color-mix(in srgb, var(--vb-l) 22%, transparent)); }
.vb-line i { display: block; width: 0; height: 100%; border-radius: inherit; background: var(--vb-l); }
.vb-lined .vb-look-card .vb-cap { inset-block-end: calc(6% + 25px); }
.vb-lined .vb-look-caption .vb-cap { inset-block-end: calc(6% + 19px); }
.vb-look-big .vb-line { color: #fff; }

@media (max-width: 1023px) {
  .video-block { justify-content: var(--vb-align-t, var(--vb-align, center)); }
  .video-block__frame { aspect-ratio: var(--vb-ratio-t, var(--vb-ratio, 16 / 9)); max-width: var(--vb-maxw-t, var(--vb-maxw, 100%)); }
}
@media (max-width: 767px) {
  .video-block--scrub .video-block__frame { width: 100%; height: auto; max-height: 100%; }
  /* Phones, the whole video: video and text centred together, the text right under the video
     (all texts share one place, only the current one shows). */
  .video-block--scrub:not(.vb-fill-m) .vb-stage { flex-direction: column; justify-content: center; align-items: stretch; gap: 16px; padding-inline: 16px; }
  .video-block--scrub:not(.vb-fill-m) .video-block__frame { flex: 0 1 auto; min-height: 0; }
  .video-block--scrub:not(.vb-fill-m) .vb-caps { position: relative; inset: auto; display: grid; }
  .video-block--scrub:not(.vb-fill-m) .vb-cap { position: relative; inset: auto; grid-area: 1 / 1; margin-inline: auto; max-width: 100%; }
  .video-block--scrub:not(.vb-fill-m) .vb-line { position: relative; inset: auto; grid-area: 2 / 1; margin: 16px auto 0; color: inherit; }
  .video-block--scrub:not(.vb-fill-m) .vb-look-big .vb-cap { color: inherit; text-shadow: none; padding: 0; }
  /* The whole screen also once the browser's bars slide away (app.css .sb-scene); the texts stay above them. */
  .video-block--scrub.vb-fill-m { height: calc((100lvh - var(--qwoo-header-stuck, 0px)) * var(--vb-len, 3.5)); }
  .vb-fill-m .vb-stage { height: calc(100lvh - var(--qwoo-header-stuck, 0px)); }
  .vb-fill-m .vb-caps { bottom: calc(100lvh - 100svh); }
  .vb-fill-m .video-block__frame { width: 100%; height: 100%; max-width: 100%; aspect-ratio: auto; border-radius: 0; }
  .vb-fill-m :is(video.video-block__media, .vb-alpha__pic) { object-fit: cover; }
  .vb-look-card .vb-cap { inset-inline: 4%; max-width: none; padding: 14px 16px; }
  .video-block { justify-content: var(--vb-align-m, var(--vb-align-t, var(--vb-align, center))); }
  .video-block__frame { aspect-ratio: var(--vb-ratio-m, var(--vb-ratio-t, var(--vb-ratio, 16 / 9))); max-width: var(--vb-maxw-m, var(--vb-maxw-t, var(--vb-maxw, 100%))); }
}
</style>
