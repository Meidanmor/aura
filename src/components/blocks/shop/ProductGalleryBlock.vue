<template>
  <!-- A gift card: the email it sends, filled in as the shopper types, on computers in place of the
       photos or under them (the owner's choice). On phones the photos stay and the form shows the email. -->
  <GiftCardPreview v-if="p?.product && gift && giftPreview === 'replace'" :product="p.product" class="product-gallery product-gallery--gift gc-desk-only" />
  <div v-if="p?.product" class="product-gallery" :class="[`pg-${heightMode}`, { 'is-rounded': d.rounded, 'gc-phone-only': gift && giftPreview === 'replace' }]" :style="heightVars">
    <!-- A product with a 3D model: View in 3D (Model3dDialog). -->
    <button v-if="model3d" type="button" class="pg-3d" @click="model3dDialog?.show()">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2 3 7v10l9 5 9-5V7l-9-5zm0 2.3 6.6 3.7L12 11.7 5.4 8 12 4.3zM5 9.7l6 3.4v6.6l-6-3.3V9.7zm8 10V13.1l6-3.4v6.7l-6 3.3z"/></svg>
      <span>{{ t('View in 3D') }}</span>
    </button>
    <div v-if="p.gallery.length > 1" class="pg-carousel" :class="{ 'has-dots': d.show_dots !== false }">
      <!-- Scrolls natively, so a swipe follows the finger; a mouse drags it (useDragScroll). -->
      <div
          ref="trackEl"
          class="pg-track"
          tabindex="0"
          role="region"
          aria-roledescription="carousel"
          :aria-label="t('Product photos')"
          :aria-describedby="zoom ? hintId : undefined"
          @scroll.passive="onScroll"
          @touchstart.passive="stopAiming"
          @pointerdown="stopAiming"
          @keydown="onKeydown"
          @load.capture="fitHeight"
      >
        <div
            v-for="(img, index) in p.gallery"
            :key="index"
            class="pg-slide"
            :class="img.kind === 'image' && zoom ? 'can-zoom' : ''"
            @click="img.kind === 'image' && zoom && p.openLightbox(index)"
        >
          <video
              v-if="img.kind === 'video'"
              :src="img.src"
              :aria-label="t('{name} video', { name: p.product.name })"
              controls
              playsinline
              preload="metadata"
              class="product-video"
          />
          <picture v-else class="pic">
          <!-- Faster pictures: the store's WebP copy (src/utils/webp.js). -->
          <source v-if="webpOfImage(img)" type="image/webp" :srcset="webpOfImage(img)" :sizes="img.sizes" />
          <img
              :src="img.src"
              :srcset="img.srcset"
              :sizes="img.sizes"
              :alt="t('{name} image {n}', { name: p.product.name, n: index + 1 })"
              :loading="index === 0 ? 'eager' : 'lazy'"
              :fetchpriority="index === 0 ? 'high' : 'auto'"
              :decoding="index === 0 ? 'sync' : 'async'"
              height="400"
              width="400"
              class="gallery-img"
              draggable="false"
          />
          </picture>
        </div>
      </div>

      <!-- Keyboard: Enter or Space on the photos opens the current one large (onKeydown). -->
      <span v-if="zoom" :id="hintId" class="sr-text">{{ t('Press Enter to see the photo large.') }}</span>
      <template v-if="d.show_arrows !== false">
        <q-btn flat dense class="pg-arrow pg-arrow--prev" :aria-label="t('Previous slide')" @click="step(-1)">
          <svg viewBox="8.59 6 7.41 12" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path fill="var(--q-secondary)" d="M14.59 6L16 7.41 11.42 12l4.58 4.59L14.59 18 8.59 12z"/>
          </svg>
        </q-btn>
        <q-btn flat dense class="pg-arrow pg-arrow--next" :aria-label="t('Next slide')" @click="step(1)">
          <svg viewBox="8.59 6 7.41 12" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path fill="var(--q-secondary)" d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/>
          </svg>
        </q-btn>
      </template>

      <div v-if="d.show_dots !== false" class="pg-dots">
        <button
            v-for="(img, index) in p.gallery"
            :key="index"
            type="button"
            class="pg-dot"
            :class="{ 'is-active': index === slide }"
            :aria-label="t('Go to slide {n}', { n: index + 1 })"
            :aria-current="index === slide ? 'true' : undefined"
            @click="setSlide(index)"
        />
      </div>
    </div>

    <div v-else-if="p.gallery[0]?.kind === 'video'">
      <video
          :src="p.gallery[0].src"
          :aria-label="t('{name} video', { name: p.product.name })"
          controls
          playsinline
          preload="metadata"
          class="product-video"
      />
    </div>

    <div v-else>
      <picture class="pic">
      <source v-if="p.product.images[0]?.src && webpOfImage(p.product.images[0])" type="image/webp" :srcset="webpOfImage(p.product.images[0])" :sizes="p.product.images[0]?.sizes" />
      <img
          :src="p.product.images[0]?.src ? p.product.images[0].src : '/placeholder.svg'"
          :srcset="p.product.images[0]?.srcset"
          :sizes="p.product.images[0]?.sizes"
          fetchpriority="high"
          loading="eager"
          :alt="t('{name} featured image', { name: p.product.name })"
          class="gallery-img gallery-img--single"
          :class="zoom ? 'can-zoom' : ''"
          height="400"
          width="400"
          :tabindex="zoom ? 0 : undefined"
          :role="zoom ? 'button' : undefined"
          :aria-haspopup="zoom ? 'dialog' : undefined"
          @click="zoom && p.openLightbox(0)"
          @keydown.enter.space.prevent="zoom && p.openLightbox(0)"
      />
      </picture>
    </div>
  </div>
  <GiftCardPreview v-if="p?.product && gift && giftPreview === 'below'" :product="p.product" class="product-gallery--gift gc-desk-only gc-below" />
  <Model3dDialog v-if="model3d" ref="model3dDialog" :src="model3d.url" :poster="model3d.poster" :name="p.product.name" :ar="!!d.view_3d_ar" />
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { webpOfImage } from 'src/utils/webp.js'
import { useDragScroll } from 'src/composables/useDragScroll.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import GiftCardPreview from 'src/components/product/GiftCardPreview.vue'
import { giftSettings } from 'src/utils/gift-card.js'
import Model3dDialog from 'src/components/product/Model3dDialog.vue'

/** "Product Photos" (product page template): photos and videos in the owner's order, full screen on click. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const p = inject('productPage', null)
const d = computed(() => props.data.data || {})
const zoom = computed(() => d.value.zoom !== false)
// A gift card shows its email here instead of photos.
const gift = computed(() => !!giftSettings(p?.product))
const giftPreview = computed(() => (giftSettings(p?.product)?.preview === 'below' ? 'below' : 'replace'))
const trackEl = ref(null)
const hintId = `pg-hint-${props.blockId || 'main'}`
useDragScroll(trackEl)
// The product's 3D model (Store API extensions.qwoo.model_3d { url, poster }): a View in 3D button, on by default.
const model3d = computed(() => {
  const m = p?.product?.extensions?.qwoo?.model_3d || p?.product?.model_3d
  if (d.value.view_3d === false || !m || typeof m !== 'object' || !m.url) return null
  const poster = typeof m.poster === 'string' ? m.poster : (m.poster?.url || '')
  return { url: String(m.url), poster }
})
const model3dDialog = ref(null)

const CSS_LENGTH = /^\d+(\.\d+)?(px|vh|vw|rem|em|%)$/
const lengthOf = (v) => (typeof v === 'string' && CSS_LENGTH.test(v.trim()) ? v.trim() : '')
// max: never taller than the height (how it always worked); fixed: every photo that height;
// min: at least that height; auto: each photo at its own height (full width).
const MODES = new Set(['max', 'fixed', 'min', 'auto'])
const heightMode = computed(() => (MODES.has(d.value.height_mode) ? d.value.height_mode : 'max'))
/** Photo height per screen size (--pg-h / -t / -m), 400px by default; fit and background. */
const heightVars = computed(() => {
  const v = d.value.max_height
  const map = v && typeof v === 'object' ? v : { desktop: v }
  const desk = lengthOf(map.desktop) || '400px'
  const tab = lengthOf(map.tablet) || desk
  const vars = { '--pg-h': desk, '--pg-h-t': tab, '--pg-h-m': lengthOf(map.mobile) || tab }
  vars['--pg-fit'] = d.value.fit === 'cover' ? 'cover' : 'contain'
  const bg = resolveGlobalColor(d.value.photo_bg)
  if (bg) vars['--pg-bg'] = bg
  return vars
})

const slide = computed(() => Number(p?.imagesCarousel.slide.value) || 0)
const setSlide = (index) => { if (p) p.imagesCarousel.slide.value = index }
const step = (by) => { const n = p.gallery.length; setSlide((slide.value + by + n) % n) }

// The slide follows the scroll, and the scroll follows the slide (arrows, dots, thumbnails, keys).
// While a move is on its way, the photos it passes don't count as chosen.
let aimingAt = null
let aimTimer = null
let scrolledTo = null
const stopAiming = () => { aimingAt = null; clearTimeout(aimTimer) }

function onScroll() {
  const el = trackEl.value
  if (!el || !el.clientWidth) return
  const at = Math.abs(el.scrollLeft) / el.clientWidth
  if (aimingAt !== null) {
    if (Math.abs(at - aimingAt) < 0.02) stopAiming()
    return
  }
  const index = Math.max(0, Math.min(p.gallery.length - 1, Math.round(at)))
  if (index !== slide.value) {
    scrolledTo = index
    setSlide(index)
  }
}

function scrollToSlide(index, behavior) {
  const el = trackEl.value
  if (!el) return
  const rtl = getComputedStyle(el).direction === 'rtl'
  el.scrollTo({ left: (rtl ? -1 : 1) * index * el.clientWidth, behavior })
}

// "Each photo's own height" and "at least a height": the box takes the shown photo's height.
function fitHeight() {
  const el = trackEl.value
  if (!el) return
  const own = heightMode.value === 'auto' || heightMode.value === 'min'
  const shown = el.children[slide.value]
  el.style.height = own && shown ? `${shown.offsetHeight}px` : ''
}

watch(slide, (index) => {
  // A video stops when the shopper moves to another slide.
  trackEl.value?.querySelectorAll('video').forEach((video) => video.pause())
  fitHeight()
  if (scrolledTo === index) { scrolledTo = null; return }
  scrolledTo = null
  aimingAt = index
  clearTimeout(aimTimer)
  aimTimer = setTimeout(stopAiming, 1500) // in case it never arrives (a photo's size changed on the way)
  scrollToSlide(index, window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')
})

// Another product on the same page: back to its first photo at once.
watch(() => p?.product?.id, () => nextTick(() => {
  stopAiming()
  scrollToSlide(slide.value, 'auto')
  fitHeight()
}))

function onKeydown(e) {
  // Enter / Space on the photos themselves: the current photo large (a keyboard had no way to open it).
  if ((e.key === 'Enter' || e.key === ' ') && e.target === trackEl.value) {
    if (zoom.value && p.gallery[slide.value]?.kind === 'image') {
      e.preventDefault()
      p.openLightbox(slide.value)
    }
    return
  }
  if (e.target.tagName === 'VIDEO' || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
  e.preventDefault() // the keys pick a slide instead of scrolling a little
  p.imagesCarousel.onKeydown(e)
}

// The row comes and goes with the product's photos (v-if).
let widthWatch = null
watch(trackEl, (el) => {
  widthWatch?.disconnect()
  widthWatch = null
  if (el && window.ResizeObserver) {
    widthWatch = new ResizeObserver(fitHeight)
    widthWatch.observe(el)
  }
  fitHeight()
}, { flush: 'post' })
onBeforeUnmount(() => {
  stopAiming()
  widthWatch?.disconnect()
})
</script>

<style scoped>
.product-gallery { position: relative; }
.pg-3d {
  position: absolute; inset-block-start: 10px; inset-inline-end: 10px; z-index: 2; display: inline-flex; align-items: center; gap: 6px;
  border: 0; border-radius: 99px; padding: 7px 14px; background: rgba(255, 255, 255, .92); color: #1d1d1d;
  font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; box-shadow: 0 4px 14px -6px rgba(0, 0, 0, .35);
}
.pg-3d svg { width: 18px; height: 18px; }
.pg-3d:focus-visible { outline: 2px solid var(--q-secondary); outline-offset: 2px; }
.gc-desk-only { display: none; }
.gc-below { margin-top: 16px; }
@media (min-width: 1024px) {
  .gc-desk-only { display: block; }
  .gc-phone-only { display: none !important; }
}
.gallery-img {
  display: block;
  max-width: 100%;
  height: 100%;
  max-height: var(--pg-h, 400px);
  object-fit: contain;
  margin: 0 auto;
}
.gallery-img--single { max-height: calc(var(--pg-h, 400px) * 1.25); }
.can-zoom, .can-zoom img { cursor: zoom-in; }
.pg-slide { max-height: var(--pg-h, 400px); }
.product-video {
  display: block;
  width: 100%;
  max-height: var(--pg-h, 400px);
  margin: 0 auto;
  background: #000;
  border-radius: 8px;
}
.is-rounded .gallery-img, .is-rounded .product-video { border-radius: 12px; }
.pg-track, .pg-slide { background: var(--pg-bg, transparent); }
.is-rounded .pg-track { border-radius: 12px; }

/* The photos in a row, one in view. */
.pg-carousel { position: relative; }
.pg-carousel.has-dots { padding-bottom: 30px; }
.pg-track {
  display: flex;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  transition: height .25s ease;
}
.pg-track::-webkit-scrollbar { display: none; }
.pg-track:focus-visible { outline: 2px solid var(--q-secondary); outline-offset: 2px; }
.pg-track.is-dragging, .pg-track.is-dragging * { cursor: grabbing; user-select: none; }
.pg-slide {
  flex: 0 0 100%;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  scroll-snap-align: start;
  scroll-snap-stop: always;
}
.pg-auto .pg-track, .pg-min .pg-track { align-items: flex-start; }
.pg-arrow { position: absolute; top: 50%; transform: translateY(-50%); z-index: 1; min-width: 23px; padding: 4px; }
.has-dots .pg-arrow { top: calc(50% - 15px); }
.pg-arrow svg { display: block; width: 15px; }
.pg-arrow--prev { inset-inline-start: 0; }
.pg-arrow--next { inset-inline-end: 0; }
[dir="rtl"] .pg-arrow svg { transform: scaleX(-1); }
.pg-dots { position: absolute; inset-inline: 0; bottom: 0; display: flex; justify-content: center; }
.pg-dot { width: 12px; height: 12px; margin: 6px 4px; padding: 0; border: 0; border-radius: 50%; cursor: pointer; background: #9e9e9e; }
.pg-dot.is-active { background: var(--q-secondary); }
.pg-dot:focus-visible { outline: 2px solid var(--q-secondary); outline-offset: 2px; }

/* The same height for every photo: the box is that tall, the photo fits or fills it. */
.pg-fixed .gallery-img, .pg-fixed .product-video { width: 100%; height: var(--pg-h); max-height: none; object-fit: var(--pg-fit, contain); }
.pg-fixed .pg-slide { height: var(--pg-h); max-height: none; }
/* At least a height: taller photos keep their own height. */
.pg-min .gallery-img { width: 100%; height: auto; min-height: var(--pg-h); max-height: none; object-fit: var(--pg-fit, contain); }
.pg-min .product-video { min-height: var(--pg-h); max-height: none; }
.pg-min .pg-slide { min-height: var(--pg-h); max-height: none; }
/* Each photo's own height, the full width. */
.pg-auto .gallery-img, .pg-auto .product-video { width: 100%; height: auto; max-height: none; }
.pg-auto .pg-slide { max-height: none; }
.pg-fixed .gallery-img--single, .pg-min .gallery-img--single, .pg-auto .gallery-img--single { max-height: none; }
@media (max-width: 1023px) {
  .pg-max .gallery-img, .pg-max .product-video, .pg-max .pg-slide { max-height: var(--pg-h-t, var(--pg-h, 400px)); }
  .pg-max .gallery-img--single { max-height: calc(var(--pg-h-t, var(--pg-h, 400px)) * 1.25); }
  .pg-fixed .gallery-img, .pg-fixed .product-video, .pg-fixed .pg-slide { height: var(--pg-h-t, var(--pg-h)); }
  .pg-min .gallery-img, .pg-min .product-video, .pg-min .pg-slide { min-height: var(--pg-h-t, var(--pg-h)); }
}
@media (max-width: 767px) {
  .pg-max .gallery-img, .pg-max .product-video, .pg-max .pg-slide { max-height: var(--pg-h-m, var(--pg-h-t, var(--pg-h, 400px))); }
  .pg-max .gallery-img--single { max-height: calc(var(--pg-h-m, var(--pg-h-t, var(--pg-h, 400px))) * 1.25); }
  .pg-fixed .gallery-img, .pg-fixed .product-video, .pg-fixed .pg-slide { height: var(--pg-h-m, var(--pg-h-t, var(--pg-h))); }
  .pg-min .gallery-img, .pg-min .product-video, .pg-min .pg-slide { min-height: var(--pg-h-m, var(--pg-h-t, var(--pg-h))); }
}
</style>
