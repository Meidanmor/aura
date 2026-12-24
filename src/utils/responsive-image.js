/**
 * Smaller copies of Store builder images. The store publishes WordPress's
 * own smaller sizes next to each image (`srcset: [{ url, w }]` in the image
 * payload, since store 2026-10-20); the browser then picks the smallest one
 * that's still sharp for the box the image is drawn in.
 *
 *   <img :srcset="srcsetOf(payload)" :sizes="LAZY_SIZES" v-fit-sizes ... />
 *
 * The page's first image (priority-image.js) keeps them too: its <head> preload
 * sends the same list and the same `sizes` (blockImageSizes), so both pick the same file.
 */

import { asResponsive, toCssLength } from 'src/composables/useSectionStyle.js'

const URL_RE = /^(\/(?!\/)|https:\/\/)[^\s,"'<>]+$/

/** "a.jpg 300w, b.jpg 768w, …" for an image payload, or undefined when it has no smaller copies. */
export function srcsetOf(img) {
  if (!img || typeof img !== 'object' || !Array.isArray(img.srcset)) return undefined
  const seen = new Set()
  const list = img.srcset
    .filter((s) => s && URL_RE.test(s.url || '') && Number.isInteger(s.w) && s.w > 0)
    .map((s) => ({ url: s.url, w: s.w }))
  const full = Number(img.width)
  if (URL_RE.test(img.url || '') && Number.isInteger(full) && full > 0) list.push({ url: img.url, w: full })
  const out = list
    .sort((a, b) => a.w - b.w)
    .filter((s) => !seen.has(s.w) && seen.add(s.w))
    .map((s) => `${s.url} ${s.w}w`)
  return out.length > 1 ? out.join(', ') : undefined
}

/**
 * The `sizes` sent with the page, until v-fit-sizes measures the box
 * (before a lazy image starts loading). Not "auto": it ignores cropping, so
 * a cropped image would load small, then again bigger.
 */
export const LAZY_SIZES = '(max-width: 767px) 100vw, 50vw'

/**
 * `sizes` for a lazy picture that is never drawn wider than its own box: "auto" lets the
 * browser use the box's real width (times the screen's pixel density, so the file stays
 * sharp) even when the picture starts loading before v-fit-sizes runs. Browsers without
 * "auto" skip it and use LAZY_SIZES. Only for pictures that aren't cropped wider than the
 * box (see LAZY_SIZES): the caller checks that.
 */
/** A hero slide (as wide as the screen): its first picture's sizes, in the <img> and its <head> preload alike. */
export const HERO_SIZES = '100vw'

/** A 3D model's still picture: as wide as a phone, as tall as a bigger screen (Model3dBlock.vue, priority-image.js). */
export const POSTER_SIZES = '(max-width: 767px) 100vw, 100vh'

export const AUTO_SIZES = `auto, ${LAZY_SIZES}`

/** width / height from a WordPress file name in a srcset ("…-600x327.jpg 600w"), else 0. */
export function ratioFromSrcset(srcset) {
  const m = /-(\d+)x(\d+)\.\w+\s/.exec(String(srcset || ''))
  return m && +m[2] > 0 ? +m[1] / +m[2] : 0
}

const round2 = (n) => Math.round(n * 100) / 100

/**
 * `sizes` for a cropped image, known before anything is measured (images in the
 * first screen start loading before the page runs, so v-fit-sizes comes too
 * late for them). A photo cropped to fill a box is drawn wider than the box:
 * a wide photo in a tall card needs a file as wide as the card's height times
 * the photo's ratio, or it's stretched and blurry.
 *
 *   cols:   the box's width per screen size, in vw ({ desktop: 25, tablet: 33, mobile: 50 })
 *   box:    per screen size, { ratio } (box width / height) or { height } (a CSS length), or nothing
 *   ratio:  the photo's width / height (0: unknown, no crop is assumed)
 */
export function croppedSizes(cols, box, ratio) {
  const at = (device) => {
    const vw = cols[device]
    const b = box[device] || {}
    if (!(ratio > 0)) return `${vw}vw`
    if (b.height) return `max(${vw}vw, ${round2(ratio)} * ${b.height})`
    if (b.ratio > 0 && ratio > b.ratio) return `${Math.ceil(vw * ratio / b.ratio)}vw`
    return `${vw}vw`
  }
  return `(max-width: 767px) ${at('mobile')}, (max-width: 1023px) ${at('tablet')}, ${at('desktop')}`
}

let observer = null
const boxes = new WeakMap()

/**
 * The image's width / height: from the loaded file, else its width and
 * height attributes, else a WordPress file name in the srcset ("-300x164.jpg").
 */
function ratioOf(el) {
  if (el.naturalWidth && el.naturalHeight) return el.naturalWidth / el.naturalHeight
  const w = Number(el.getAttribute('width'))
  const h = Number(el.getAttribute('height'))
  if (w > 0 && h > 0) return w / h
  const m = /-(\d+)x(\d+)\.\w+\s/.exec(el.getAttribute('srcset') || '')
  return m && +m[2] > 0 ? +m[1] / +m[2] : 0
}

/** CSS pixels the image needs: a cropped ("cover") image is drawn larger than its box. */
function neededWidth(el, w, h) {
  const ratio = getComputedStyle(el).objectFit === 'cover' ? ratioOf(el) : 0
  return ratio > 0 && h > 0 ? Math.max(w, h * ratio) : w
}

function fit(el, w, h) {
  if (!el.getAttribute('srcset') || !(w > 0)) return
  const need = Math.ceil(neededWidth(el, w, h))
  const now = parseInt(el.getAttribute('sizes'), 10)
  // Once a file is chosen, keep it: a second download costs more than a slightly
  // smaller or larger file. Only a much bigger box (a phone turned sideways) asks again.
  if (el.currentSrc && !(Number.isFinite(now) && need > now * 1.5)) return
  if (now !== need) {
    el.setAttribute('sizes', `${need}px`)
    // Its WebP <source> (src/utils/webp.js) picks with the same width.
    if (el.parentElement?.tagName === 'PICTURE') {
      for (const s of el.parentElement.querySelectorAll('source[type="image/webp"]')) s.setAttribute('sizes', `${need}px`)
    }
  }
}

const pxOf = (v) => {
  const m = /^(\d+(?:\.\d+)?)px$/.exec(String(toCssLength(v) || ''))
  return m ? Math.ceil(+m[1]) : 0
}

const pctOf = (v) => {
  const m = /^(\d+(?:\.\d+)?)%$/.exec(String(v ?? '').trim())
  return m ? +m[1] / 100 : 0
}

/**
 * `sizes` for an Image block's picture known from its settings, for its first paint: the
 * page's first image loads before v-fit-sizes can measure it (a 118px logo would otherwise
 * load a file for the whole screen width). Image Width / Max Width in px, else the block's own
 * Width / Max Width in px (Style → Size) times the image's width in %.
 *   d: the block's data, style: the block's style.
 */
export function blockImageSizes(d, style) {
  const w = asResponsive(d?.image_width)
  const max = asResponsive(d?.image_max_width)
  const bw = asResponsive(style?.width)
  const bmax = asResponsive(style?.max_width)
  const at = (device, vw) => {
    const px = pxOf(w[device])
    if (px) return `${px}px`
    const share = pctOf(w[device]) || 1
    const box = pxOf(bw[device]) || pxOf(bmax[device])
    if (box) return `${Math.ceil(box * share)}px`
    const cap = pxOf(max[device])
    return cap ? `min(${vw}vw, ${cap}px)` : `${vw}vw`
  }
  return `(max-width: 767px) ${at('mobile', 100)}, (max-width: 1023px) ${at('tablet', 50)}, ${at('desktop', 50)}`
}

/** v-fit-sizes: keeps an <img>'s `sizes` at the width it's really drawn at. */
export const vFitSizes = {
  mounted(el) {
    if (typeof ResizeObserver === 'undefined') return
    if (!observer) observer = new ResizeObserver((entries) => {
      for (const e of entries) {
        const box = e.contentRect
        boxes.set(e.target, box)
        fit(e.target, box.width, box.height)
      }
    })
    observer.observe(el)
  },
  updated(el) {
    const box = boxes.get(el)
    if (box) fit(el, box.width, box.height)
  },
  unmounted(el) {
    observer?.unobserve(el)
    boxes.delete(el)
  },
}
