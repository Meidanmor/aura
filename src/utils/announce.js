/**
 * Screen reader messages: one hidden live region per kind, added to <body> on first use (browser only,
 * outside the Vue app, so the server's HTML and hydration never see it).
 *
 *   announce('3 products')                 // polite: read when the reader is done with what it says
 *   announce('Coupon not valid', 'assertive')
 *
 * The same text twice in a row is still read (the region is emptied first).
 * While focus is inside an open dialog or drawer (aria-modal), the region goes inside it: Chrome hides
 * everything outside an aria-modal panel from screen readers, a live region too.
 */

const timers = new WeakMap()

function region(kind) {
  const modal = document.activeElement?.closest?.('[aria-modal="true"]')
  const host = modal || document.body
  const found = [...host.children].find((c) => c.classList?.contains('sr-announcer') && c.getAttribute('aria-live') === kind)
  if (found) return found
  const el = document.createElement('div')
  el.className = 'sr-only sr-announcer'
  el.setAttribute('aria-live', kind)
  el.setAttribute('aria-atomic', 'true')
  if (kind === 'assertive') el.setAttribute('role', 'alert')
  else el.setAttribute('role', 'status')
  // Plain inline style so it stays hidden without any stylesheet.
  el.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0;'
  el.dataset.born = String(Date.now())
  host.appendChild(el)
  return el
}

export function announce(text, kind = 'polite') {
  if (typeof document === 'undefined' || !document.body) return
  const msg = String(text ?? '').trim()
  if (!msg) return
  const k = kind === 'assertive' ? 'assertive' : 'polite'
  const el = region(k)
  el.textContent = ''
  clearTimeout(timers.get(el))
  // A short gap so the reader sees a change even for the same words; longer for a region just added
  // (a reader may not watch it yet).
  const fresh = Date.now() - Number(el.dataset.born || 0) < 300
  timers.set(el, setTimeout(() => { el.textContent = msg }, fresh ? 300 : 60))
}
