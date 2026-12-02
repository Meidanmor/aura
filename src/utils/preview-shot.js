/**
 * Pictures of the Store builder preview for the dashboard assistant (it checks its own work).
 *
 *   dashboard → frame  { source: 'qwoo-admin', type: 'shot', ask, scale, max }
 *   dashboard → frame  … measure: 1 (also measure the drawn page: preview-measure.js), home: 1 (first-screen words
 *                      check), first_only: 1 (no whole-page picture)
 *   frame → dashboard  { source: 'qwoo-frontend', type: 'shot', ask, ok, first, page, width, height, screen, measure? } | { ok: false, error }
 *
 * first: the first screen as a shopper sees it, without shopper overlays (cookie banner, popups, push ask,
 * floating buttons: they would cover what the assistant checks); page: the whole page (up to `max` px tall),
 * shrunk by `scale`. Both JPEG data addresses.
 * Only in the preview frame of our own dashboard (isEditorMessage), and the picture goes back only to it.
 * The picture library loads only when the dashboard asks, never for shoppers.
 */
import { isEditorMessage } from 'src/utils/config-loader.js'

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Shopper overlays left out of the pictures (2026-11-29: the cookie banner covered the hero being checked).
const HIDE_CSS = `
.ckb-root, .ckb-dim, .qwoo-popup, .q-dialog:has(.qwoo-popup), .q-dialog:has(.notification-soft-ask),
.notification-soft-ask, .ia, .a11y-ui, .qwoo-contact-btn-wrap, .help-fab-at, .dock-back, .q-notifications,
.q-dialog__backdrop { display: none !important; }
body.q-body--prevent-scroll { position: static !important; overflow: visible !important; }
/* Entrance animations shown finished: a block waiting below the screen was an empty gap in the picture. */
[data-anim] { opacity: 1 !important; transform: none !important; clip-path: none !important; filter: none !important; animation: none !important; transition: none !important; }
[data-anim] * { animation-delay: 0s !important; animation-duration: 0s !important; }
/* A phone frame lays out like a phone: no classic scrollbar taking 15 px of its width (2026-12-02). */
@media (max-width: 600px) { html { scrollbar-width: none !important; } html::-webkit-scrollbar { display: none !important; } }
/* A text that fits on one line on the page stays on one line in the picture (preview-measure.js markOneLine). */
[data-qshot-1l] { white-space: nowrap !important; }
`

/** `url("…")` addresses in a computed background-image. */
function bgUrls(value) {
  const out = []
  if (!value || value === 'none') return out
  const re = /url\((['"]?)(.*?)\1\)/g
  let m
  while ((m = re.exec(value))) if (m[2] && !m[2].startsWith('data:')) out.push(m[2])
  return out
}

/** One picture loaded and decoded (never throws). */
function loadOne(src) {
  return new Promise((resolve) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(resolve)
    img.onerror = () => resolve()
    img.src = src
  })
}

/**
 * Every picture of the page loaded and decoded, up to `ms`: <img> (lazy ones made eager) and CSS background
 * pictures (the hero was grey in the 2026-11-29 run: the shot was taken before its photo drew).
 */
async function picturesReady(ms, max) {
  const jobs = []
  for (const img of document.images) {
    img.loading = 'eager'
    if (img.complete && img.naturalWidth) continue
    jobs.push(new Promise((resolve) => {
      img.addEventListener('load', () => resolve(), { once: true })
      img.addEventListener('error', () => resolve(), { once: true })
    }).then(() => (img.decode ? img.decode().catch(() => {}) : null)))
  }
  const seen = new Set()
  const all = document.body.getElementsByTagName('*')
  for (let n = 0; n < all.length && seen.size < 120; n++) {
    const el = all[n]
    const box = el.getBoundingClientRect()
    if (box.top + window.scrollY > max || !box.width || !box.height) continue
    const cs = getComputedStyle(el)
    for (const u of [...bgUrls(cs.backgroundImage), ...bgUrls(getComputedStyle(el, '::before').backgroundImage)]) {
      if (seen.has(u)) continue
      seen.add(u)
      jobs.push(loadOne(u))
    }
  }
  await Promise.race([Promise.all(jobs), wait(ms)])
}

/** Scrolls through the page once, so lazy pictures and "appear while scrolling" animations show. */
async function scrollThrough(max) {
  const step = Math.max(300, window.innerHeight)
  const end = Math.min(document.documentElement.scrollHeight, max)
  for (let y = 0; y < end; y += step) {
    window.scrollTo({ left: 0, top: y, behavior: 'instant' })
    await wait(140)
  }
  window.scrollTo({ left: 0, top: 0, behavior: 'instant' })
  await picturesReady(8000, max)
  await wait(400)
}

/**
 * <picture> → its <img> with the picture the browser chose: the drawing keeps the <source> tags, which can't load
 * inside it, so every WebP picture came out as a broken image (2026-11-29). Only in the assistant's hidden frames,
 * which are thrown away after the shot.
 */
function flattenPictures() {
  for (const pic of document.querySelectorAll('picture')) {
    const img = pic.querySelector('img')
    if (!img) continue
    const chosen = img.currentSrc
    pic.querySelectorAll('source').forEach((s) => s.remove())
    if (chosen) {
      img.removeAttribute('srcset')
      img.removeAttribute('sizes')
      if (img.src !== chosen) img.src = chosen
    }
  }
}

/** A picture as a data: address (through the storefront's own uploads address when it can), or ''. */
async function asData(url) {
  const tryOne = async (u) => {
    try {
      const res = await fetch(u, { cache: 'force-cache', credentials: 'omit' })
      if (!res.ok) return ''
      const blob = await res.blob()
      return await new Promise((resolve) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => resolve('')
        reader.readAsDataURL(blob)
      })
    } catch {
      return ''
    }
  }
  const local = sameOrigin(url)
  return (local && (await tryOne(local))) || tryOne(new URL(url, location.href).href)
}

/**
 * Background pictures on ::before / ::after (sections with a background picture, category tiles) aren't drawn by the
 * picture library (grey boxes, 2026-11-29): each gets a rule with the picture as a data: address, on that element.
 */
async function pseudoBackgrounds(sheet, max) {
  const rules = []
  let n = 0
  const all = document.body.getElementsByTagName('*')
  const jobs = []
  for (let i = 0; i < all.length && n < 80; i++) {
    const el = all[i]
    for (const pseudo of ['::before', '::after']) {
      const urls = bgUrls(getComputedStyle(el, pseudo).backgroundImage)
      if (!urls.length) continue
      const box = el.getBoundingClientRect()
      if (box.top + window.scrollY > max || !box.width) continue
      const id = String(++n)
      el.setAttribute('data-qshot-bg', id)
      jobs.push(asData(urls[0]).then((data) => {
        if (data) rules.push('[data-qshot-bg="' + id + '"]' + pseudo + '{background-image:url("' + data + '") !important}')
      }))
    }
  }
  await Promise.race([Promise.all(jobs), wait(8000)])
  sheet.textContent += rules.join(' ')
}

function background() {
  const body = getComputedStyle(document.body).backgroundColor
  return body && body !== 'rgba(0, 0, 0, 0)' && body !== 'transparent' ? body : '#ffffff'
}

/**
 * Pictures for the drawing go through the storefront's own /wp-content/uploads (server.js serves it): the
 * draft from the dashboard still has the backend's address, which answers without CORS, so the picture
 * library couldn't read it (grey hero) and the failed fetch even told the service worker "offline".
 */
function sameOrigin(url) {
  try {
    const u = new URL(url, location.href)
    if (u.origin !== location.origin && u.pathname.startsWith('/wp-content/uploads/')) return location.origin + u.pathname + u.search
  } catch { /* keep it */ }
  return ''
}
async function fetchPicture(url) {
  const local = sameOrigin(url)
  if (!local) return false
  try {
    const res = await fetch(local, { cache: 'force-cache', credentials: 'omit' })
    if (!res.ok) return false
    const blob = await res.blob()
    return await new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || '') || false)
      reader.onerror = () => resolve(false)
      reader.readAsDataURL(blob)
    })
  } catch {
    return false
  }
}

export function installPreviewShot() {
  if (typeof window === 'undefined') return
  let busy = false
  window.addEventListener('message', async (event) => {
    const d = event.data
    if (!isEditorMessage(event) || !d || d.source !== 'qwoo-admin' || d.type !== 'shot') return
    const origin = event.origin
    const reply = (msg) => window.parent.postMessage({ source: 'qwoo-frontend', type: 'shot', ask: String(d.ask || ''), ...msg }, origin)
    if (busy) return reply({ ok: false, error: 'busy' })
    busy = true
    let marked = null
    const hide = document.createElement('style')
    hide.setAttribute('data-qwoo-shot', '')
    hide.textContent = HIDE_CSS
    document.head.appendChild(hide)
    try {
      const { domToJpeg } = await import('modern-screenshot')
      const scale = Math.min(1, Math.max(0.3, Number(d.scale) || 1))
      const max = Math.min(14000, Math.max(1000, Number(d.max) || 9000))
      await document.fonts?.ready
      await scrollThrough(max)
      // Fonts the scroll brought in (texts lower down) are drawn before anything is measured or drawn.
      await document.fonts?.ready
      flattenPictures()
      await pseudoBackgrounds(hide, max)
      await picturesReady(3000, max)
      // Drawn-result checks (2026-12-02): measured on the page itself (real fonts, real layout), before the drawing.
      // Texts on one line here stay on one line in the pictures (the assistant saw buttons break that didn't, 2026-12-02).
      let measure
      try {
        const { measurePage, markOneLine } = await import('src/utils/preview-measure.js')
        if (d.measure) measure = measurePage({ max, home: !!d.home })
        marked = markOneLine(max)
      } catch { /* the pictures still go */ }
      const root = document.documentElement
      const width = window.innerWidth
      const screen = window.innerHeight
      const height = Math.min(root.scrollHeight, max)
      const options = { backgroundColor: background(), quality: 0.82, timeout: 8000, fetchFn: fetchPicture, fetch: { requestInit: { cache: 'force-cache' } } }
      const first = await domToJpeg(root, { ...options, width, height: screen, scale: Math.min(1, scale * 1.25) })
      // first_only: the first screen is enough (the other pages of the designer's last look).
      const page = d.first_only ? '' : await domToJpeg(root, { ...options, width, height, scale })
      reply({ ok: true, first, page, width, height, screen, ...(measure ? { measure } : {}) })
    } catch (e) {
      reply({ ok: false, error: String(e?.message || e).slice(0, 200) })
    } finally {
      if (marked) import('src/utils/preview-measure.js').then((m) => m.unmarkOneLine(marked)).catch(() => {})
      hide.remove()
      busy = false
    }
  })
}
