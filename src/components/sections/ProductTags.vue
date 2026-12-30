<template>
  <div v-if="ready && placed.length" ref="layer" class="ptags-layer" dir="ltr">
    <div
        v-for="tag in placed"
        :key="tag.key"
        class="ptag"
        :class="{ 'is-open': openKey === tag.key, 'ptag--flip': tag.flip }"
        :style="{ left: `${tag.left}px`, top: `${tag.top}px` }"
        @mouseenter="hoverOpen(tag.key)"
        @mouseleave="hoverClose(tag.key)"
    >
      <button
          type="button"
          class="ptag__dot"
          :aria-label="tag.product ? t('Show {name}', { name: tag.product.name }) : t('Show product')"
          :aria-expanded="openKey === tag.key ? 'true' : 'false'"
          @click.stop="press(tag, $event)"
      ><span class="ptag__pulse" aria-hidden="true" /></button>
      <router-link
          v-if="tag.product"
          class="ptag__label"
          :style="openKey === tag.key ? labelStyle : null"
          :to="`/product/${tag.product.slug}`"
          :tabindex="openKey === tag.key ? 0 : -1"
          dir="auto"
      >
        <span class="ptag__name">{{ tag.product.name }}</span>
        <span v-if="tag.price" class="ptag__price">{{ tag.price }}</span>
        <span class="ptag__arrow" aria-hidden="true">→</span>
      </router-link>
    </div>
  </div>
  <div v-else-if="ready" ref="layer" class="ptags-layer" aria-hidden="true" />
</template>

<script setup>
/**
 * Product tags on an image ("shop the look"): small animated dots placed on
 * products in a photo; a dot opens the product's name and price, which link
 * to the product. Positions are % of the image itself, so they're mapped
 * onto the box the image fills (cropped with object-fit / background-size
 * "cover" by default). Drawn only in the browser (they need the box's size
 * and the products' current prices), so nothing shifts the page.
 */
import { computed, ref, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import productsStore from 'src/stores/products'
import { formatCurrency } from 'src/utils/formatters.js'
import { useI18n } from 'src/i18n/index.js'

const { t } = useI18n()
const router = useRouter()

const props = defineProps({
  // [{ product, x, y, tx, ty, mx, my }] (tablet / phone spots: '' = inherit)
  tags: { type: Array, default: () => [] },
  // { url, width, height } of the image as shown on big screens / on phones (null: the same image)
  image: { type: Object, default: null },
  mobileImage: { type: Object, default: null },
  // How the image fills its box: cover | contain | fill | auto, per screen size or one value
  fit: { type: [String, Object], default: 'cover' },
  // Its position in the box ("center center", "30% 70%"…), per screen size or one value
  position: { type: [String, Object], default: 'center center' },
})

// `open`: whether a label is open (a slideshow waits meanwhile).
const emit = defineEmits(['open'])

const ready = ref(false)
const layer = ref(null)
const size = ref({ w: 0, h: 0 })
const device = ref('desktop')
const products = ref({})
const openKey = ref('')

const perDevice = (v) => (v && typeof v === 'object' ? v[device.value] || v.desktop : v)

/** "left top" / "30% 70%" → fractions (0 = start edge, 1 = end edge); px values count as the middle. */
function fractions(pos) {
  const words = String(pos || 'center center').trim().split(/\s+/)
  const named = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 }
  const one = (w) => (w in named ? named[w] : /%$/.test(w) ? Math.min(100, Math.max(0, parseFloat(w))) / 100 : 0.5)
  let [a, b] = [words[0] || 'center', words[1] || 'center']
  // "top left" is written the other way round.
  if (['top', 'bottom'].includes(a) || ['left', 'right'].includes(b)) [a, b] = [b, a]
  return { fx: one(a), fy: one(b) }
}

const placed = computed(() => {
  const { w: cw, h: ch } = size.value
  if (!cw || !ch) return []
  const phone = device.value === 'mobile'
  const img = (phone && props.mobileImage?.url ? props.mobileImage : props.image) || {}
  const iw = Number(img.width) || cw
  const ih = Number(img.height) || ch
  const fit = perDevice(props.fit) || 'cover'
  const { fx, fy } = fractions(perDevice(props.position))
  let sx
  let sy
  if (fit === 'contain') sx = sy = Math.min(cw / iw, ch / ih)
  else if (fit === 'fill') { sx = cw / iw; sy = ch / ih }
  else if (fit === 'auto' || fit === 'none') sx = sy = 1
  else sx = sy = Math.max(cw / iw, ch / ih)
  const dw = iw * sx
  const dh = ih * sy
  const ox = (cw - dw) * fx
  const oy = (ch - dh) * fy
  const out = []
  props.tags.forEach((tag, i) => {
    const { x, y } = spotOf(tag)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const left = ox + (x / 100) * dw
    const top = oy + (y / 100) * dh
    // Cropped out of view on this screen: no dot.
    if (left < 8 || top < 8 || left > cw - 8 || top > ch - 8) return
    const product = products.value[tag.product] || null
    out.push({ key: `${i}-${tag.product}`, left, top, flip: left > cw * 0.6, product, price: priceOf(product) })
  })
  return out
})

/**
 * A tag's spot on this screen size: tablets have their own (tx / ty) or the
 * big screens' one; phones have their own (mx / my) or, on the same image,
 * the tablet's one (a phone image of its own starts from the big screens').
 */
function spotOf(tag) {
  const set = (v) => v !== '' && v != null
  const big = { x: Number(tag.x), y: Number(tag.y) }
  const tablet = set(tag.tx) && set(tag.ty) ? { x: Number(tag.tx), y: Number(tag.ty) } : big
  if (device.value === 'tablet') return tablet
  if (device.value !== 'mobile') return big
  if (set(tag.mx) && set(tag.my)) return { x: Number(tag.mx), y: Number(tag.my) }
  return props.mobileImage?.url ? big : tablet
}

function priceOf(p) {
  const pr = p?.prices
  if (!pr || pr.price === undefined) return ''
  return formatCurrency(pr.price, {
    minorUnit: Number(pr.currency_minor_unit ?? 2),
    decimalSeparator: pr.currency_decimal_separator,
    prefix: pr.currency_prefix ?? '',
    suffix: pr.currency_suffix ?? '',
  })
}

/* ---------- opening ---------- */

let hoverTimer = null
const canHover = () => window.matchMedia?.('(hover: hover)').matches
/** The first press shows the product, the next one opens its page, like its name and price do (owner, 2026-12-30).
    With a mouse it already shows from hovering, so a click opens the page. A press anywhere else, or Escape, closes it. */
function press(tag, e) {
  clearTimeout(hoverTimer)
  if (openKey.value !== tag.key) { openKey.value = tag.key; return }
  if (!tag.product) return
  const to = `/product/${tag.product.slug}`
  if (e.ctrlKey || e.metaKey) window.open(router.resolve(to).href, '_blank', 'noopener')
  else router.push(to)
}
function hoverOpen(key) {
  if (!canHover()) return
  clearTimeout(hoverTimer)
  openKey.value = key
}
function hoverClose(key) {
  if (!canHover()) return
  hoverTimer = setTimeout(() => { if (openKey.value === key) openKey.value = '' }, 250)
}
// pointerup, not click: iPhones send no click for a tap on plain text or a picture. A scroll ends in pointercancel, so it closes nothing.
const onPressAway = (e) => { if (openKey.value && !layer.value?.contains(e.target)) openKey.value = '' }
const onKey = (e) => { if (e.key === 'Escape') openKey.value = '' }

/* ---------- keeping the open label inside the picture ---------- */

const EDGE = 8 // space to the picture's sides
const BESIDE = 20 // from the dot's middle to a label beside it
const labelStyle = ref(null)
/** Beside the dot where it fits (its usual side first); otherwise above or below it, moved inside the picture. */
async function placeLabel() {
  labelStyle.value = null
  if (!openKey.value) return
  await nextTick()
  const tag = placed.value.find((x) => x.key === openKey.value)
  const el = layer.value?.querySelector('.ptag.is-open .ptag__label')
  if (!tag || !el) return
  const { w: cw, h: ch } = size.value
  const width = Math.min(el.offsetWidth, cw - EDGE * 2)
  const right = tag.left + BESIDE + width <= cw - EDGE
  const left = tag.left - BESIDE - width >= EDGE
  if (tag.flip ? left : right) return
  if (left || right) {
    labelStyle.value = { left: `${right ? BESIDE : -BESIDE - width}px`, right: 'auto' }
    return
  }
  const start = Math.max(EDGE, Math.min(tag.left - width / 2, cw - EDGE - width))
  const gap = 16 + el.offsetHeight / 2
  labelStyle.value = {
    left: `${start - tag.left}px`,
    right: 'auto',
    top: `${tag.top + gap * 2 > ch ? -gap : gap}px`,
    maxWidth: `${cw - EDGE * 2}px`,
  }
}

/* ---------- size and products ---------- */

let resizeObs = null
let phoneQuery = null
function measure() {
  const el = layer.value
  if (!el) return
  const r = el.getBoundingClientRect()
  size.value = { w: r.width, h: r.height }
  device.value = phoneQuery?.matches ? 'mobile' : window.matchMedia('(max-width: 1023px)').matches ? 'tablet' : 'desktop'
}

async function loadProducts() {
  const ids = [...new Set(props.tags.map((x) => Number(x.product)).filter(Boolean))]
  if (!ids.length) return
  try {
    const list = await productsStore.queryProducts({ query_type: 'manual', product_ids: ids })
    const map = {}
    for (const p of list || []) map[p.id] = p
    products.value = map
  } catch {
    // No labels without the products; the dots alone aren't worth showing then.
    products.value = {}
  }
}

onMounted(() => {
  ready.value = true
  phoneQuery = window.matchMedia('(max-width: 767px)')
  requestAnimationFrame(() => {
    measure()
    if ('ResizeObserver' in window && layer.value) {
      resizeObs = new ResizeObserver(measure)
      resizeObs.observe(layer.value)
    }
  })
  phoneQuery.addEventListener?.('change', measure)
  document.addEventListener('pointerup', onPressAway)
  document.addEventListener('keydown', onKey)
  loadProducts()
})
onUnmounted(() => {
  resizeObs?.disconnect()
  phoneQuery?.removeEventListener?.('change', measure)
  document.removeEventListener('pointerup', onPressAway)
  document.removeEventListener('keydown', onKey)
  clearTimeout(hoverTimer)
})
watch(() => props.tags.map((x) => x.product).join(','), loadProducts)
watch(openKey, (k) => emit('open', !!k))
watch([openKey, placed], placeLabel)
watch(layer, (el, old) => {
  if (!resizeObs) return
  if (old) resizeObs.unobserve(old)
  if (el) { resizeObs.observe(el); measure() }
})
</script>

<style>
/* Positions here are measured left to right on every page (the layer is dir="ltr"): not flipped for Hebrew. */
/* rtl:begin:ignore */
.ptags-layer {
  position: absolute !important;
  inset: 0;
  z-index: 3 !important;
  pointer-events: none;
}
.ptag {
  position: absolute;
  width: 0;
  height: 0;
}
.ptag__dot {
  position: absolute;
  left: -11px;
  top: -11px;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.95);
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.25);
  cursor: pointer;
  pointer-events: auto;
  transition: transform 0.25s ease;
}
.ptag__dot::after {
  content: '';
  position: absolute;
  inset: 7px;
  border-radius: 50%;
  background: #1a1a1a;
  transition: transform 0.25s ease;
}
.ptag__pulse {
  position: absolute;
  inset: -6px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.9);
  animation: ptag-pulse 2.2s ease-out infinite;
}
.ptag:hover .ptag__dot,
.ptag.is-open .ptag__dot { transform: scale(1.12); }
.ptag.is-open .ptag__dot::after { transform: scale(0.6); }
.ptag__dot:focus-visible { outline: 2px solid #fff; outline-offset: 4px; }
@keyframes ptag-pulse {
  0% { transform: scale(0.7); opacity: 0.9; }
  70% { transform: scale(1.5); opacity: 0; }
  100% { transform: scale(1.5); opacity: 0; }
}

.ptag__label {
  position: absolute;
  left: 20px;
  top: 0;
  transform: translate(-6px, -50%);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  padding: 9px 14px;
  background: rgba(255, 255, 255, 0.97);
  color: #1a1a1a;
  border-radius: 2px;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.14);
  font-size: 0.8125rem;
  line-height: 1.2;
  white-space: nowrap;
  text-decoration: none;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity 0.2s ease, transform 0.2s ease, visibility 0s linear 0.2s;
}
.ptag--flip .ptag__label {
  left: auto;
  right: 20px;
  transform: translate(6px, -50%);
}
.ptag.is-open .ptag__label {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transform: translate(0, -50%);
  transition: opacity 0.2s ease, transform 0.2s ease, visibility 0s;
}
.ptag__name { font-weight: 500; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ptag__price { opacity: 0.75; flex: none; }
.ptag__arrow { transition: transform 0.2s ease; }
.ptag__label:hover .ptag__arrow { transform: translateX(3px); }
.ptag__label:hover .ptag__name { text-decoration: underline; }

@media (prefers-reduced-motion: reduce) {
  .ptag__pulse { animation: none; opacity: 0.6; }
  .ptag__label, .ptag__dot, .ptag__dot::after { transition: none; }
}
/* rtl:end:ignore */
</style>
