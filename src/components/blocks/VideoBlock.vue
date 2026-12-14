<template>
  <!-- Plays with the scroll (2026-12-14): a tall box, the video held under the header while it scrolls by;
       the scroll sets the video's time, scrolling up plays it back. -->
  <div v-if="scrub" ref="rootEl" class="video-block video-block--scrub" :style="cssVars">
    <div class="vb-stage">
      <div class="video-block__frame">
        <video
            ref="videoEl"
            class="video-block__media"
            :src="fileSrc"
            :poster="posterSrc || undefined"
            muted
            playsinline
            preload="auto"
            disablepictureinpicture
            :aria-label="d.title || t('Video')"
        />
      </div>
      <div v-if="captions.length" class="vb-caps" :class="`vb-look-${capLook}`">
        <div v-for="(c, i) in captions" :key="i" class="vb-cap" :class="{ on: i === active }" :aria-hidden="i === active ? undefined : 'true'">
          <p v-if="c.kicker" class="vb-kicker" :style="kickerText.style">{{ c.kicker }}</p>
          <h3 v-if="c.title" class="vb-title" :style="titleText.style">{{ c.title }}</h3>
          <p v-if="c.body" class="vb-body" :style="bodyText.style">{{ c.body }}</p>
        </div>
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
          class="video-block__media"
          :src="fileSrc"
          :poster="posterSrc || undefined"
          :controls="d.controls !== false"
          :autoplay="!!d.autoplay"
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
import { setResponsiveVar, toCssLength, alignToFlex } from 'src/composables/useSectionStyle.js'
import { youtubeId, vimeoId, youtubeThumbnail } from 'src/utils/video-embed.js'
import { watchScroll } from 'src/utils/scroll-scene.js'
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
const captions = computed(() => (Array.isArray(d.value.captions) ? d.value.captions : []).filter((c) => c && (c.title || c.body || c.kicker)))
const capLook = computed(() => (['card', 'caption', 'big'].includes(d.value.caption_look) ? d.value.caption_look : 'card'))
// Screens of scrolling the whole video takes (the stage itself is one of them).
const LEN = { short: 2, normal: 3.5, long: 6 }
const kickerText = computed(() => textStyle(d.value, tsKeys('kicker')))
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('body')))

const rootEl = ref(null)
const videoEl = ref(null)
const active = ref(0)
let header = 0
let want = -1 // the time the scroll asks for; set when the last seek finished (no pile of seeks)
let seeking = false
let primed = false
let stop = null

function seek() {
  const v = videoEl.value
  if (!v || want < 0 || seeking || !(v.duration > 0)) return
  const to = Math.min(v.duration - 0.04, want * v.duration)
  if (Math.abs(v.currentTime - to) < 0.02) return
  seeking = true
  v.currentTime = to
}
function onSeeked() {
  seeking = false
  seek()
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
  want = prog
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
  prime()
  stop = watchScroll(rootEl.value, { update, measure })
}
function end() {
  stop?.()
  stop = null
  const v = videoEl.value
  if (v) v.removeEventListener('seeked', onSeeked)
  primed = false
  seeking = false
}
onMounted(() => { measure(); start() })
watch(scrub, (on) => { end(); if (on) nextTick(() => { measure(); start() }) })
watch(fileSrc, () => { if (scrub.value) { end(); nextTick(start) } })
onBeforeUnmount(end)

const cssVars = computed(() => {
  const vars = {}
  vars['--vb-len'] = String(LEN[d.value.scroll_length] || LEN.normal)
  const card = resolveGlobalColor(d.value.caption_bg || '')
  if (card) vars['--vb-card'] = card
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
.video-block--scrub video.video-block__media { object-fit: var(--vb-fit, contain); }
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

@media (max-width: 1023px) {
  .video-block { justify-content: var(--vb-align-t, var(--vb-align, center)); }
  .video-block__frame { aspect-ratio: var(--vb-ratio-t, var(--vb-ratio, 16 / 9)); max-width: var(--vb-maxw-t, var(--vb-maxw, 100%)); }
}
@media (max-width: 767px) {
  .video-block--scrub .video-block__frame { width: 100%; height: auto; max-height: 100%; }
  .vb-look-card .vb-cap { inset-inline: 4%; max-width: none; padding: 14px 16px; }
  .video-block { justify-content: var(--vb-align-m, var(--vb-align-t, var(--vb-align, center))); }
  .video-block__frame { aspect-ratio: var(--vb-ratio-m, var(--vb-ratio-t, var(--vb-ratio, 16 / 9))); max-width: var(--vb-maxw-m, var(--vb-maxw-t, var(--vb-maxw, 100%))); }
}
</style>
