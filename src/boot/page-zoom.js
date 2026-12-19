/**
 * Pinch zoom (browser only). app.css lets two fingers zoom every page; this keeps the store's own swipes (drawers,
 * slides, sheets) out of the way while that happens:
 *  - while the page is zoomed, <html> has `is-page-zoomed`: one finger moves the page in every direction (app.css)
 *  - a touch with two fingers, or any touch on a zoomed page, never reaches a swipe handler, so the browser zooms
 *    and moves the page instead of changing a slide or pulling in a drawer. Taps still click.
 * What zooms by itself (the picture viewer, a 3D model) keeps its own two fingers on a page that isn't zoomed.
 */
const OWN_PINCH = '.lightbox-stage, model-viewer, [data-own-pinch]'

let zoomed = false

/** Is the page zoomed in by the shopper right now? */
export const isPageZoomed = () => zoomed

function update () {
  // A hair over 1 is rounding, not a zoom.
  const now = (window.visualViewport?.scale || 1) > 1.02
  if (now === zoomed) return
  zoomed = now
  document.documentElement.classList.toggle('is-page-zoomed', zoomed)
}

function guard (e) {
  if (!zoomed && e.touches.length < 2) return
  if (!zoomed && e.target instanceof Element && e.target.closest(OWN_PINCH)) return
  e.stopImmediatePropagation()
}

export default () => {
  if (typeof window === 'undefined' || !window.visualViewport) return
  update()
  window.visualViewport.addEventListener('resize', update, { passive: true })
  // First in line: capture on the window, before any swipe handler. touchend still arrives, so a swipe that had
  // started ends cleanly.
  window.addEventListener('touchstart', guard, { capture: true, passive: true })
  window.addEventListener('touchmove', guard, { capture: true, passive: true })
}
