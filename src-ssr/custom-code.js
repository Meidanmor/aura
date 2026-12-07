/**
 * Tracking & custom code (dashboard → Settings → Tracking & code), on the
 * server: which snippets go into a page, and the page's security rules.
 *
 * The store's settings come from site-content.js (siteCode()). Snippets the
 * shopper has already allowed (src/utils/custom-code-rules.js) are written
 * into the page with its nonce; the rest wait in window.__QWOO_CODE__ until
 * the consent banner allows them (src/utils/custom-code.js).
 *
 * Testing: the private link (/?qwoo_code_test={key}) keeps the key in a
 * cookie on that browser. That browser also runs the Testing snippets, with a
 * relaxed policy plus a report-only copy of the strict one: what the strict
 * one would block is reported to the store, which adds it to the allowed
 * addresses. The store only gives a hash of the key.
 */
import { createHash } from 'node:crypto'
import { siteCode } from './site-content.js'
import { CONSENT_COOKIE, allowedGroups, forBrowser, needsConsent, onPage, parseConsent } from '../src/utils/custom-code-rules.js'

const COOKIE = 'qwoo_code_test'
const KEY_RE = /^[a-f0-9]{32}$/
const NOT_PAGE_RE = /^\/(assets|wp-json|wp-admin|wp-content|_quasar|js|css|fonts|icons|__site)\/|\.[a-z0-9]{2,5}$/i
const HOST_RE = /^(\*\.)?([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$/

const sha = (value) => createHash('sha256').update(value).digest('hex')

function cookieOf(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=')
    if (at > 0 && part.slice(0, at).trim() === name) return decodeURIComponent(part.slice(at + 1).trim())
  }
  return ''
}

const isSecure = (req) => String(req.headers['x-forwarded-proto'] || '').startsWith('https') || req.secure

/** The test link: remember the key on this browser (or forget it), then the same address without it. */
export function codeTestMiddleware() {
  return (req, res, next) => {
    const key = typeof req.query?.qwoo_code_test === 'string' ? req.query.qwoo_code_test : ''
    if (!key || req.method !== 'GET' || NOT_PAGE_RE.test(req.path)) return next()
    const c = siteCode()
    const secure = isSecure(req) ? '; Secure' : ''
    if (key === 'off') {
      res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`)
    } else if (KEY_RE.test(key) && c?.test && sha(key) === c.test) {
      res.setHeader('Set-Cookie', `${COOKIE}=${key}; Path=/; Max-Age=${60 * 60 * 24 * 7}; HttpOnly; SameSite=Lax${secure}`)
    } else {
      return next()
    }
    const params = new URLSearchParams(req.query)
    params.delete('qwoo_code_test')
    const rest = params.toString()
    res.setHeader('Cache-Control', 'no-store')
    // One leading slash only: "//evil.com" or "/\evil.com" would leave the store.
    return res.redirect(302, '/' + req.path.replace(/^[/\\]+/, '') + (rest ? `?${rest}` : ''))
  }
}

/** Every <script> in the owner's code gets the page's nonce (the only scripts the policy runs). */
const withNonce = (html, nonce) => String(html).replace(/<script\b([^>]*)>/gi, (tag, attrs) => `<script${attrs.replace(/\snonce\s*=\s*("[^"]*"|'[^']*'|\S+)/gi, '')} nonce="${nonce}">`)

// The owner's own events (dashboard: Analytics → Events): only the known fields, in the known shapes.
const EVENT_NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/
const shortText = (v) => (typeof v === 'string' ? v.slice(0, 120) : '')
function cleanEvents(list) {
  const out = []
  for (const e of Array.isArray(list) ? list : []) {
    if (!e || typeof e !== 'object' || !/^ev_[a-z0-9]{8,12}$/.test(e.id) || !e.start || typeof e.start !== 'object') continue
    const s = e.start
    if (!['block', 'link', 'page', 'form', 'scroll', 'time'].includes(s.type)) continue
    const tools = {}
    for (const [tool, name] of Object.entries(e.tools && typeof e.tools === 'object' ? e.tools : {})) {
      if (!/^[a-z0-9]{1,20}$/.test(tool)) continue
      if (name === true || (typeof name === 'string' && EVENT_NAME_RE.test(name))) tools[tool] = name
    }
    out.push({
      id: e.id,
      key: typeof e.key === 'string' && EVENT_NAME_RE.test(e.key) ? e.key : 'event',
      start: {
        type: s.type,
        ...(typeof s.kind === 'string' && /^[a-z]{1,20}$/.test(s.kind) ? { kind: s.kind } : {}),
        ...(s.text ? { text: shortText(s.text) } : {}),
        ...(s.type === 'scroll' ? { percent: Math.min(100, Math.max(1, Number(s.percent) || 50)) } : {}),
        ...(s.type === 'time' ? { seconds: Math.min(1800, Math.max(5, Number(s.seconds) || 30)) } : {}),
        ...(s.on === 'contains' && s.on_text ? { on: 'contains', on_text: shortText(s.on_text) } : {}),
      },
      every: !!e.every,
      value: Number(e.value) > 0 ? Math.round(Number(e.value) * 100) / 100 : 0,
      tools,
    })
    if (out.length >= 30) break
  }
  return out
}

// The store's Help button (dashboard: Customers → Inbox → Settings), or null when it's off.
function cleanHelp(h) {
  if (!h || typeof h !== 'object') return null
  const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
  const colour = (v) => (typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : '')
  return {
    style: ['pill', 'round', 'tab'].includes(h.style) ? h.style : 'tab',
    edge: ['start', 'end', 'bottom'].includes(h.edge) ? h.edge : 'end',
    position: Math.min(88, Math.max(12, Number(h.position) || 50)),
    label: text(h.label, 30),
    title: text(h.title, 60),
    bg: colour(h.bg),
    color: colour(h.color),
    answers: h.answers !== false,
    order: h.order !== false,
    write: h.write !== false,
    topics: (Array.isArray(h.topics) ? h.topics : []).map((x) => text(x, 40)).filter(Boolean).slice(0, 8),
    faq: (Array.isArray(h.faq) ? h.faq : []).map((x) => ({ q: text(x?.q, 120), a: text(x?.a, 800) })).filter((x) => x.q && x.a).slice(0, 20),
    answer_time: text(h.answer_time, 80),
  }
}

const cleanHosts = (list) => (Array.isArray(list) ? list.filter((h) => typeof h === 'string' && HOST_RE.test(h)) : [])

/** The cookie banner's looks and rules (Settings → Cookie banner), only known values. */
const COLOR_RE = /^#[0-9a-f]{6}$/i
const DESIGN = {
  layout: ['bar', 'box', 'center'], corner: ['start', 'end'], font: ['store', 'system'], prefs_layout: ['center', 'box', 'bar'],
  fab_corner: ['start', 'end'], fab_shape: ['round', 'pill'], fab_icon: ['cookie', 'shield', 'sliders'],
}
const DESIGN_NUM = { radius: [0, 32], btn_radius: [0, 999], size: [12, 18], fab_size: [32, 60] }
const DESIGN_BOOL = ['dim', 'show_title', 'show_policy', 'equal', 'prefs_desc', 'fab']
const DESIGN_COLOR = ['bg', 'ink', 'accent', 'fab_bg', 'fab_ink']
export function consentDesign(consent) {
  const d = consent?.design && typeof consent.design === 'object' ? consent.design : {}
  const out = {}
  for (const [k, opts] of Object.entries(DESIGN)) out[k] = opts.includes(d[k]) ? d[k] : opts[0]
  for (const [k, [min, max]] of Object.entries(DESIGN_NUM)) if (Number.isFinite(Number(d[k])) && d[k] !== '' && d[k] != null) out[k] = Math.max(min, Math.min(max, Number(d[k])))
  for (const k of DESIGN_BOOL) out[k] = k === 'dim' ? d[k] === true : d[k] !== false
  for (const k of DESIGN_COLOR) out[k] = COLOR_RE.test(String(d[k] || '')) ? d[k] : ''
  return {
    design: out,
    months: Number(consent?.months) === 12 ? 12 : 6,
    version: Math.max(1, Number(consent?.version) || 1),
    gcm: consent?.gcm !== false,
  }
}

/**
 * The page's code: { head, bodyStart, bodyEnd, state, extra, relaxed, eval },
 * or null (nothing set up, or the Store builder's preview, where snippets
 * never run). where: chromeTarget() of the rendered route.
 */
export function pageCode(req, { where, nonce }) {
  const c = siteCode()
  if (!c || req.query?.qwoo_editor === '1') return null

  const own = cookieOf(req, COOKIE)
  const testing = !!(c.test && KEY_RE.test(own) && sha(own) === c.test)
  const snippets = forBrowser(c.snippets, testing)
  const mode = c.consent?.mode === 'notice' ? 'notice' : 'ask'
  const allowed = allowedGroups(mode, parseConsent(cookieOf(req, CONSENT_COOKIE), c.consent?.version))
  const consentExtra = consentDesign(c.consent)

  const out = { head: '', bodyStart: '', bodyEnd: '', ran: [] }
  if (snippets.length && consentExtra.gcm) {
    // Google's consent signals before any Google tag (Tag Manager's tags and GA4 follow them).
    const g = (yes) => (yes ? "'granted'" : "'denied'")
    // qwoo.on() works before the app starts (src/utils/custom-code.js takes the queue over).
    // What the security rules block while the page loads is kept for it too (the app reports it).
    out.head += `<script nonce="${nonce}">window.qwoo=window.qwoo||{q:[],v:[],on:function(n,f){this.q.push([n,f])}};document.addEventListener('securitypolicyviolation',function(e){if(window.qwoo.v)window.qwoo.v.push(e)});window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('consent','default',{analytics_storage:${g(allowed.analytics)},ad_storage:${g(allowed.marketing)},ad_user_data:${g(allowed.marketing)},ad_personalization:${g(allowed.marketing)},wait_for_update:500});</script>`
  }
  for (const s of snippets) {
    if (!allowed[s.group] || !onPage(s, where || { target: '' })) continue
    const html = `<!-- ${String(s.name || s.id).replace(/--/g, '')} -->${withNonce(s.code, nonce)}`
    if (s.place === 'body_start') out.bodyStart += html
    else if (s.place === 'body_end') out.bodyEnd += html
    else out.head += html
    out.ran.push(s.id)
  }

  const shortcuts = {}
  for (const [key, s] of Object.entries(c.shortcuts || {})) {
    if (s?.id && (s.state === 'live' || (testing && s.state === 'testing'))) shortcuts[key] = s.id
  }
  const csp = c.csp || {}
  return {
    ...out,
    testing,
    relaxed: testing,
    eval: !!c.eval,
    extra: Object.fromEntries(['script', 'connect', 'frame', 'style', 'font', 'media'].map((k) => [k, cleanHosts(csp[k])])),
    // window.__QWOO_CODE__ (src/utils/custom-code.js).
    state: snippets.length
      ? {
          mode,
          texts: c.consent?.texts || {},
          ...consentExtra,
          // Audiences collects visitor activity under Analytics: the banner asks for it too.
          ask: needsConsent(snippets) || !!c.audiences,
          audiences: !!c.audiences,
          banner: c.consent?.banner !== false,
          snippets: snippets.map(({ id, kind, name, code, place, where: w, targets, page_paths, group }) => ({ id, kind, name, code, place, where: w, targets, page_paths, group })),
          shortcuts,
          // Per shop event, the tools the owner turned off (dashboard: Analytics → Events): { event: [tool] }.
          events_off: Object.fromEntries(
            Object.entries(c.events_off && typeof c.events_off === 'object' ? c.events_off : {})
              .filter(([name, tools]) => /^[a-z_]{1,40}$/.test(name) && Array.isArray(tools))
              .map(([name, tools]) => [name, tools.filter((x) => typeof x === 'string' && /^[a-z0-9]{1,20}$/.test(x)).slice(0, 12)]),
          ),
          events: cleanEvents(c.events),
          help: cleanHelp(c.help),
          currency: typeof c.currency === 'string' && /^[A-Z]{3}$/.test(c.currency) ? c.currency : '',
          ran: out.ran,
          testing,
        }
      : { mode, banner: c.consent?.banner !== false, texts: c.consent?.texts || {}, ...consentExtra, ask: !!c.audiences, audiences: !!c.audiences, snippets: [], shortcuts: {}, events: cleanEvents(c.events), help: cleanHelp(c.help), ran: [], testing },
  }
}

/**
 * The page's Content-Security-Policy. code: pageCode()'s answer (its allowed
 * addresses are added), relaxed: any https address (the test browser).
 */
export function contentSecurityPolicy({ nonce, backend, dev, frameAncestors, code, relaxed }) {
  const add = (kind) => {
    // https only (a bare host would also take http on an http page).
    const hosts = (code?.extra?.[kind] || []).map((h) => `https://${h}`)
    return hosts.length ? ' ' + hosts.join(' ') : ''
  }
  const any = (value) => (relaxed ? ` ${value}` : '')
  return "default-src 'self'; " +
    // 'wasm-unsafe-eval': the 3D model viewer's meshopt decoder is WebAssembly (src/utils/model-viewer.js); it allows
    // compiling WebAssembly only, not eval.
    `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval'${code?.eval ? " 'unsafe-eval'" : ''} https://accounts.google.com https://js.stripe.com https://hcaptcha.com https://*.hcaptcha.com https://www.tiktok.com${add('script')}${any('https:')}; ` +
    `style-src 'self' 'unsafe-inline' https://hcaptcha.com https://*.hcaptcha.com${add('style')}${any('https:')}; ` +
    // The local dev store answers over plain http. blob: (and in connect-src): a 3D model's pictures, unpacked in the browser.
    `img-src 'self' data: blob: https:${dev && backend ? ` ${backend}` : ''}; ` +
    // The dev server's hot-reload websocket only exists locally.
    `connect-src 'self' blob: ${backend || ''} https://api.stripe.com https://hcaptcha.com https://*.hcaptcha.com${add('connect')}${any('https: wss:')}${dev ? ' ws://localhost:* wss://localhost:*' : ''}; ` +
    `font-src 'self' https://fonts.gstatic.com${add('font')}${any('https: data:')}; ` +
    // Videos (Video block + video backgrounds) are uploads served by
    // the WP backend or files on this site — the plugin only accepts
    // "video file URL"s on those hosts. YouTube/Vimeo play in iframes.
    `media-src 'self' ${backend || ''}${add('media')}${any('https: blob:')}; ` +
    // The HTML block's sealed frame (src/utils/html-frame.js) lives on frames.myopenly.com.
    // Video embeds: only the two exact player hosts the frontend
    // builds URLs for (privacy-enhanced YouTube + Vimeo), plus the owner's trackers.
    `frame-src https://accounts.google.com https://js.stripe.com https://hooks.stripe.com https://secure.cardcom.solutions https://hcaptcha.com https://*.hcaptcha.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.instagram.com https://www.tiktok.com https://frames.myopenly.com${add('frame')}${any('https:')}; ` +
    // No plugins (<object>/<embed>), no <base> hijacking, and forms
    // may only submit to this site (the app posts via fetch; Google
    // sign-in and Stripe use redirects / their own iframes).
    "object-src 'none'; " +
    "base-uri 'self'; " +
    "form-action 'self'; " +
    `frame-ancestors ${frameAncestors};`
}
