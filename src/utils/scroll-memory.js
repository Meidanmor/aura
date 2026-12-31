/**
 * Where the shopper was on a page, for a refresh (and for coming back from another site).
 *
 * vue-router (4.6) keeps the place only when the tab is hidden: on a refresh its save comes too
 * late, so the page came back to wherever the shopper was the last time they looked at another
 * app or tab (owner's video, 2026-12-31). So the place is kept here while the page scrolls, in
 * sessionStorage (this tab only), one per step of the tab's history. Not in history.state:
 * changing that on every scroll would tell visit counters the address changed.
 *
 * - EARLY_SCROLL_SCRIPT (src-ssr/middlewares/render.js) puts the page there before the app starts,
 *   so it doesn't show its top first.
 * - placeAfterRefresh() (src/router/index.js) does it once more when the app has started.
 * - settleAt() keeps the page there while it still grows (products that load a moment later push it
 *   away), until the shopper touches it. Back and Forward inside the store use it too, with the
 *   router's own place.
 */
const KEEP = 'qwoo-scroll'
const MOST = 40

/** A step of the tab's history: its number (the router's) and the page. The same page visited twice has two. */
const step = () => `${window.history.state?.position ?? 0}${window.location.pathname}`

// A step of the history the shopper was on before carries the router's note already; a page opened anew has none.
// Read here, before the router starts and writes its own.
const HAD_NOTE = typeof window !== 'undefined' && window.history.state?.position != null

/** Only when this load is a refresh or a return, never for a page opened anew. Two signs, because not every phone names a refresh "reload". */
const cameBack = () => HAD_NOTE || ['reload', 'back_forward'].includes(performance.getEntriesByType?.('navigation')[0]?.type)

function read() {
  try { return JSON.parse(window.sessionStorage.getItem(KEEP)) || {} } catch { return {} }
}

// Nothing is written until the page is back in its place: its own first moves would overwrite it.
let ready = false
let timer = 0

function write() {
  clearTimeout(timer)
  timer = 0
  if (!ready) return
  const all = read()
  const key = step()
  // A menu, drawer or popup holds the page still by moving it up: its place then reads as 0, and the real one is that move.
  const y = Math.max(0, Math.round(window.scrollY || -parseFloat(document.body.style.top) || 0))
  if (all[key] === y) return
  delete all[key]
  all[key] = y
  const names = Object.keys(all)
  for (const old of names.slice(0, Math.max(0, names.length - MOST))) delete all[old]
  try { window.sessionStorage.setItem(KEEP, JSON.stringify(all)) } catch { /* private mode */ }
}
const soon = () => { if (!timer) timer = setTimeout(write, 200) }

export function installScrollMemory(router) {
  window.addEventListener('scroll', soon, { passive: true })
  window.addEventListener('pagehide', write)
  router.afterEach(soon)
}

const HANDS = ['wheel', 'touchstart', 'keydown', 'pointerdown']
let letGo = null

/** To `y`, and there again each time the page grows, until it rests (or the shopper moves). For scrollBehavior: the router itself then does nothing. */
export function settleAt(y) {
  letGo?.()
  ready = false
  const until = performance.now() + 6000
  let tall = -1
  let rest = 0
  let next = 0
  const end = () => {
    clearTimeout(next)
    for (const n of HANDS) window.removeEventListener(n, end)
    letGo = null
    ready = true
    soon()
  }
  letGo = end
  for (const n of HANDS) window.addEventListener(n, end, { passive: true })
  const look = () => {
    const now = performance.now()
    const height = document.documentElement.scrollHeight
    const room = height - window.innerHeight
    // Only when the page's length changed: a scroll story that walks to its stop is left alone.
    if (height !== tall) {
      tall = height
      rest = now
      const to = Math.max(0, Math.min(y, room))
      if (Math.abs(window.scrollY - to) > 1) window.scrollTo({ left: 0, top: to, behavior: 'instant' })
    }
    if ((room >= y - 1 && now - rest > 700) || now > until) end()
    else next = setTimeout(look, 60)
  }
  look()
  return false
}

/**
 * For the router's scrollBehavior on the first page of a load: back to the place, or null for a page
 * opened anew. `fallback` is the router's own (only where the browser keeps nothing for us).
 */
export function placeAfterRefresh(fallback = null) {
  const y = cameBack() ? read()[step()] ?? fallback?.top : null
  if (typeof y === 'number') return settleAt(y)
  ready = true
  soon()
  return null
}

/** The same, before the app starts: written into the page after its content (needs no import). */
export const EARLY_SCROLL_SCRIPT = `(function(){try{var s=history.state,n=performance.getEntriesByType('navigation')[0];if(!(s&&s.position!=null)&&!(n&&(n.type==='reload'||n.type==='back_forward')))return;var y=(JSON.parse(sessionStorage.getItem('${KEEP}'))||{})[((s&&s.position)||0)+location.pathname];if(y>1)scrollTo({left:0,top:y,behavior:'instant'})}catch(e){}})()`
