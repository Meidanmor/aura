// src/utils/replay-svg.js
/**
 * An SVG picture that moves (a logo with a swinging hammock, 2026-12-30) plays once, when the page opens. This plays it again:
 *   'hover'   when the mouse points at it
 *   'scroll'  also when the shopper starts scrolling, at most once in REST_MS
 * A browser never restarts a picture it already has, so the same file is given to it under a new address (a blob of its own).
 * Never for people who asked for less motion (their system, or the store's accessibility tool).
 */
const REST_MS = 14000
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function replaySvg(root, how) {
  if (typeof window === 'undefined' || !root || !['hover', 'scroll'].includes(how)) return () => {}
  const files = new Map()
  let last = performance.now()
  let off = false

  async function playOne(img) {
    const src = img.dataset.replaySrc || img.currentSrc || img.src
    if (!/\.svg(\?|$)/i.test(src)) return
    img.dataset.replaySrc = src
    if (!files.has(src)) files.set(src, fetch(src).then((r) => (r.ok ? r.text() : '')).catch(() => ''))
    const text = await files.get(src)
    if (!text || off) return
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
    const next = new Image()
    next.src = url
    // Ready before it's shown: the logo never blinks.
    try { await next.decode() } catch { URL.revokeObjectURL(url); return }
    if (off) { URL.revokeObjectURL(url); return }
    const before = img.src
    img.src = url
    if (before.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(before), 1000)
  }
  function play(rest) {
    const now = performance.now()
    if (off || calm() || now - last < rest) return
    last = now
    // The one on screen (a header holds a light and a dark logo).
    for (const img of root.querySelectorAll('img')) if (img.getClientRects().length) playOne(img)
  }
  const onHover = (e) => { if (e.pointerType === 'mouse') play(3000) }
  const onScroll = () => play(REST_MS)
  root.addEventListener('pointerenter', onHover)
  if (how === 'scroll') window.addEventListener('scroll', onScroll, { passive: true })
  return () => { off = true; root.removeEventListener('pointerenter', onHover); window.removeEventListener('scroll', onScroll) }
}
