import { JSON_UPDATED_EVENT } from 'src/services/sw-updates'
import { currentLang, isExtraLang } from 'src/i18n/lang.js'
import { slimConfig } from 'src/utils/slim-config.js'
import { siteEnv } from 'src/utils/site-env.js'

// Files each extra language has its own copy of (in /config/{lang}/); the
// rest (branding, app, icons…) are shared by every language.
const OWN_COPY = /^(header|footer|home|checkout|contact|shop|category|product|cart|account|booking|thank_you|blog|blog_post|pages|page-[\w-]+)$/

/** Where a page's published config lives for the page's language: 'home' → 'en/home'. */
export function configName(page) {
  const lang = currentLang()
  return isExtraLang(lang) && OWN_COPY.test(page) ? `${lang}/${page}` : page
}

const EDITOR_FLAG_PARAM = 'qwoo_editor'
const EDITOR_ORIGIN_PARAM = 'admin_origin'

// The only origins allowed to drive the Live Preview: the WordPress backend
// (wp-admin) and, optionally, the store platform's owner dashboard — both
// from the server's own settings (sent with the page: site-env.js; else built
// in, quasar.config.js build.env: WP_BACKEND_URL, QWOO_EDITOR_ORIGIN). The admin_origin URL param is only ever CHECKED
// against them — trusting the param itself would let any site open the
// storefront (e.g. in a popup) and push its own content into the page.
const TRUSTED_ADMIN_ORIGINS = [siteEnv('backend', process.env.WP_BACKEND_ORIGIN), siteEnv('editor', process.env.QWOO_EDITOR_BUILT)]
  .map((value) => {
    try {
      return value ? new URL(value).origin : ''
    } catch {
      return ''
    }
  })
  .filter(Boolean)

export function getTrustedAdminOrigin() {
  if (import.meta.env.SSR || !TRUSTED_ADMIN_ORIGINS.length) return null
  const raw = new URLSearchParams(window.location.search).get(EDITOR_ORIGIN_PARAM)
  try {
    const origin = raw ? new URL(raw).origin : ''
    return TRUSTED_ADMIN_ORIGINS.includes(origin) ? origin : null
  } catch {
    return null
  }
}

/**
 * True only inside the Shop Builder's Live Preview iframe: flagged with
 * ?qwoo_editor=1, actually framed, and the declared admin origin is our
 * WordPress backend. SSR never treats a request as editor mode — it renders
 * the published content, which the client then replaces with the draft.
 */
export function isEditorMode() {
  if (import.meta.env.SSR) return false
  if (new URLSearchParams(window.location.search).get(EDITOR_FLAG_PARAM) !== '1') return false
  if (window.parent === window) return false
  const trusted = getTrustedAdminOrigin()
  if (!trusted) return false
  // The frame right above must be the dashboard (Chrome and Safari can tell).
  const above = window.location.ancestorOrigins?.[0]
  return !above || above === trusted
}

/**
 * A message from the Store builder preview's own dashboard: in editor mode, from the window
 * that frames this page, and from the trusted dashboard origin (not just any parent).
 */
export function isEditorMessage(event) {
  return isEditorMode() && event.source === window.parent && event.origin === getTrustedAdminOrigin()
}

const PREVIEW_PARAMS = ['qwoo_editor', 'qwoo_view', 'admin_origin', 'preview', 'qwoo_reveal']

/**
 * The dashboard's "Here's your store" frame (qwoo_view=1 + qwoo_reveal=1): view only, but the owner may click
 * around the store (owner, 2026-11-29: "I couldn't navigate between pages"). Every move is a full page load that
 * keeps the frame's params: the storefront only lets the dashboard frame it with them (render.js), a Coming soon
 * store opens only for its preview key, and editor mode reads no config in the browser (the server draws the page).
 */
export function isRevealPreview() {
  if (!isEditorMode()) return false
  const q = new URLSearchParams(window.location.search)
  return q.get('qwoo_view') === '1' && q.get('qwoo_reveal') === '1'
}

const revealWaiting = []
/** Runs `fn` now, or in the "Here's your store" frame once the dashboard has lifted its cover (html.qwoo-reveal-wait, render.js). */
export function whenRevealShown(fn) {
  if (import.meta.env.SSR || typeof document === 'undefined' || !document.documentElement.classList.contains('qwoo-reveal-wait')) { fn(); return }
  revealWaiting.push(fn)
}
function revealShown() {
  if (!document.documentElement.classList.contains('qwoo-reveal-wait')) return
  document.documentElement.classList.remove('qwoo-reveal-wait')
  for (const fn of revealWaiting.splice(0)) fn()
}
// Never longer than a few seconds, whatever happens to the messages.
if (!import.meta.env.SSR && typeof document !== 'undefined' && document.documentElement.classList.contains('qwoo-reveal-wait')) setTimeout(revealShown, 7000)

/** `url` (a path or a same-origin address) with the reveal frame's params added; unchanged outside it. */
export function keepPreviewParams(url) {
  if (import.meta.env.SSR || !isRevealPreview()) return url
  const next = new URL(url, window.location.href)
  const now = new URLSearchParams(window.location.search)
  for (const key of PREVIEW_PARAMS) if (now.has(key)) next.searchParams.set(key, now.get(key))
  return next.href
}

// The view-only preview (qwoo_view=1) may sit inside an AI app's frames (render.js): shown
// only when the frame right above it is the dashboard, so no other page can frame it.
if (!import.meta.env.SSR && typeof window !== 'undefined' && window.parent !== window &&
  new URLSearchParams(window.location.search).get('qwoo_view') === '1' && !isEditorMode()) {
  document.documentElement.style.visibility = 'hidden'
}

/**
 * Calls `callback` with the fresh published config when a new service worker
 * brings a changed /config/{page}.json (see src/services/sw-updates.js), so
 * a page already on screen updates without a reload. No-op on the server.
 */
export function onPublishedConfigUpdate(page, callback) {
  if (import.meta.env.SSR) return () => {}

  const handler = async (event) => {
    if (!event.detail?.pages?.includes(configName(page))) return
    const data = await loadPageConfig(page, false)
    if (data && Object.keys(data).length) callback(data)
  }

  window.addEventListener(JSON_UPDATED_EVENT, handler)
  return () => window.removeEventListener(JSON_UPDATED_EVENT, handler)
}

/**
 * Subscribes to live (unsaved) draft updates pushed from Shop Builder's
 * Live Preview panel. Outside editor mode it subscribes to published config
 * updates instead (onPublishedConfigUpdate), using `options.onPublished`
 * when given, else `callback`.
 * `callback` receives just this page's slice (e.g. `payload.home`,
 * `payload.shop`) — call this once per page component, typically in
 * onMounted(), alongside your existing loadPageConfig() call.
 * Returns an unsubscribe function — call it in onUnmounted().
 */
export function subscribeToLiveConfig(page, callback, options = {}) {
  if (!isEditorMode()) return onPublishedConfigUpdate(page, options.onPublished || callback)

  const trustedOrigin = getTrustedAdminOrigin()
  if (!trustedOrigin) {
    return () => {}
  }

  const handler = (event) => {
    // Only the wp-admin page that frames us — checked by origin AND window.
    if (event.origin !== trustedOrigin || event.source !== window.parent) return
    const data = event.data
    if (!data || data.source !== 'qwoo-admin' || data.type !== 'state') return

    const pageData = data.payload ? data.payload[page] : undefined
    if (pageData !== undefined) callback(pageData)
  }

  window.addEventListener('message', handler)
  installEditorFocus(trustedOrigin)

  // Handshake — tells the admin panel to (re)send state right now instead
  // of waiting for the next field edit.
  window.parent.postMessage({ source: 'qwoo-frontend', type: 'ready' }, trustedOrigin)

  return () => window.removeEventListener('message', handler)
}

/**
 * The Live Preview's "you're editing this" mark: the dashboard sends
 * { type: 'focus', id, scroll } for the section or block being edited. It's
 * outlined by a style rule on its data-section-id / data-block-id (so the
 * outline survives re-renders), and scrolled into view when asked (once it
 * exists: a new section shows up with the next state). `part` and `ts` name the
 * part of the block that's open in the dashboard: outlined as well.
 *
 * A click on a section or block tells the dashboard { type: 'pick', id, ts, part, ids }.
 * `ids`: the blocks and sections around it, innermost first. A card drawn from a card
 * design (product grid, carousel, any Loop Template) has that design's own ids inside,
 * which the page being edited doesn't have: the dashboard opens the first id it knows.
 * Clicking a marked part or a link only selects it, so the preview stays on this
 * page; other controls (arrows, tabs) keep working.
 *
 * qwoo_view=1 (the preview of an AI app's change, only to look at): no outline
 * and no picks; links still don't leave the page.
 */
/**
 * The preview of an AI app's change (qwoo_view=1): { type: 'changes', ids, show, go } outlines the sections and blocks
 * the change added or changed (amber, with a light tint) and scrolls to number `go` of the ones on this page (-1: stay).
 * Answers { type: 'changes_found', count, at }. show: false takes the marks off, to see the page exactly as it will be
 * (owner, 2026-11-25). The marks are a style rule, so they survive re-renders.
 */
function installChangeMarks(trustedOrigin) {
  const style = document.createElement('style')
  style.id = 'qwoo-view-changes'
  document.head.appendChild(style)
  let ids = []
  let timer = 0
  const sel = (id) => `[data-section-id="${id}"], [data-block-id="${id}"]`
  // The marked boxes on this page, in page order, without those inside another marked one.
  const found = () => {
    if (!ids.length) return []
    // Only what shows on this page now: not in a closed drawer or popup, not hidden on this screen size (owner,
    // 2026-11-26: a mark nobody could see was counted, and "Next change" scrolled to nothing).
    const seen = (el) => {
      const r = el.getBoundingClientRect()
      if (r.width < 2 || r.height < 2 || r.right <= 0 || r.left >= window.innerWidth) return false
      if (el.closest('[aria-hidden="true"], [inert], [hidden]')) return false
      // (No opacity check: sections with an entrance animation wait at opacity 0 until they scroll into view.)
      return getComputedStyle(el).visibility !== 'hidden'
    }
    const all = Array.from(document.querySelectorAll(ids.map(sel).join(', '))).filter(seen)
    return all.filter((el) => !all.some((other) => other !== el && other.contains(el)))
  }
  const scrollTo = (el) => {
    const r = el.getBoundingClientRect()
    const header = document.querySelector('header')
    const top = header && getComputedStyle(header).position !== 'static' ? Math.max(0, header.getBoundingClientRect().bottom) : 0
    const room = window.innerHeight - top
    const y = window.scrollY + r.top - top - (r.height < room ? (room - r.height) / 2 : 24)
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' })
  }
  // drawn: the page shows something (the dashboard loads the preview again when not; 2026-11-29, a blank preview card).
  const drawn = () => {
    const app = document.getElementById('q-app')
    const main = document.querySelector('main') || app
    if (!app || !main || app.getBoundingClientRect().height < 40 || main.getBoundingClientRect().height < 40) return false
    const s = getComputedStyle(main)
    // A page mid-way through Moving between pages (data-page-move) is drawn: it fades in on its own. Counted as blank,
    // the dashboard loaded it again, over and over (owner's video 2026-12-14: 'Showing the change' after every Next).
    if (main.closest('[data-page-move]') || main.querySelector('[data-page-move]')) return true
    return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'
  }
  const tell = (count, at) => window.parent.postMessage({ source: 'qwoo-frontend', type: 'changes_found', count, at, drawn: drawn() }, trustedOrigin)
  // The change "Next change" went to: a solid line, a short pulse and its number in a tag; the others stay faint
  // (owner, 2026-12-13: with every change outlined alike, they couldn't tell which one Next went to).
  let current = null
  let tag = null
  const place = () => {
    if (!tag || !current?.isConnected) return
    const r = current.getBoundingClientRect()
    tag.style.top = `${Math.max(0, window.scrollY + r.top + 6)}px`
    tag.style.left = document.dir === 'rtl' ? '' : `${Math.max(6, window.scrollX + r.left + 6)}px`
    tag.style.right = document.dir === 'rtl' ? `${Math.max(6, document.documentElement.clientWidth - r.right + 6)}px` : ''
  }
  const markCurrent = (el, n, all) => {
    current?.removeAttribute('data-qwoo-change-now')
    current = el || null
    if (!current) {
      tag?.remove()
      tag = null
      return
    }
    current.setAttribute('data-qwoo-change-now', '')
    if (!tag) {
      tag = document.createElement('div')
      tag.className = 'qwoo-change-tag'
      tag.setAttribute('aria-hidden', 'true')
      document.body.appendChild(tag)
    }
    tag.textContent = all > 1 ? `${n} / ${all}` : '✓'
    place()
  }
  window.addEventListener('scroll', place, { passive: true })
  window.addEventListener('resize', place)
  window.addEventListener('message', (event) => {
    if (event.origin !== trustedOrigin || event.source !== window.parent) return
    const data = event.data
    if (!data || data.source !== 'qwoo-admin' || data.type !== 'changes') return
    ids = (Array.isArray(data.ids) ? data.ids : []).filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x)).slice(0, 200)
    const show = data.show !== false
    style.textContent = show && ids.length
      // A light editor mark (a thin dashed blue line, a faint tint), never a colour that looks like the design (owner,
      // 2026-11-26: the heavy orange frame read as an ugly restyle). The one being shown: solid, thicker, a pulse.
      ? `${ids.map(sel).join(', ')} { outline: 2px dashed rgba(37, 99, 235, .45) !important; outline-offset: -2px; box-shadow: inset 0 0 0 100vmax rgba(37, 99, 235, .03) !important; }`
        + ' [data-qwoo-change-now] { outline: 3px solid #2563eb !important; outline-offset: -3px; box-shadow: inset 0 0 0 100vmax rgba(37, 99, 235, .08) !important; animation: qwoo-change-pulse 1.1s ease-out 2; }'
        + ' @keyframes qwoo-change-pulse { 0% { outline-color: rgba(37, 99, 235, 1); } 50% { outline-color: rgba(37, 99, 235, .25); } 100% { outline-color: rgba(37, 99, 235, 1); } }'
        + ' .qwoo-change-tag { position: absolute; z-index: 2147483000; padding: 3px 9px; border-radius: 999px; background: #2563eb; color: #fff; font: 600 12px/1.4 system-ui, sans-serif; direction: ltr; pointer-events: none; box-shadow: 0 2px 8px rgba(0, 0, 0, .25); }'
        + ' @media (prefers-reduced-motion: reduce) { [data-qwoo-change-now] { animation: none; } }'
      : ''
    const go = Number.isInteger(data.go) ? data.go : -1
    clearTimeout(timer)
    // New sections show up with the next state: look again for a few seconds.
    let tries = 0
    const look = () => {
      const list = found()
      if (!list.length && ++tries < 20) {
        timer = setTimeout(look, 150)
        return
      }
      const at = !list.length ? 0 : go >= 0 ? go % list.length : Math.max(0, list.indexOf(current))
      if (show && list.length && go >= 0) {
        scrollTo(list[at])
        markCurrent(list[at], at + 1, list.length)
      } else if (!show || !list.length || !list.includes(current)) markCurrent(null)
      tell(list.length, at)
    }
    look()
  })
}

let focusInstalled = false
function installEditorFocus(trustedOrigin) {
  if (focusInstalled) return
  focusInstalled = true
  const style = document.createElement('style')
  style.id = 'qwoo-editor-focus'
  const viewOnly = new URLSearchParams(window.location.search).get('qwoo_view') === '1'
  if (viewOnly) {
    const reveal = isRevealPreview()
    // The preview of an AI change (not "Here's your store"): the floating buttons (contact, cookie, accessibility,
    // Help) covered the hero's button the change is about (owner's video 2026-11-29); they aren't part of it.
    if (!reveal) {
      const dockOff = document.createElement('style')
      dockOff.id = 'qwoo-view-no-dock'
      dockOff.textContent = '.a11y-fab, .qwoo-contact-btn-wrap, .qwoo-contact-options, .help-fab-at, .ckb-fab, .dock-back { display: none !important; }'
      document.head.appendChild(dockOff)
    }
    document.addEventListener('click', (e) => {
      const a = e.target.closest?.('a[href]')
      if (!a) return
      e.preventDefault()
      if (!reveal || (a.target && a.target !== '_self')) return
      let url
      try { url = new URL(a.href, window.location.href) } catch { return }
      // Another site, mailto:, tel:: stay here.
      if (url.origin !== window.location.origin) return
      if (url.pathname === window.location.pathname && url.hash) {
        try { document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView({ behavior: 'smooth' }) } catch { /* bad hash */ }
        return
      }
      window.location.assign(keepPreviewParams(url.href))
    }, true)
    // Tell the dashboard which page shows, for its page list.
    if (reveal) {
      // Animations wait for the dashboard's cover to lift (reveal_shown); never longer than a few seconds.
      window.addEventListener('message', (e) => {
        if (e.source === window.parent && e.origin === trustedOrigin && e.data?.type === 'reveal_shown') revealShown()
      })
      setTimeout(revealShown, 6000)
      window.parent.postMessage({ source: 'qwoo-frontend', type: 'reveal_page', path: window.location.pathname }, trustedOrigin)
    } else revealShown()
    installChangeMarks(trustedOrigin)
    return
  }
  // Hovering marks only the innermost thing a click would pick (a block's part, a block, a
  // section): dashed; the one being edited stays solid (its rule below wins with !important).
  const HOVER = '[data-qe-hover] { outline: 2px dashed #2563eb; outline-offset: -2px; cursor: pointer; }'
    + ' [data-qe-hover="part"] { outline-offset: 3px; }'
  style.textContent = HOVER
  document.head.appendChild(style)
  const HOVERABLE = '[data-sb-part], [data-ts], [data-block-id], [data-section-id]'
  let hovered = null
  const setHover = (el) => {
    if (el === hovered) return
    hovered?.removeAttribute('data-qe-hover')
    hovered = el
    el?.setAttribute('data-qe-hover', el.matches('[data-sb-part], [data-ts]') ? 'part' : 'box')
  }
  document.addEventListener('mouseover', (e) => setHover(e.target.closest?.(HOVERABLE) || null), true)
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) setHover(null) }, true)
  document.addEventListener('click', (e) => {
    const target = e.target
    const host = target.closest?.('[data-block-id], [data-section-id]')
    if (!host) return
    const mark = target.closest('[data-sb-part], [data-ts]')
    const own = mark && host.contains(mark) ? mark : null
    if (own || target.closest('a[href]')) {
      e.preventDefault()
      e.stopPropagation()
    }
    const ids = []
    for (let el = host; el && ids.length < 20; el = el.parentElement?.closest('[data-block-id], [data-section-id]')) {
      ids.push(el.dataset.blockId || el.dataset.sectionId)
    }
    window.parent.postMessage({
      source: 'qwoo-frontend',
      type: 'pick',
      id: ids[0],
      ts: own?.dataset.ts || '',
      part: own?.dataset.sbPart || '',
      ids,
    }, trustedOrigin)
  }, true)
  let pending = ''
  let tries = 0
  const find = (id) => document.querySelector(`[data-section-id="${id}"], [data-block-id="${id}"]`)
  const scrollTo = (el) => {
    const r = el.getBoundingClientRect()
    const header = document.querySelector('header')
    const top = header && getComputedStyle(header).position !== 'static' ? Math.max(0, header.getBoundingClientRect().bottom) : 0
    const room = window.innerHeight - top
    // Already fully in view: stay put.
    if (r.top >= top && r.bottom <= window.innerHeight) return
    const y = window.scrollY + r.top - top - (r.height < room ? (room - r.height) / 2 : 16)
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' })
  }
  const tryScroll = () => {
    if (!pending) return
    const el = find(pending)
    if (el) {
      pending = ''
      scrollTo(el)
    } else if (++tries < 20) {
      setTimeout(tryScroll, 150)
    }
  }
  // The dashboard's list row under the pointer (Step by step): dashed, like a hover here. The row
  // being edited keeps its solid outline (its rule has !important).
  const listHover = document.createElement('style')
  listHover.id = 'qwoo-editor-list-hover'
  document.head.appendChild(listHover)
  window.addEventListener('message', (event) => {
    if (event.origin !== trustedOrigin || event.source !== window.parent) return
    const data = event.data
    if (!data || data.source !== 'qwoo-admin') return
    if (data.type === 'hover') {
      const id = typeof data.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(data.id) ? data.id : ''
      listHover.textContent = id ? `[data-section-id="${id}"], [data-block-id="${id}"] { outline: 2px dashed #2563eb; outline-offset: -2px; }` : ''
      return
    }
    if (data.type !== 'focus') return
    const id = typeof data.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(data.id) ? data.id : ''
    const sel = `[data-section-id="${id}"], [data-block-id="${id}"]`
    const part = typeof data.part === 'string' && /^[\w &/-]{1,60}$/.test(data.part) ? data.part : ''
    const ts = (Array.isArray(data.ts) ? data.ts : []).filter((x) => typeof x === 'string' && /^[a-z0-9_]{1,40}$/.test(x))
    const inside = (rule) => `[data-section-id="${id}"] ${rule}, [data-block-id="${id}"] ${rule}`
    const parts = [...(part ? [inside(`[data-sb-part="${part}"]`)] : []), ...ts.map((x) => inside(`[data-ts="${x}"]`))]
    style.textContent = HOVER + (id
      ? `${sel} { outline: 2px solid #2563eb !important; outline-offset: -2px; }${parts.length ? `${parts.join(', ')} { outline: 2px solid #2563eb !important; outline-offset: 3px; }` : ''}`
      : '')
    if (id && data.scroll) {
      pending = id
      tries = 0
      tryScroll()
    }
  })
}

/**
 * Loads a page's published config (/config/{page}.json).
 * `_isPreview` is ignored: the WP preview endpoint it used to select was
 * removed (it exposed unpublished drafts) — the Live Preview gets drafts via
 * subscribeToLiveConfig() instead. Kept so existing callers stay valid.
 */
export async function loadPageConfig(page, _isPreview, origin='') {
  // An extra language's own copy (/config/en/home.json).
  const name = configName(page)
  const data = await loadConfigFile(name, origin)
  // Not published in this language yet: the main language's file (never
  // another language's pages, which only exist once they're translated).
  if (name !== page && !Object.keys(data || {}).length && !/^(pages|page-)/.test(page)) {
    return loadConfigFile(page, origin)
  }
  return data
}

/** One published config file by name ('home', 'en/home'); {} when it can't be read. */
async function loadConfigFile(name, origin = '') {
  const API_BASE = origin

  // Editor mode, client-side: skip the fetch entirely. The calling
  // component is expected to also call subscribeToLiveConfig(page, ...) to
  // get data via postMessage instead. SSR still falls through to the
  // normal published fetch below (postMessage doesn't exist server-side), so
  // the iframe has real content on first paint before the client bridge
  // takes over.
  if (!import.meta.env.SSR && isEditorMode()) {
    return {}
  }

  // --- SERVER SIDE LOGIC ---
if (import.meta.env.SSR) {
  // The store's live version, already in memory (src-ssr/site-content.js).
  // A copy: pages change what they get (the logo's address…).
  const site = globalThis.__QWOO_SITE
  if (site) {
    const data = site.json[`config/${name}.json`]
    return data && typeof data === 'object' ? structuredClone(data) : {}
  }
  try {
    // Filesystem in dev, HTTP fetch in production
    if (import.meta.env.DEV) {
      const { readFile } = await import('fs/promises')
      const { resolve } = await import('path')

      const filePath = resolve(process.cwd(), 'public', 'config', `${name}.json`)

      const raw = await readFile(filePath, 'utf-8')
      return slimConfig(JSON.parse(raw))
    } else {
      const url = `${API_BASE}/config/${name}.json`

      const response = await fetch(url, { cache: 'no-store' })
      if (response.ok) return slimConfig(await response.json())
      throw new Error(`Config fetch responded with ${response.status}`)
    }

  } catch (err) {
    console.error('[SSR] loadPageConfig Error:', err.message);
    return {};
  }
}
// --- CLIENT SIDE LOGIC ---
  else {
    try {
      const url = `/config/${name}.json`;

      const response = await fetch(url, {
        cache: 'no-store'
      });
      if (!response.ok) return {};
      // Already slim when it comes from the live version; files from the build aren't.
      return slimConfig(await response.json());
    } catch (err) {
      console.error('[Client] loadPageConfig Error:', err);
      return {};
    }
  }
}