/**
 * One layout for every floating button (Store builder → Floating buttons): Contact, the cookie button,
 * Accessibility and Help. Each corner holds a stack, bottom to top in the owner's order, all the same size
 * with the same gap, so no button covers another. The stacks rest at the owner's distance from the edge and move
 * only when something is really in their way, by exactly what it takes (owner, 2026-12-30: no steady height for
 * the whole page):
 *  - lift: a bar that shows now (the cookie banner, Add to home screen, the floating Add To Cart bar) or a small
 *    fixed thing (a floating cart) under the stack: it stands one gap above it, and comes back down when it goes.
 *  - push: the page's very end would leave a small link or button under it, with no more scrolling to free it:
 *    the last pixels of the page push the stack up together with the scroll, and back down on the way up.
 *
 * Shoppers may move a button the owner allowed: press and hold, drag; it snaps to the nearer side at the
 * height it was dropped, is remembered on this device (localStorage `qwoo_dock`) and comes back with the
 * reset badge, the accessibility panel's "Put the floating buttons back", or when the owner changes the
 * places (`reset`).
 *
 * Settings come from the live pointer (window.__QWOO_SITE__.floating, the store's shop_builder_options
 * `floating`): { size, edge, gap, align, reset, buttons: { id: { place: start | end | own, order, move, phone } } }.
 * `own` (Help only): where its own settings put it (a side tab, the middle of the bottom).
 * Browser only: the buttons are drawn after hydration.
 */
import { reactive } from 'vue'

export const DOCK_DEFAULTS = {
  size: 52,
  edge: 16,
  gap: 12,
  align: 'bottom', // which line a smaller button shares with the others: top | center | bottom
  reset: 0,
  buttons: {
    contact: { place: 'start', order: 1, move: false, phone: true },
    cookie: { place: 'start', order: 2, move: false, phone: true },
    a11y: { place: 'end', order: 1, move: false, phone: true },
    help: { place: 'own', order: 2, move: false, phone: true },
  },
}
const KEY = 'qwoo_dock'
// Things that aren't ours but sit at the bottom: the stacks go above them.
// The floating Add To Cart bar only while it shows: hidden, it still has a size and a place.
const OBSTACLES = '.ia, .ckb-banner, .sticky-cart.is-shown, .floating-cart, .widget-floating, .qbk__cta--stick, .bkbar:not(.bkbar--away)'

export const dock = reactive({
  cfg: DOCK_DEFAULTS,
  present: {}, // id → true while the button wants to show
  pos: {}, // id → { side: 'left' | 'right', bottom, idx, count, moved }
  moved: {}, // id → { side, y }: the shopper's own place (y = px from the bottom)
  lift: { left: 0, right: 0 }, // above the bars that show now
  push: { left: 0, right: 0 }, // up from the small buttons at the page's very end
  phone: false,
  dragging: '',
  badge: '', // the button just moved: its "back to place" shows for a moment
})

const num = (v, min, max, d) => (Number.isFinite(+v) ? Math.min(max, Math.max(min, Math.round(+v))) : d)
function readCfg() {
  const c = (typeof window !== 'undefined' && window.__QWOO_SITE__?.floating) || {}
  const buttons = {}
  for (const [id, d] of Object.entries(DOCK_DEFAULTS.buttons)) {
    const b = c.buttons?.[id] || {}
    const places = id === 'help' ? ['start', 'end', 'own'] : ['start', 'end']
    buttons[id] = {
      place: places.includes(b.place) ? b.place : d.place,
      order: num(b.order, 1, 9, d.order),
      move: b.move === undefined ? d.move : !!b.move,
      phone: b.phone === undefined ? d.phone : !!b.phone,
    }
  }
  return {
    size: [44, 52, 60].includes(+c.size) ? +c.size : DOCK_DEFAULTS.size,
    edge: num(c.edge, 8, 40, DOCK_DEFAULTS.edge),
    gap: num(c.gap, 6, 24, DOCK_DEFAULTS.gap),
    align: ['top', 'center', 'bottom'].includes(c.align) ? c.align : DOCK_DEFAULTS.align,
    reset: Number(c.reset) || 0,
    buttons,
  }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ v: dock.cfg.reset, moved: dock.moved })) } catch { /* private window */ }
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (s && s.v === dock.cfg.reset && s.moved && typeof s.moved === 'object') {
      for (const [id, m] of Object.entries(s.moved)) {
        if (dock.cfg.buttons[id]?.move && (m.side === 'left' || m.side === 'right') && Number.isFinite(m.y)) dock.moved[id] = { side: m.side, y: m.y }
      }
    }
  } catch { /* nothing saved */ }
}

const physical = (place) => {
  const rtl = document.documentElement.dir === 'rtl'
  return place === 'start' ? (rtl ? 'right' : 'left') : (rtl ? 'left' : 'right')
}

/** The width a side's stack takes (the Help pill and the cookie pill are wider than the round buttons). */
function stackWidth(side) {
  let w = dock.cfg.size
  for (const el of document.querySelectorAll('[data-dock]')) {
    if (el.style[side] && !el.classList.contains('dock-back')) w = Math.max(w, el.offsetWidth)
  }
  return w
}
const zone = (side) => {
  const w = stackWidth(side)
  const x = side === 'left' ? dock.cfg.edge : window.innerWidth - dock.cfg.edge - w
  return { left: x, right: x + w }
}
let midNow = 0
function measure() {
  dock.phone = window.innerWidth < 600
  const { edge, gap } = dock.cfg
  const lift = { left: 0, right: 0 }
  let mid = 0 // the same for the middle of the bottom (a story's skip button, app.css .sb-scene-skip)
  const zones = { left: zone('left'), right: zone('right') }
  for (const el of document.querySelectorAll(OBSTACLES)) {
    if (el.closest('[data-dock]')) continue
    let r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none') continue
    // A fixed bar still sliding in (a transform) counts where it ends up, so the buttons move with it, not after it.
    if (cs.position === 'fixed' && cs.transform !== 'none') {
      r = { left: r.left, right: r.right, width: r.width, top: el.offsetTop, bottom: el.offsetTop + el.offsetHeight }
    }
    if (r.bottom < window.innerHeight - 160) continue
    if (r.left < window.innerWidth / 2 + 90 && r.right > window.innerWidth / 2 - 90) mid = Math.max(mid, Math.round(window.innerHeight - r.top + gap - edge))
    // One gap above it, only on a side it really reaches (on a computer the cookie banner leaves the corners free).
    for (const side of ['left', 'right']) {
      if (r.left < zones[side].right + 8 && r.right > zones[side].left - 8) {
        lift[side] = Math.max(lift[side], Math.round(window.innerHeight - r.top + gap - edge))
      }
    }
  }
  if (lift.left !== dock.lift.left || lift.right !== dock.lift.right) dock.lift = lift
  if (mid !== midNow) { midNow = mid; document.documentElement.style.setProperty('--dock-mid', `${mid}px`) }
}

/**
 * The page's end: nothing more to scroll, so a small control under a stack (the last share button, a footer link)
 * couldn't be pressed. The stack ends just above it, and gets there with the scroll: `up` is what the very end needs,
 * and `left` pixels before the end it is `up - left`. So it never jumps, and stays at rest on the rest of the page
 * (anywhere else the shopper scrolls the control out from under the button). Wide things (a card, a full-width button)
 * don't count: plenty of them stays free to press.
 */
const MAX_PUSH = 160
const isFixed = (el) => {
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    if (getComputedStyle(e).position === 'fixed') return true
  }
  return false
}
let lowKey = ''
let low = []
function pushUp() {
  // A popup or drawer that holds the page still (Quasar) also changes its height: nothing moves until it closes.
  if (dock.dragging || document.qScrollPrevented) return
  const { size, edge, gap, buttons } = dock.cfg
  const page = document.documentElement.scrollHeight
  const left = Math.max(0, page - window.innerHeight - window.scrollY)
  const push = { left: 0, right: 0 }
  if (left < MAX_PUSH) {
    const count = (side) => Object.keys(buttons).filter((id) => dock.present[id] && (!dock.phone || buttons[id].phone) && buttons[id].place !== 'own' && !dock.moved[id] && physical(buttons[id].place) === side).length
    const n = { left: count('left'), right: count('right') }
    const base = { left: edge + dock.lift.left, right: edge + dock.lift.right }
    const reach = Math.max(base.left, base.right) + MAX_PUSH + Math.max(n.left, n.right) * (size + gap)
    // The small controls near the end, looked up again only when the page changes.
    const key = [location.pathname, page, window.innerWidth, reach].join()
    if (key !== lowKey) {
      lowKey = key
      low = [...document.querySelectorAll('a[href], button, input, select, textarea, [role="button"]')].filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width && r.height && r.width < size * 2.5 && window.innerHeight - r.bottom + left < reach && window.innerHeight - r.top + left > 0
          && !el.closest('[data-dock]') && getComputedStyle(el).visibility !== 'hidden' && !isFixed(el)
      })
    }
    // Where each stands once the page is at its end, measured up from the screen's bottom.
    const spots = low.map((el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, from: window.innerHeight - r.bottom + left, to: window.innerHeight - r.top + left }
    }).filter((s) => s.to > s.from)
    for (const side of ['left', 'right']) {
      if (!n[side]) continue
      const z = zone(side)
      const near = spots.filter((s) => s.left < z.right - 2 && s.right > z.left + 2)
      const covers = (up) => near.some((s) => {
        for (let i = 0; i < n[side]; i++) {
          const y = base[side] + up + i * (size + gap)
          if (s.from < y + size - 1 && s.to > y + 1) return true
        }
        return false
      })
      // The smallest step that frees them all: none, or a button standing just above one of them.
      const steps = [0]
      for (const s of near) for (let i = 0; i < n[side]; i++) steps.push(Math.ceil(s.to + 6 - base[side] - i * (size + gap)))
      const up = steps.filter((v) => v >= 0 && v <= MAX_PUSH).sort((a, b) => a - b).find((v) => !covers(v)) || 0
      push[side] = Math.max(0, Math.round(up - left))
    }
  }
  if (push.left !== dock.push.left || push.right !== dock.push.right) dock.push = push
}

/** Works out every button's place. Called whenever something changes. */
export function layoutDock() {
  if (typeof window === 'undefined') return
  const { size, edge, gap, buttons } = dock.cfg
  const pos = {}
  const shown = (id) => dock.present[id] && (!dock.phone || buttons[id].phone) && buttons[id].place !== 'own'
  const tops = {}
  for (const side of ['left', 'right']) {
    const ids = Object.keys(buttons)
      .filter((id) => shown(id) && !dock.moved[id] && physical(buttons[id].place) === side)
      .sort((a, b) => buttons[a].order - buttons[b].order)
    let y = edge + dock.lift[side]
    ids.forEach((id, idx) => {
      pos[id] = { side, bottom: y, idx, count: ids.length, moved: false }
      y += size + gap
    })
    tops[side] = y + dock.push[side]
  }
  for (const [id, m] of Object.entries(dock.moved)) {
    if (!shown(id)) continue
    // Never on top of the stack on its side: pushed above it. Never under the top of the screen.
    const most = window.innerHeight - size - 72
    pos[id] = { side: m.side, bottom: Math.max(0, Math.min(most, Math.max(m.y, tops[m.side]))), idx: 0, count: 1, moved: true }
  }
  dock.pos = pos
}

let started = false
/** Once, in the browser (MainLayout, after hydration). */
export function initDock() {
  if (started || typeof window === 'undefined') return
  started = true
  dock.cfg = readCfg()
  load()
  const all = () => { measure(); pushUp(); layoutDock() }
  all()
  // The bars tell when they come and go (dockRefresh); this catches the ones that don't.
  setInterval(all, 1000)
  window.addEventListener('resize', all)
  // (Phones: the accessibility button no longer steps aside while scrolling down: owner, 2026-12-13.)
  let restTimer = 0
  let frame = 0
  window.addEventListener('scroll', () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; const was = dock.push; pushUp(); if (dock.push !== was) layoutDock() })
    clearTimeout(restTimer)
    restTimer = setTimeout(all, 200)
  }, { passive: true })
}

/** Something the buttons move away from (Add to home screen card…) just showed or went: place them now, not on the next second. */
export function dockRefresh() {
  if (!started) return
  measure()
  pushUp()
  layoutDock()
}

/** A button says it's there (or gone). */
export function dockShow(id, on) {
  if (!started) initDock()
  if (!!dock.present[id] === !!on) return
  dock.present = { ...dock.present, [id]: !!on }
  layoutDock()
}

/**
 * The button's place as inline style, or null when it isn't in the dock (Help in its own place). `own`: a button
 * drawn smaller than the others (Accessibility on phones) shares the line the owner chose with them (`align`: their
 * bottoms, middles or tops). Across: in the middle of its stack, or at the edge when it stands alone in its corner.
 */
export function dockStyle(id, own = dock.cfg.size) {
  const p = dock.pos[id]
  if (!p) return null
  const { size, edge, align } = dock.cfg
  const less = size - own
  const x = p.count > 1 ? less / 2 : 0
  const y = align === 'top' ? less : align === 'center' ? less / 2 : 0
  const push = p.moved ? 0 : dock.push[p.side]
  // left / right inline: CSS left / right would be mirrored on right-to-left pages.
  return {
    position: 'fixed',
    [p.side]: `calc(${edge + x}px + env(safe-area-inset-${p.side}, 0px))`,
    bottom: `calc(${p.bottom + y}px + env(safe-area-inset-bottom, 0px))`,
    '--dock-size': `${own}px`,
    // Follows the scroll at the page's end, so without the lift's easing.
    translate: push ? `0 -${push}px` : 'none',
    zIndex: 990,
    transition: dock.dragging === id ? 'none' : 'bottom .25s ease',
  }
}

/** Whether the button is in the dock and hidden on this screen (phones). */
export function dockHidden(id) {
  return dock.phone && !dock.cfg.buttons[id]?.phone
}

/** The shopper's own place forgotten: one button, or all of them. */
export function dockReset(id = '') {
  if (id) delete dock.moved[id]
  else Object.keys(dock.moved).forEach((k) => delete dock.moved[k])
  dock.badge = ''
  save()
  layoutDock()
}
export const dockHasMoved = () => Object.keys(dock.moved).length > 0

let badgeTimer = 0
/**
 * Press-and-hold dragging, for a button the owner allows to move. Use on the button's wrapper:
 * @pointerdown="drag.down($event, el)" and @click.capture="drag.click". A drag never also clicks.
 */
export function dockDrag(id) {
  let hold = 0, sx = 0, sy = 0, el = null, moved = false, pid = 0
  const move = (e) => {
    if (dock.dragging !== id) {
      // Moving before the hold ends: it's a scroll or a swipe, not a drag.
      if (hold && Math.hypot(e.clientX - sx, e.clientY - sy) > 8) cancel()
      return
    }
    e.preventDefault()
    moved = true
    const s = dock.cfg.size
    el.style.left = `${Math.max(0, Math.min(window.innerWidth - s, e.clientX - s / 2))}px`
    el.style.right = 'auto'
    el.style.bottom = `${Math.max(0, Math.min(window.innerHeight - s, window.innerHeight - e.clientY - s / 2))}px`
  }
  const cancel = () => {
    clearTimeout(hold)
    hold = 0
    el?.classList.remove('dock-holding')
    window.removeEventListener('pointermove', move)
  }
  const up = (e) => {
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    cancel()
    if (dock.dragging !== id) return
    el.classList.remove('dock-dragging')
    try { el.releasePointerCapture(pid) } catch { /* already released */ }
    el.style.left = el.style.right = el.style.bottom = ''
    if (moved) {
      const side = e.clientX < window.innerWidth / 2 ? 'left' : 'right'
      dock.moved[id] = { side, y: Math.round(window.innerHeight - e.clientY - dock.cfg.size / 2) }
      save()
      dock.badge = id
      clearTimeout(badgeTimer)
      badgeTimer = setTimeout(() => { if (dock.badge === id) dock.badge = '' }, 6000)
    }
    setTimeout(() => { dock.dragging = '' }, 0)
    layoutDock()
  }
  return {
    down(e, target) {
      if (!dock.cfg.buttons[id]?.move || e.button > 0 || !target) return
      el = target
      sx = e.clientX
      sy = e.clientY
      pid = e.pointerId
      moved = false
      el.classList.add('dock-holding')
      window.addEventListener('pointermove', move, { passive: false })
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', up)
      hold = setTimeout(() => {
        hold = 0
        dock.dragging = id
        el.classList.remove('dock-holding')
        el.classList.add('dock-dragging')
        try { el.setPointerCapture(pid) } catch { /* fine without */ }
        navigator.vibrate?.(15)
      }, 400)
    },
    // The click that ends a drag does nothing.
    click(e) {
      if (dock.dragging === id || moved) {
        e.preventDefault()
        e.stopImmediatePropagation()
        moved = false
      }
    },
  }
}
