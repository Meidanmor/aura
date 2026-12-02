/**
 * Measurements of the drawn page for the store designer's last look (yallaflow-ai, 2026-12-02: run 6's sideways
 * row drew as one narrow column while every field looked right). Runs only inside the dashboard's hidden shot
 * frames (src/utils/preview-shot.js asks for it with `measure`), after the page was scrolled through, pictures
 * loaded and entrance animations shown finished, so it measures what a shopper sees on this screen width.
 *
 * → { width, height, items: [ { k, ids, … } ], rows: [ { id, n, widths } ] }
 *   k: row_one | row_wide (sideways rows), wide_page | past_edge (sideways overflow), btn_wrap | heading_lines |
 *      word_cut | spaced (text; spaced = Hebrew / Arabic letters spread apart), ph | broken (pictures),
 *      first_no_words (the first screen has no heading), contrast, products_late (home: the first product card is
 *      fully on screen only past two screens; run 8).
 *   ids: the block / section ids around the thing, innermost first (the designer's builder ids).
 *
 * Read-only: it never changes the page, except `markOneLine` / `unmarkOneLine`, which the shot uses so a text that
 * fits on one line here stays on one line in the picture (the picture library lays text out again, a hair wider).
 */
import { checkContrast } from 'src/utils/preview-check.js'

const HOST = '[data-block-id], [data-section-id]'
const MAX_ITEMS = 24
// Grey pictures the designer puts in while a picture is on its way (yallaflow-ai placeholders / slots).
const PH_RE = /\/(placeholder-(wide|square|tall)|picture-coming-)[^/?#]*$/i
// Rows that scroll or move sideways on purpose: what sits in them may reach past the screen edge.
const SCROLLERS = '.sb-scene, .q-carousel, .q-scrollarea, [class*="carousel"], [class*="swiper"], [class*="marquee"], [class*="ticker"], .sc-cards, .q-drawer, .q-menu, .q-dialog'
const GRIDS = '.product-grid-block__grid, .category-grid, .blog-posts-grid, .latest-posts-grid, .testimonials-grid'

function idsOf(el) {
  const ids = []
  for (let h = el?.closest?.(HOST); h && ids.length < 4; h = h.parentElement?.closest(HOST)) {
    ids.push(h.dataset.blockId || h.dataset.sectionId)
  }
  return ids
}

function shown(el) {
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return null
  const cs = getComputedStyle(el)
  if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.1) return null
  return r
}

const textOf = (el) => (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)

/** Lines a text takes: its text nodes' line boxes (icons left out). */
function lineCount(el) {
  const tops = []
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.nodeValue.trim() || t.parentElement?.closest('.q-icon, i, svg, .material-icons')) continue
    range.selectNodeContents(t)
    for (const b of range.getClientRects()) {
      if (b.width < 2 || b.height < 4) continue
      if (!tops.some((top) => Math.abs(top - b.top) < b.height / 2)) tops.push(b.top)
    }
  }
  return tops.length
}

/** How far a text's own letters reach past its box (a word wider than the box), in px. */
function textOverhang(el, box) {
  const range = document.createRange()
  range.selectNodeContents(el)
  let over = 0
  for (const b of range.getClientRects()) {
    if (b.width < 2) continue
    over = Math.max(over, b.right - box.right, box.left - b.left)
  }
  return over
}

/*
 * Inside a row that really scrolls or moves sideways on purpose. Run 7 (2026-12-02): a gallery wall of three category
 * cards ran past a phone's edge and wasn't reported, because its grid only *could* scroll (overflow-x auto, nothing
 * to scroll) or sat in a carousel-like class. Now the row must stay inside the screen and actually hold more than it
 * shows; a row that itself runs past the edge is reported.
 */
const vwNow = () => document.documentElement.clientWidth || window.innerWidth
const insideScreen = (n) => { const r = n.getBoundingClientRect(); return r.left >= -8 && r.right <= vwNow() + 8 }
const inScroller = (el) => {
  const named = el.closest(SCROLLERS)
  if (named && (named.matches('.sb-scene, .q-drawer, .q-menu, .q-dialog') || insideScreen(named))) return true
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const ox = getComputedStyle(n).overflowX
    if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth + 2 && insideScreen(n)) return true
  }
  return false
}

const HEBREW = /[֐-׿؀-ۿ]/
/** Hebrew / Arabic text drawn with letter spacing (run 7: "כ ס ף ,  ב ע ב ו ד ת  י ד" in the hero's kicker). */
function spacedLetters(max, add) {
  const main = document.getElementById('main-content') || document.body
  let n = 0
  for (const el of main.querySelectorAll('p, span, h1, h2, h3, h4, h5, h6, a, .q-btn, button, div')) {
    if (n >= 4) return
    if (!el.firstChild || [...el.childNodes].every((c) => c.nodeType !== 3 || !c.nodeValue.trim())) continue
    const ls = parseFloat(getComputedStyle(el).letterSpacing)
    if (!(ls > 0.5)) continue
    const text = textOf(el)
    if (!HEBREW.test(text)) continue
    const r = shown(el)
    if (!r || r.top + window.scrollY > max) continue
    n++
    add({ k: 'spaced', ids: idsOf(el), text, px: Math.round(ls * 10) / 10 })
  }
}

/* ---------- sideways rows ---------- */

function sidewaysRows(vw, add, rows) {
  for (const scene of document.querySelectorAll('.sb-scene--sideways')) {
    if (scene.classList.contains('sc-off') || !shown(scene)) continue
    const inner = scene.querySelector(':scope > .sb-scene-pin > .sb-inner')
    if (!inner) continue
    const widths = []
    for (const item of inner.children) {
      if (!item.classList.contains('sb-block') || !shown(item)) continue
      const grid = item.classList.contains('sc-cards') ? item.querySelector(GRIDS) : null
      if (grid) {
        for (const card of grid.children) {
          const r = shown(card)
          if (r) widths.push(Math.round(r.width))
        }
      } else {
        widths.push(Math.round(item.getBoundingClientRect().width))
      }
    }
    const id = scene.dataset.sceneId || idsOf(inner)[0] || ''
    rows.push({ id, n: widths.length, widths: widths.slice(0, 6) })
    if (widths.length < 2) add({ k: 'row_one', ids: [id], n: widths.length, widths: widths.slice(0, 3) })
    else if (Math.max(...widths) > vw * 0.9) add({ k: 'row_wide', ids: [id], n: widths.length, w: Math.max(...widths) })
  }
}

/* ---------- sideways overflow ---------- */

function overflow(vw, max, add) {
  const root = document.documentElement
  const offenders = []
  const main = document.getElementById('q-app') || document.body
  for (const el of main.querySelectorAll(HOST)) {
    const r = el.getBoundingClientRect()
    if (r.top + window.scrollY > max || r.width < 2 || r.height < 2) continue
    const by = Math.max(r.right - vw, -r.left)
    if (by <= 8 || inScroller(el)) continue
    // Only what a shopper misses: text, a button or a picture, not a decoration bleeding on purpose.
    if (!textOf(el) && !el.querySelector('img, video, .q-btn, button')) continue
    // The outermost one only (its blocks reach past with it).
    if (offenders.some((o) => o.el.contains(el))) continue
    offenders.push({ el, by: Math.round(by) })
  }
  if (root.scrollWidth > vw + 2) {
    add({ k: 'wide_page', w: root.scrollWidth, ids: offenders.slice(0, 3).flatMap((o) => idsOf(o.el).slice(0, 1)) })
  }
  for (const o of offenders.slice(0, 5)) add({ k: 'past_edge', ids: idsOf(o.el), by: o.by, text: textOf(o.el) })
}

/* ---------- text ---------- */

function texts(vw, max, add) {
  const phone = vw < 600
  const main = document.getElementById('main-content') || document.body
  // Buttons: one report per text and section (a product grid's twelve "Add to cart" buttons are one problem).
  const btns = new Map()
  for (const el of main.querySelectorAll('.q-btn, button, [role="button"]')) {
    const r = shown(el)
    if (!r || r.top + window.scrollY > max || el.closest('.q-drawer, .q-menu, .q-dialog')) continue
    const text = textOf(el)
    if (!text || text.length > 40) continue
    const lines = lineCount(el)
    if (lines < 2) continue
    const ids = idsOf(el)
    const key = text + '|' + (ids[ids.length - 1] || '')
    const had = btns.get(key)
    if (had) had.count++
    else btns.set(key, { k: 'btn_wrap', ids, text, lines, count: 1 })
  }
  for (const it of [...btns.values()].slice(0, 6)) add(it)

  let cut = 0
  for (const el of main.querySelectorAll('h1, h2, h3, .q-btn')) {
    const r = shown(el)
    if (!r || r.top + window.scrollY > max || inScroller(el)) continue
    const tag = el.tagName
    if (tag === 'H1' || tag === 'H2') {
      const lines = lineCount(el)
      const most = phone ? (tag === 'H1' ? 4 : 5) : (tag === 'H1' ? 3 : 4)
      if (lines > most) add({ k: 'heading_lines', ids: idsOf(el), text: textOf(el), lines })
    }
    if (cut < 4 && textOverhang(el, r) > 4) {
      cut++
      add({ k: 'word_cut', ids: idsOf(el), text: textOf(el) })
    }
  }
}

/* ---------- pictures ---------- */

function pictures(max, add) {
  let ph = 0, broken = 0
  const main = document.getElementById('q-app') || document.body
  for (const img of main.querySelectorAll('img')) {
    const r = img.getBoundingClientRect()
    if (r.top + window.scrollY > max || r.width < 8 || r.height < 8) continue
    const src = img.currentSrc || img.getAttribute('src') || ''
    if (ph < 6 && PH_RE.test(src.split('?')[0].replace(/\.webp$/i, ''))) {
      ph++
      add({ k: 'ph', ids: idsOf(img) })
    } else if (broken < 4 && src && !src.startsWith('data:') && img.complete && !img.naturalWidth) {
      broken++
      add({ k: 'broken', ids: idsOf(img) })
    }
  }
  // Section and block backgrounds (a hero picture is often one).
  for (const el of main.querySelectorAll(HOST)) {
    if (ph >= 6) break
    const r = el.getBoundingClientRect()
    if (r.top + window.scrollY > max || r.width < 8) continue
    const bg = getComputedStyle(el).backgroundImage + ' ' + getComputedStyle(el, '::before').backgroundImage
    const urls = bg.match(/url\((['"]?)(.*?)\1\)/g) || []
    if (urls.some((u) => PH_RE.test(u.replace(/^url\((['"]?)|(['"]?)\)$/g, '').split('?')[0].replace(/\.webp$/i, '')))) {
      ph++
      add({ k: 'ph', ids: idsOf(el) })
    }
  }
}

/* ---------- product cards (run 8, 2026-12-02) ---------- */

// Names and prices inside grids first, one finding per grid: run 8's dark sideways row drew them #3b2416 on #3b2416,
// and the page-wide scan (time-boxed, six findings) can run out before it reaches a row lower on the page.
function cardContrast(add) {
  const main = document.getElementById('main-content') || document.body
  let n = 0
  for (const grid of main.querySelectorAll('.product-grid-block')) {
    if (n >= 4) break
    const found = checkContrast(grid, performance.now() + 150)
    if (!found.length) continue
    n++
    const c = found[0]
    add({ k: 'contrast', ids: c.ids.slice(0, 4), text: c.text, ratio: c.ratio, need: c.need, picture: c.picture ? 1 : 0 })
  }
}

// The home page's first product card, fully on screen only this far down (owner: products within two screens). A
// card in a pinned scene counts from the scene's top (the pin is part of the page's length).
function productsLate(vh, add) {
  const main = document.getElementById('main-content')
  if (!main) return
  const cell = main.querySelector('.product-grid-block__cell')
  if (!cell) return
  const r = cell.getBoundingClientRect()
  if (r.height < 2) return
  const scene = cell.closest('.sb-scene')
  const bottom = scene ? scene.getBoundingClientRect().top + window.scrollY + Math.min(r.height, vh) + 60 : r.bottom + window.scrollY
  if (bottom > vh * 2) add({ k: 'products_late', y: Math.round(bottom), vh: Math.round(vh), ids: idsOf(cell).slice(-2) })
}

/* ---------- the first screen ---------- */

function firstScreen(vh, add) {
  const main = document.getElementById('main-content')
  if (!main) return
  let first = null
  for (const h of main.querySelectorAll('h1, h2, [role="heading"]')) {
    const r = shown(h)
    if (!r || !textOf(h)) continue
    const y = r.top + window.scrollY
    if (first === null || y < first.y) first = { y, el: h }
  }
  if (!first || first.y > vh * 0.85) add({ k: 'first_no_words', y: first ? Math.round(first.y) : 0, ids: first ? idsOf(first.el) : [] })
}

/**
 * Everything above, for the page as it is drawn now. `max`: how far down to look (px); `home`: check that the first
 * screen has a heading. Never throws (a failed part is left out).
 */
export function measurePage({ max = 9000, home = false } = {}) {
  const vw = document.documentElement.clientWidth || window.innerWidth
  const vh = window.innerHeight
  const out = { width: vw, height: Math.min(document.documentElement.scrollHeight, max), items: [], rows: [] }
  const add = (it) => { if (out.items.length < MAX_ITEMS) out.items.push(it) }
  const parts = [
    () => sidewaysRows(vw, add, out.rows),
    () => overflow(vw, max, add),
    () => texts(vw, max, add),
    () => spacedLetters(max, add),
    () => pictures(max, add),
    () => { if (home) firstScreen(vh, add) },
    () => cardContrast(add),
    () => { if (home) productsLate(vh, add) },
    () => {
      const root = document.getElementById('q-app')
      if (!root) return
      for (const c of checkContrast(root, performance.now() + 400).slice(0, 6)) {
        add({ k: 'contrast', ids: c.ids.slice(0, 4), text: c.text, ratio: c.ratio, need: c.need, picture: c.picture ? 1 : 0 })
      }
    },
  ]
  for (const part of parts) {
    try { part() } catch { /* one part failing never stops the others */ }
  }
  return out
}

/** Marks short texts drawn on one line, so the picture keeps them on one line (see the file's note). */
export function markOneLine(max = 9000) {
  const marked = []
  const main = document.getElementById('q-app') || document.body
  for (const el of main.querySelectorAll('.q-btn, button, h1, h2, h3, h4, a')) {
    const r = el.getBoundingClientRect()
    if (r.top + window.scrollY > max || r.width < 2) continue
    const text = textOf(el)
    if (!text || text.length > 60 || lineCount(el) !== 1) continue
    el.setAttribute('data-qshot-1l', '')
    marked.push(el)
  }
  return marked
}
export function unmarkOneLine(marked) {
  for (const el of marked || []) el.removeAttribute('data-qshot-1l')
}
