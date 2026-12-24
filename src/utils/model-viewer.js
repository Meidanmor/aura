/**
 * 3D models (Store builder → 3D Model block, Product Photos → View in 3D; 2026-12-07, plans/3d-sections.md).
 *
 * Google's <model-viewer> (Apache 2.0, with three.js) is a big script: it is fetched only in the browser, only when a
 * model comes near the screen, once per page. The element is made by script (never in a Vue template), so the server's
 * HTML holds only the still picture and hydration never sees it.
 *
 * Models made by Openly are meshopt-compressed: model-viewer carries the decoder but only switches it on after loading
 * a script from meshoptDecoderLocation, so it points at a tiny file of our own (public/model-viewer-meshopt.js) and
 * never at a CDN (the storefront's CSP only allows our own scripts). The decoder is WebAssembly: CSP 'wasm-unsafe-eval'.
 */
import { uploadsHere } from 'src/utils/uploads-address.js'

let loading = null

/** Resolves once <model-viewer> is defined (false on the server or when it couldn't load). */
export function loadModelViewer() {
  if (import.meta.env.SSR || typeof window === 'undefined') return Promise.resolve(false)
  if (loading) return loading
  window.ModelViewerElement = Object.assign(window.ModelViewerElement || {}, {
    meshoptDecoderLocation: '/model-viewer-meshopt.js',
  })
  loading = import('@google/model-viewer')
    .then(() => customElements.whenDefined('model-viewer'))
    .then(() => true)
    .catch((e) => {
      console.warn('3D model viewer did not load', e)
      loading = null
      return false
    })
  return loading
}

/**
 * The model is fetched by script, so a file on the store's own address would need CORS there: a file in the store's
 * uploads folder is read through this storefront's /wp-content/uploads instead (src-ssr/uploads.js), as the store's
 * answers usually already say. A demo on the shared backend has its sub-site folder first (/<site>/wp-content/uploads/
 * sites/<id>/…): the part from /wp-content/uploads/ on is what this storefront serves (the AI change preview showed no
 * model on Noir Roast, 2026-12-09: the dashboard's media answer carries the backend address).
 */
export const sameOrigin = (url) => uploadsHere(url, /\.glb$/i)

/** Calls `fn` once `el` is within `margin` of the screen (at once without IntersectionObserver). Returns a stop function. */
export function whenNear(el, fn, margin = '600px 0px') {
  if (!el || typeof IntersectionObserver === 'undefined') { fn(); return () => {} }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); fn() }
  }, { rootMargin: margin })
  io.observe(el)
  return () => io.disconnect()
}

/**
 * A model with a still picture waits for the visitor's first move (a touch, a scroll, the mouse, a key): until then the
 * picture shows the same thing, and the viewer (a big script, then the drawing itself) kept phones busy for seconds while
 * the page was still opening (PageSpeed 41 on the first 3D page, 2026-12-24). `own`: it moves by itself, so it starts
 * alone after a while too. The model's file is fetched quietly meanwhile, so it is there when it is wanted.
 */
export function whenWanted(fn, { poster = false, own = false, src = '' } = {}) {
  if (!poster || navigator.userActivation?.hasBeenActive || window.scrollY > 0) { fn(); return () => {} }
  const on = ['scroll', 'pointerdown', 'pointermove', 'touchstart', 'wheel', 'keydown']
  let timer = 0
  let quiet = 0
  const stop = () => {
    for (const e of on) window.removeEventListener(e, go, true)
    window.removeEventListener('load', later)
    clearTimeout(timer)
    clearTimeout(quiet)
  }
  function go() { stop(); fn() }
  function later() {
    if (src && !navigator.connection?.saveData) quiet = setTimeout(() => { fetch(sameOrigin(src), { priority: 'low' }).then((r) => r.blob()).catch(() => {}) }, 1500)
    if (own) timer = setTimeout(go, 8000)
  }
  for (const e of on) window.addEventListener(e, go, { passive: true, capture: true })
  if (document.readyState === 'complete') later()
  else window.addEventListener('load', later, { once: true })
  return stop
}

/**
 * Phones draw a model that the scroll moves at 1.5 times the CSS size, not at the screen's own 3 times: a quarter of the
 * pixels, or it can't keep up with the finger. The element is made smaller and scaled back up (model-viewer has no setting).
 */
export function easeSharpness(mv, on) {
  const k = on ? Math.min(1, 1.5 / (window.devicePixelRatio || 1)) : 1
  mv.style.width = mv.style.height = k < 1 ? `${(k * 100).toFixed(2)}%` : ''
  mv.style.transform = k < 1 ? `scale(${(1 / k).toFixed(4)})` : ''
  mv.style.transformOrigin = k < 1 ? '0 0' : ''
  // From the left on Hebrew pages too: a narrower box would start at the right edge there.
  mv.style.position = k < 1 ? 'absolute' : ''
  mv.style.left = mv.style.top = k < 1 ? '0' : ''
}

const n = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d)

/** A saved angle (model_view: theta / phi radians, radius metres, target, fov degrees), or null. */
export function viewOf(v) {
  if (!v || typeof v !== 'object' || !Number.isFinite(Number(v.theta)) || v.theta === '' || v.theta == null) return null
  return { theta: n(v.theta), phi: n(v.phi, Math.PI / 2), radius: n(v.radius, 1), tx: n(v.tx), ty: n(v.ty), tz: n(v.tz), fov: n(v.fov, 30) }
}

/** A saved point (model_spot { p, n }), or null. */
export function spotOf(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.p) || s.p.length !== 3 || !s.p.every((x) => Number.isFinite(Number(x)))) return null
  const nn = Array.isArray(s.n) && s.n.length === 3 && s.n.every((x) => Number.isFinite(Number(x))) ? s.n.map(Number) : [0, 1, 0]
  return { p: s.p.map(Number), n: nn }
}

/** The camera that looks at a point straight along its surface direction, from `radius`. */
export function viewAtSpot(spot, radius, fov) {
  const [x, y, z] = spot.n
  const len = Math.hypot(x, y, z) || 1
  const phi = Math.acos(Math.max(-1, Math.min(1, y / len)))
  return {
    theta: Math.atan2(x, z),
    phi: Math.max(0.15, Math.min(Math.PI - 0.15, phi)),
    radius, fov,
    tx: spot.p[0], ty: spot.p[1], tz: spot.p[2],
  }
}

/** The angle between a and b at `k` (0-1): the turn takes the short way round. */
export function mixViews(a, b, k) {
  let tb = b.theta
  while (tb - a.theta > Math.PI) tb -= Math.PI * 2
  while (tb - a.theta < -Math.PI) tb += Math.PI * 2
  const m = (x, y) => x + (y - x) * k
  return { theta: m(a.theta, tb), phi: m(a.phi, b.phi), radius: m(a.radius, b.radius), tx: m(a.tx, b.tx), ty: m(a.ty, b.ty), tz: m(a.tz, b.tz), fov: m(a.fov, b.fov) }
}

// The slow turn (auto-rotate) turns the model, not the camera: angles are kept as seen from the model, so a saved
// angle and a point's angle mean the same side of it however far the model has turned.
const yaw = (mv) => Number(mv?.turntableRotation) || 0

/** Points the model-viewer camera at a view (model-viewer eases to it by itself). */
export function setView(mv, v) {
  if (!mv || !v) return
  mv.cameraOrbit = `${(v.theta + yaw(mv)).toFixed(4)}rad ${v.phi.toFixed(4)}rad ${v.radius.toFixed(4)}m`
  mv.cameraTarget = `${v.tx.toFixed(4)}m ${v.ty.toFixed(4)}m ${v.tz.toFixed(4)}m`
  mv.fieldOfView = `${Math.max(6, Math.min(100, v.fov)).toFixed(2)}deg`
}

/** The camera as it is now (what "Save this angle" keeps). */
export function readView(mv) {
  const o = mv.getCameraOrbit()
  const t = mv.getCameraTarget()
  const r = (x, d = 4) => Math.round(x * 10 ** d) / 10 ** d
  return { theta: r(o.theta - yaw(mv)), phi: r(o.phi), radius: r(o.radius), tx: r(t.x), ty: r(t.y), tz: r(t.z), fov: r(mv.getFieldOfView(), 2) }
}

/** Light looks: model-viewer's own lighting (no files to fetch); warm adds a CSS tint on the model's layer only. */
export const LIGHTS = {
  day: { env: 'neutral', exposure: 1, shadow: 1 },
  warm: { env: 'neutral', exposure: 1.08, shadow: 1 },
  studio: { env: 'legacy', exposure: 0.95, shadow: 1.4 },
}
export function setLight(mv, name, shadowOn = true) {
  const l = LIGHTS[name] || LIGHTS.day
  if (!mv) return
  if (mv.getAttribute('environment-image') !== l.env) mv.setAttribute('environment-image', l.env)
  mv.exposure = l.exposure
  mv.shadowIntensity = shadowOn ? l.shadow : 0
}

/** "Reflection on the floor": the drawing mirrored from its lowest point `y` (of `H` pixels), fading out within a third of it. */
export const reflectOf = (y, H) => {
  // The mask turns over together with the drawing: strongest at the model's base.
  const at = Math.round((y / H) * 100)
  return `below ${-2 * (H - y)}px linear-gradient(to bottom, transparent ${Math.max(0, at - 22)}%, rgba(0, 0, 0, .34) ${at}%)`
}

/** Zoom choices on an angle: a narrower or wider lens on top of the saved one. */
export const ZOOM = { closer: 0.82, close: 0.62, further: 1.22 }

/**
 * Makes a <model-viewer> in `host` (after loadModelViewer()). opts: src, poster, alt, controls, autoRotate, ar,
 * arLabel. The poster stays the server's own <img> next to it, so the element starts without one.
 */
export function createModelViewer(host, opts) {
  const mv = document.createElement('model-viewer')
  mv.setAttribute('src', sameOrigin(opts.src))
  // model-viewer lays out its canvas and the points on the model from the left: on an RTL page the model sat off to the
  // side and the points a whole width away. Set here (not in CSS) so the RTL build never turns it around.
  mv.style.direction = 'ltr'
  mv.setAttribute('alt', opts.alt || '')
  mv.setAttribute('loading', 'eager')
  mv.setAttribute('reveal', 'auto')
  mv.setAttribute('interaction-prompt', 'none')
  mv.setAttribute('shadow-intensity', '1')
  mv.setAttribute('environment-image', 'neutral')
  mv.setAttribute('tone-mapping', 'neutral')
  mv.setAttribute('min-field-of-view', '6deg')
  mv.setAttribute('max-field-of-view', '60deg')
  mv.setAttribute('min-camera-orbit', 'auto 4deg auto')
  mv.setAttribute('max-camera-orbit', 'auto 176deg auto')
  mv.setAttribute('interpolation-decay', opts.decay || '120')
  if (opts.controls) {
    mv.setAttribute('camera-controls', '')
    mv.setAttribute('touch-action', 'pan-y')
    mv.setAttribute('disable-pan', '')
  }
  if (opts.autoRotate) {
    mv.setAttribute('auto-rotate', '')
    mv.setAttribute('auto-rotate-delay', '2500')
    mv.setAttribute('rotation-per-second', '14deg')
  }
  if (opts.ar) {
    mv.setAttribute('ar', '')
    mv.setAttribute('ar-modes', 'webxr scene-viewer quick-look')
    mv.setAttribute('ar-scale', 'fixed')
    // Our own button (the built-in one has no label in the store's language).
    const b = document.createElement('button')
    b.type = 'button'
    b.slot = 'ar-button'
    b.className = 'm3d-ar'
    b.textContent = opts.arLabel || 'View in your room'
    mv.appendChild(b)
  }
  // The built-in progress bar and poster are ours instead.
  const bar = document.createElement('div')
  bar.slot = 'progress-bar'
  mv.appendChild(bar)
  host.appendChild(mv)
  // A model with its own movement plays it (unless the page's scroll moves it: opts.scrub).
  mv.addEventListener('load', () => {
    if (opts.scrub) return
    if (mv.availableAnimations?.length && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      mv.setAttribute('autoplay', '')
      mv.play?.()
    }
  }, { once: true })
  return mv
}
