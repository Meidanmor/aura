// Colour swatches (2026-12-12): an attribute value may carry { color, color2, image } from the store
// (Qwoo_Swatches). A value with one shows as a round swatch; two colours make a split circle.
export function swatchStyle (sw) {
  if (!sw) return null
  if (sw.image) return { background: `center / cover no-repeat url("${String(sw.image).replace(/["\\]/g, '')}")` }
  if (!sw.color) return null
  return { background: sw.color2 ? `linear-gradient(135deg, ${sw.color} 50%, ${sw.color2} 50%)` : sw.color }
}

/** True when any of the list's values has a swatch (then the whole list is drawn as swatches). */
export const hasSwatches = (list) => (list || []).some((o) => o && swatchStyle(o.swatch))
