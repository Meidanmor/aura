import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { youtubeId, vimeoId, youtubeThumbnail, backgroundEmbedUrl } from 'src/utils/video-embed.js'
import { currentLang } from 'src/i18n/lang.js'
import { LANGUAGES } from 'src/i18n/index.js'
import { webpUrl } from 'src/utils/webp.js'

/**
 * Turns Shop Builder (schema v3) style objects into CSS classes + custom
 * properties. The plugin always publishes responsive values fully resolved
 * — `{ desktop, tablet, mobile }` with inheritance already applied — so
 * each one maps straight onto three variables:
 *
 *   --name      desktop  (>= 1024px)
 *   --name-t    tablet   (768px – 1023px)
 *   --name-m    mobile   (<= 767px)
 *
 * and the rules in src/css/app.css (".sb-*") pick the right one per
 * breakpoint. Every container/block resets its own variables in CSS, so a
 * nested section never accidentally inherits its parent's values.
 */

export const DEVICES = ['desktop', 'tablet', 'mobile']
const SUFFIX = { desktop: '', tablet: '-t', mobile: '-m' }
const DEVICE_SHORT = { desktop: 'd', tablet: 't', mobile: 'm' }

const PADDING_PRESETS = new Set(['none', 'small', 'medium', 'large', 'custom'])
const WIDTH_MODES = new Set(['full', 'contained', 'custom'])

/** Accepts "40", "40px", "2rem", "auto"… bare numbers get "px". */
export function toCssLength(v) {
  if (v === '' || v == null) return null
  const s = String(v).trim()
  return /^-?\d+(\.\d+)?$/.test(s) ? `${s}px` : s
}

/** Normalizes a value that may (legacy) be a plain scalar into { desktop, tablet, mobile }. */
export function asResponsive(value) {
  if (value && typeof value === 'object' && !Array.isArray(value) && ('desktop' in value || 'tablet' in value || 'mobile' in value)) {
    const d = value.desktop ?? ''
    const t = value.tablet === '' || value.tablet == null ? d : value.tablet
    const m = value.mobile === '' || value.mobile == null ? t : value.mobile
    return { desktop: d, tablet: t, mobile: m }
  }
  return { desktop: value, tablet: value, mobile: value }
}

/**
 * Looks that can differ per screen size (store fields with `screens`: colours,
 * corner radius, shadow, overlay…) are published as the desktop value, plus
 * `_screens[key] = { tablet, mobile }` only when another screen size differs,
 * so older storefronts keep reading the desktop value. styleAt() gives the
 * style as one screen size sees it.
 */
export function styleAt(style, device) {
  const extra = style?._screens
  if (!extra || typeof extra !== 'object' || device === 'desktop') return style || {}
  const out = { ...style }
  for (const [key, v] of Object.entries(extra)) {
    if (v && typeof v === 'object' && device in v) out[key] = v[device]
  }
  return out
}

/** One look per screen size: fn(style as that screen size sees it) for each. */
const perScreen = (style, fn) => Object.fromEntries(DEVICES.map((d) => [d, fn(styleAt(style, d))]))

/**
 * Writes --name for desktop, and --name-t / --name-m only where they differ
 * (the CSS falls back to the bigger screen's). `empty`: the CSS value for
 * "nothing" on a screen size where a bigger one has something.
 */
function setLookVars(vars, name, r, empty) {
  if (r.desktop) vars[name] = r.desktop
  if (r.tablet !== r.desktop) vars[`${name}-t`] = r.tablet || empty
  if (r.mobile !== r.tablet) vars[`${name}-m`] = r.mobile || empty
  return DEVICES.some((d) => !!r[d])
}

/**
 * Writes --name / --name-t / --name-m for a responsive value, a smaller screen
 * only where it differs from the bigger one's (every rule falls back
 * --name-m → --name-t → --name, so a repeat adds nothing but page size).
 */
export function setResponsiveVar(vars, name, value, transform = (x) => x) {
  const r = asResponsive(value)
  let bigger = null
  for (const device of DEVICES) {
    const raw = transform(r[device])
    const v = raw === null || raw === undefined || raw === '' ? null : String(raw)
    if (v !== null && v !== bigger) vars[`${name}${SUFFIX[device]}`] = v
    if (v !== null) bigger = v
  }
}

function hasAny(value) {
  const r = asResponsive(value)
  return DEVICES.some((d) => r[d] !== '' && r[d] != null)
}

/**
 * Advanced → Position "Sticky" (sections and blocks), per screen size: classes
 * sb-sticky-d/-t/-m where it's sticky (an empty size takes the bigger one's), and
 * the distance from the top, set for every size (no inherited values from a sticky
 * parent). The first build had one value plus "Not Sticky On" (sticky_off).
 * "Stay below the header" adds the header's height on screen
 * (--qwoo-header-stuck, measured by AppHeader). CSS: app.css .sb-sticky-*.
 * "Stick To: The bottom" (sticky_edge): sb-sticky-bottom, and the distance from
 * the bottom (sticky_bottom) in the same variables.
 */
export function setStickyVars(vars, s = {}) {
  const pos = asResponsive(s.position)
  const off = s.sticky_off || {}
  const on = Object.fromEntries(DEVICES.map((device) => [device, pos[device] === 'sticky' && !off[device]]))
  if (!DEVICES.some((device) => on[device])) return {}
  const bottom = s.sticky_edge === 'bottom'
  const top = asResponsive(bottom ? s.sticky_bottom : s.sticky_top)
  let last = '0px'
  for (const device of DEVICES) {
    const v = toCssLength(top[device])
    if (v) last = v
    vars[`--sb-st${device === 'desktop' ? '' : '-' + DEVICE_SHORT[device]}`] = last
  }
  vars['--sb-sth'] = bottom || s.sticky_below_header === false ? '0px' : 'var(--qwoo-header-stuck, 0px)'
  return { 'sb-sticky-d': on.desktop, 'sb-sticky-t': on.tablet, 'sb-sticky-m': on.mobile, 'sb-sticky-bottom': bottom }
}

const ABSOLUTE_SIDES = { pos_top: '--sb-at', pos_bottom: '--sb-ab', pos_start: '--sb-as', pos_end: '--sb-ae' }

/**
 * Advanced → Position "Absolute" (nested sections and blocks), per screen size:
 * classes sb-abs-d/-t/-m, and every distance set for every size, so nothing is
 * inherited from an absolute parent. CSS: app.css .sb-block.sb-abs-*.
 */
export function setAbsoluteVars(vars, s = {}) {
  const pos = asResponsive(s.position)
  const on = Object.fromEntries(DEVICES.map((device) => [device, pos[device] === 'absolute']))
  if (!DEVICES.some((device) => on[device])) return {}
  for (const [key, name] of Object.entries(ABSOLUTE_SIDES)) {
    const side = asResponsive(s[key])
    for (const device of DEVICES) vars[name + SUFFIX[device]] = toCssLength(side[device]) || 'auto'
  }
  const layer = Number(s.pos_z)
  vars['--sb-az'] = s.pos_z !== '' && s.pos_z != null && layer >= 0 ? String(Math.min(100, layer)) : '5'
  return { 'sb-abs-d': on.desktop, 'sb-abs-t': on.tablet, 'sb-abs-m': on.mobile }
}

/** Advanced → Overflow on a section, per screen size: classes sb-clip-d/-t/-m, and sb-swipe-… for a row you swipe sideways. */
function overflowClasses(value) {
  const v = asResponsive(value)
  return { 'sb-clip-d': v.desktop === 'hidden', 'sb-clip-t': v.tablet === 'hidden', 'sb-clip-m': v.mobile === 'hidden', 'sb-swipe-d': v.desktop === 'scroll', 'sb-swipe-t': v.tablet === 'scroll', 'sb-swipe-m': v.mobile === 'scroll' }
}

/**
 * Advanced → Order (blocks and nested sections): the item's place in its
 * section's flex box per screen size, without changing the saved order (an
 * empty size takes the bigger one's). Every size is set once any isn't 0, so
 * a nested item never inherits its parent's. CSS: app.css .sb-has-order.
 */
export function setOrderVars(vars, s = {}) {
  const r = asResponsive(s.order)
  const order = Object.fromEntries(DEVICES.map((device) => {
    const n = Math.round(Number(r[device]))
    return [device, Number.isFinite(n) ? Math.max(-99, Math.min(99, n)) : 0]
  }))
  if (!DEVICES.some((device) => order[device] !== 0)) return false
  for (const device of DEVICES) vars[`--sbb-ord${SUFFIX[device]}`] = String(order[device])
  return true
}

/** hide-on-device classes shared by containers and blocks. */
export function visibilityClasses(hideOn, audience = '', audienceId = '', clickEvent = '') {
  const h = hideOn || {}
  // Marketing → Audiences: src/utils/personalization.js writes the one rule that shows or hides these.
  const au = (audience === 'in' || audience === 'out') && /^[a-z0-9_]{1,24}$/.test(audienceId || '') ? audienceId : ''
  return {
    'sb-hide-d': !!h.desktop,
    'sb-hide-t': !!h.tablet,
    'sb-hide-m': !!h.mobile,
    // "Show To" (visitors / signed-in customers): app.css shows them once html has qa-out / qa-in.
    'sb-aud-guests': audience === 'guests',
    'sb-aud-customers': audience === 'customers',
    'sb-au-in': !!au && audience === 'in',
    'sb-au-out': !!au && audience === 'out',
    ...(au ? { [`sb-au-${au}`]: true } : {}),
    // Analytics → Events, "Count clicks as an event": src/utils/events.js listens for clicks inside.
    ...(typeof clickEvent === 'string' && /^ev_[a-z0-9]{8,12}$/.test(clickEvent) ? { [`sb-ev-${clickEvent}`]: true } : {}),
  }
}

/** Whether the page being rendered reads right to left. */
export const isRtlPage = () => LANGUAGES[currentLang()]?.dir === 'rtl'

/**
 * Alignment → a flex value. "default" is the start of the line in the
 * page's language (flex-start flips by itself in RTL); left and right are
 * always that side, so they swap ends on right-to-left pages.
 */
export function alignToFlex(v) {
  if (v === 'default') return 'flex-start'
  if (v === 'center' || v === 'stretch') return v
  if (v === 'left') return isRtlPage() ? 'flex-end' : 'flex-start'
  if (v === 'right') return isRtlPage() ? 'flex-start' : 'flex-end'
  return null
}

/** Alignment → text-align ("default": the start of the line in the page's language). */
export const alignToText = (v) => (v === 'default' ? 'start' : ['left', 'center', 'right'].includes(v) ? v : null)

/**
 * A background image: { url, width, height } for desktop (all screens in
 * older data), plus `tablet` and `mobile` images when they differ (already
 * filled in by the store).
 */
export function bgImageUrls(img) {
  // The store's WebP copy while Faster pictures is on (src/utils/webp.js).
  const of = (p) => (p && typeof p === 'object' ? webpUrl(p) || p.url || '' : '')
  const d = (typeof img === 'string' ? img : of(img)) || ''
  const t = of(img?.tablet) || d
  const m = of(img?.mobile) || t
  return { desktop: d, tablet: t, mobile: m }
}

/* ------------------------------------------------------------------ */
/* Backgrounds & padding (shared by containers and blocks)             */
/* ------------------------------------------------------------------ */

const cssUrl = (url) => `url("${String(url).replace(/"/g, '%22')}")`

/** Writes --sb-pt/-pr/-pb/-pl (+ -t / -m) for a responsive `sides` value. */
function setSidesVars(vars, value) {
  const r = asResponsive(value)
  let any = false
  const bigger = {}
  for (const device of DEVICES) {
    const sides = r[device] || {}
    for (const [side, key] of [['top', 'pt'], ['right', 'pr'], ['bottom', 'pb'], ['left', 'pl']]) {
      const len = toCssLength(sides[side])
      if (!len) continue
      // A smaller screen only where it differs (the CSS falls back to the bigger one's).
      if (len !== bigger[key]) vars[`--sb-${key}${SUFFIX[device]}`] = len
      bigger[key] = len
      any = true
    }
  }
  return any
}

/**
 * Margin (four sides, per screen size) into --sbb-mt/-mr/-mb/-ml. Pages
 * published before the Margin field have margin_top / margin_bottom only.
 * Returns true when a left or right margin is set (class sb-has-mx: without
 * it, a contained section keeps centring itself).
 */
function setMarginVars(vars, s) {
  if (!s.margin || typeof s.margin !== 'object') {
    setResponsiveVar(vars, '--sbb-mt', s.margin_top, toCssLength)
    setResponsiveVar(vars, '--sbb-mb', s.margin_bottom, toCssLength)
    return false
  }
  const r = asResponsive(s.margin)
  let sideways = false
  const bigger = {}
  for (const device of DEVICES) {
    const sides = r[device] || {}
    for (const [side, key] of [['top', 'mt'], ['right', 'mr'], ['bottom', 'mb'], ['left', 'ml']]) {
      const len = toCssLength(sides[side])
      if (!len) continue
      if (len !== bigger[key]) vars[`--sbb-${key}${SUFFIX[device]}`] = len
      bigger[key] = len
      if (key === 'mr' || key === 'ml') sideways = true
    }
  }
  return sideways
}

/**
 * Background of a container or block (BACKGROUND_FIELDS in the plugin).
 * Returns CSS vars + classes for the element, and `video` ({ src, poster,
 * mobile }) when a video background should be rendered (SectionBgVideo).
 * A video's poster doubles as the CSS background image, so it shows while
 * the video loads and wherever the video isn't played.
 */
/**
 * The background position per screen size: a preset ("center top"), or
 * "Custom" with its own horizontal / vertical values (50% when left empty).
 */
function bgPosition(s) {
  const pos = asResponsive(s.bg_image_position)
  const x = asResponsive(s.bg_pos_x)
  const y = asResponsive(s.bg_pos_y)
  const out = {}
  for (const d of DEVICES) {
    out[d] = pos[d] === 'custom' ? `${toCssLength(x[d]) || '50%'} ${toCssLength(y[d]) || '50%'}` : pos[d]
  }
  return out
}

export function buildBackground(style = {}) {
  const s = style || {}
  const vars = {}
  const bgType = s.bg_type || 'none'
  let video = null
  let slideshow = null
  let tags = null
  let hasImage = false

  if (bgType === 'color') {
    setLookVars(vars, '--sb-bg', perScreen(s, (x) => resolveGlobalColor(x.bg_color) || ''), 'transparent')
  } else if (bgType === 'gradient') {
    setLookVars(vars, '--sb-bg-img', perScreen(s, (x) => {
      const c1 = resolveGlobalColor(x.bg_gradient_color1) || 'transparent'
      const c2 = resolveGlobalColor(x.bg_gradient_color2) || 'transparent'
      const angle = Number.isFinite(Number(x.bg_gradient_angle)) ? Number(x.bg_gradient_angle) : 180
      return `linear-gradient(${angle}deg, ${c1}, ${c2})`
    }), 'none')
  } else if (bgType === 'image' && Object.values(bgImageUrls(s.bg_image)).some(Boolean)) {
    hasImage = true
    // Product tags on the background image (ProductTags.vue, drawn over the section).
    if (Array.isArray(s.bg_tags) && s.bg_tags.length && s.bg_image && typeof s.bg_image === 'object') {
      tags = { tags: s.bg_tags, image: s.bg_image, mobileImage: s.bg_image.mobile || null, fit: asResponsive(s.bg_image_size || 'cover'), position: bgPosition(s) }
    }
    // Only the image of the screen size in use is downloaded (CSS picks it).
    setResponsiveVar(vars, '--sb-bg-img', bgImageUrls(s.bg_image), (u) => (u ? cssUrl(u) : 'none'))
    setResponsiveVar(vars, '--sb-bg-size', s.bg_image_size)
    setResponsiveVar(vars, '--sb-bg-pos', bgPosition(s))
  } else if (bgType === 'slideshow') {
    // Images that change by themselves (SectionBgSlides.vue draws them as <img> layers).
    const slides = (Array.isArray(s.bg_slides) ? s.bg_slides : [])
      .map((x) => ({
        url: slideUrl(x?.image),
        mobile: slideUrl(x?.mobile_image),
        // For product tags: the images' sizes, and the tags themselves.
        image: typeof x?.image === 'object' ? x.image : null,
        mobileImage: typeof x?.mobile_image === 'object' ? x.mobile_image : null,
        tags: Array.isArray(x?.tags) ? x.tags : [],
      }))
      .filter((x) => x.url)
    if (slides.length) {
      const sec = Number(s.bg_slide_seconds)
      slideshow = {
        slides,
        seconds: Number.isFinite(sec) ? Math.min(30, Math.max(2, sec)) : 6,
        zoom: s.bg_slide_effect !== 'fade',
        counter: !!s.bg_slide_counter,
        arrows: !!s.bg_slide_arrows,
        side: s.bg_slide_controls_side === 'left' ? 'left' : 'right',
        position: bgPosition(s),
      }
      setResponsiveVar(vars, '--sb-bg-pos', bgPosition(s))
      vars['--sb-slide-s'] = `${slideshow.seconds}s`
    }
  } else if (bgType === 'video') {
    // Upload (a <video> file) or a YouTube / Vimeo embed.
    const kind = s.bg_video_source === 'youtube' || s.bg_video_source === 'vimeo' ? s.bg_video_source : 'file'
    let src = ''
    let embedId = ''
    if (kind === 'file') src = s.bg_video?.url || ''
    else {
      embedId = kind === 'youtube' ? youtubeId(s.bg_video_link) : vimeoId(s.bg_video_link)
      src = backgroundEmbedUrl(kind, embedId)
    }
    // Poster (also the CSS background): the chosen image, else YouTube's thumbnail.
    const poster = s.bg_video_poster?.url || (kind === 'youtube' ? youtubeThumbnail(embedId) : '')
    if (poster) {
      hasImage = true
      vars['--sb-bg-img'] = cssUrl(poster)
    }
    // An upright film for phones (and its first picture).
    const phone = kind === 'file' ? s.bg_video_phone?.url || '' : ''
    const phonePoster = phone ? s.bg_video_phone_poster?.url || '' : ''
    if (phonePoster) { hasImage = true; vars['--sb-bg-img-t'] = vars['--sb-bg-img-m'] = cssUrl(phonePoster) }
    if (src || poster) setResponsiveVar(vars, '--sb-bg-pos', bgPosition(s))
    if (src) video = { kind, src, poster, mobile: !s.bg_video_mobile_poster, ...(phone ? { phone, phonePoster } : null) }
  }

  // Overlay: a screen size without a colour shows none (opacity 0).
  const overlayColor = perScreen(s, (x) => resolveGlobalColor(x.bg_overlay_color) || '')
  const hasOverlay = (bgType === 'image' || bgType === 'video' || !!slideshow) && DEVICES.some((d) => !!overlayColor[d])
  if (hasOverlay) {
    setLookVars(vars, '--sb-overlay', overlayColor, 'transparent')
    const opacity = perScreen(s, (x) => {
      const o = Number(x.bg_overlay_opacity)
      return String(Number.isFinite(o) ? Math.min(100, Math.max(0, o)) / 100 : 0.5)
    })
    for (const d of DEVICES) if (!overlayColor[d]) opacity[d] = '0'
    setLookVars(vars, '--sb-overlay-o', opacity, '0')
  }

  return {
    vars,
    classes: {
      'sb-has-bg-img': hasImage,
      'sb-bg-fixed': bgType === 'image' && hasImage && !!s.bg_fixed,
      'sb-has-overlay': hasOverlay,
      'sb-has-bg-video': !!video,
      'sb-has-bg-slides': !!slideshow,
    },
    video,
    slideshow,
    tags,
    hasOverlay,
    // Anything painted at all (decides whether a block gets the box styles)
    painted: Object.keys(vars).length > 0 || !!video || !!slideshow,
  }
}

const slideUrl = (img) => (typeof img === 'string' ? img : img?.url) || ''

/** Shadow, corner radius (and a container's text colour) per screen size, as CSS vars. Returns which are used. */
function setBoxLooks(vars, s, radiusKey, colorKey) {
  const has = {}
  has.shadow = setLookVars(vars, '--sb-shadow', perScreen(s, (x) => buildShadow(x) || ''), 'none')
  if (has.shadow && !vars['--sb-shadow']) vars['--sb-shadow'] = 'none'
  has.radius = setLookVars(vars, '--sb-radius', perScreen(s, (x) => toCssLength(x[radiusKey]) || ''), '0')
  if (colorKey) has.color = setLookVars(vars, '--sb-color', perScreen(s, (x) => resolveGlobalColor(x[colorKey]) || ''), 'inherit')
  has.border = setBorderVars(vars, s)
  return has
}

const BORDER_STYLES = new Set(['solid', 'dashed', 'dotted', 'double'])

/** "top right bottom left" widths of a `sides` value, '' when every side is 0 or empty. */
function borderWidths(sides) {
  const v = ['top', 'right', 'bottom', 'left'].map((k) => toCssLength(sides?.[k]) || '0')
  return v.some((x) => parseFloat(x) > 0) ? v.join(' ') : ''
}

/**
 * Border (BORDER_FIELDS in the plugin): widths per side and screen size, a
 * style, and a colour per screen size (the text colour when none is set).
 */
function setBorderVars(vars, s) {
  const w = asResponsive(s.border_width)
  const any = setLookVars(vars, '--sb-bw', { desktop: borderWidths(w.desktop), tablet: borderWidths(w.tablet), mobile: borderWidths(w.mobile) }, '0')
  if (!any) return false
  vars['--sb-bs'] = BORDER_STYLES.has(s.border_style) ? s.border_style : 'solid'
  setLookVars(vars, '--sb-bc', perScreen(s, (x) => resolveGlobalColor(x.border_color) || ''), 'currentColor')
  return true
}

/**
 * The border of an "In a card" block when setBorderVars() wrote none: the
 * card draws 1px by default (.sb-card), so a width of 0 must remove it and a
 * colour or style alone must restyle it.
 */
function setCardBorderVars(vars, s) {
  const w = asResponsive(s.border_width)
  const given = (sides) => !!sides && typeof sides === 'object' && Object.values(sides).some((x) => x !== '' && x != null)
  const widths = {}
  for (const d of DEVICES) widths[d] = given(w[d]) ? (borderWidths(w[d]) || '0') : ''
  setLookVars(vars, '--sb-bw', widths, 'var(--card-bw)')
  if (BORDER_STYLES.has(s.border_style)) vars['--sb-bs'] = s.border_style
  setLookVars(vars, '--sb-bc', perScreen(s, (x) => resolveGlobalColor(x.border_color) || ''), 'var(--card-bc)')
}

/**
 * Box shadow (SHADOW_FIELDS in the plugin): "x y blur spread color", with
 * "inset" in front when it sits inside the box. Null when it's off.
 */
export function buildShadow(style = {}) {
  const s = style || {}
  if (!s.shadow) return null
  const len = (v, fallback) => toCssLength(v) || fallback
  const color = resolveGlobalColor(s.shadow_color) || 'rgba(0, 0, 0, 0.12)'
  const parts = [len(s.shadow_x, '0px'), len(s.shadow_y, '8px'), len(s.shadow_blur, '24px'), len(s.shadow_spread, '0px'), color]
  // Lengths come from the store's sanitizer; keep anything odd out of the CSS anyway.
  if (parts.slice(0, 4).some((p) => !/^-?\d+(\.\d+)?(px|rem|em|%)?$/.test(p))) return null
  return `${s.shadow_inset ? 'inset ' : ''}${parts.join(' ')}`
}

/* ------------------------------------------------------------------ */
/* Containers (top-level sections and nested `section` blocks)         */
/* ------------------------------------------------------------------ */

/**
 * Styles for a container element (background, padding, min-height, text
 * color, radius) and its inner flex box (width, direction, gap, alignment).
 */
/**
 * Entrance animation's delay (the animation itself: src/utils/entrance.js). Set even when it's 0,
 * so a block never takes the delay of an animated section around it (custom properties inherit).
 */
function setAnimDelayVar(vars, s) {
  if (!s.animation || s.animation === 'none') return
  const delay = Number(s.animation_delay)
  vars['--sb-anim-delay'] = `${delay > 0 ? Math.min(1500, delay) : 0}ms`
}

/** The v-entrance value for a section's or block's style: "name:delay", '' when none. */
export function entranceOf(s) {
  if (!s?.animation || s.animation === 'none') return ''
  return `${s.animation}:${Number(s.animation_delay) || 0}`
}

export function buildContainerStyle(style = {}) {
  const s = style || {}
  const outerVars = {}
  const innerVars = {}

  // Padding
  const preset = PADDING_PRESETS.has(s.padding_preset) ? s.padding_preset : 'none'
  if (preset === 'custom') setSidesVars(outerVars, s.padding)

  // Min height
  setResponsiveVar(outerVars, '--sb-minh', s.min_height, toCssLength)

  // Background
  const bg = buildBackground(s)
  Object.assign(outerVars, bg.vars)
  setAnimDelayVar(outerVars, s)

  // Text color, radius and shadow (each may differ per screen size)
  const looks = setBoxLooks(outerVars, s, 'border_radius', 'text_color')
  const radius = looks.radius
  const shadow = looks.shadow

  // Margins (applied by whoever renders the container's outermost box)
  const marginVars = {}
  const sideways = setMarginVars(marginVars, s)

  // Inner flex layout
  setResponsiveVar(innerVars, '--sb-dir', s.direction)
  setResponsiveVar(innerVars, '--sb-wrap', s.wrap)
  setResponsiveVar(innerVars, '--sb-jc', s.justify)
  setResponsiveVar(innerVars, '--sb-ai', s.align_items)
  if (s.align_content) innerVars['--sb-ac'] = s.align_content
  setResponsiveVar(innerVars, '--sb-gap', s.gap, toCssLength)

  const dir = asResponsive(s.direction || 'column')
  const rowClasses = {}
  for (const device of DEVICES) {
    rowClasses[`sb-row-${DEVICE_SHORT[device]}`] = String(dir[device] || '').startsWith('row')
  }

  const widthMode = WIDTH_MODES.has(s.width_mode) ? s.width_mode : 'contained'
  const widthVars = {}
  if (widthMode === 'custom') setResponsiveVar(widthVars, '--sbb-w', s.width, toCssLength)

  const hover = HOVER_EFFECTS.has(s.hover_effect) ? s.hover_effect : ''
  const link = sectionLink(s)

  // Sticky: on the section itself (top level) or its wrapper (nested), like margins.
  const stickyVars = {}
  const stickyClasses = { ...setStickyVars(stickyVars, s), ...setAbsoluteVars(stickyVars, s) }

  return {
    outerClasses: {
      [`sb-pad-${preset}`]: true,
      ...bg.classes,
      'sb-has-radius': !!radius,
      'sb-has-shadow': !!shadow,
      'sb-has-border': !!looks.border,
      ...(hover ? { [`sb-hover-${hover}`]: true } : {}),
      // Moving backgrounds (Style → Background): depth while scrolling (src/utils/scroll-scene.js) and a slow zoom.
      'sb-bg-depth': ['gentle', 'strong'].includes(s.bg_depth) && ['image', 'video', 'slideshow'].includes(s.bg_type),
      // "in_fast" / "out_fast": the same zoom over about 9 seconds (app.css .sb-bg-zoom-fast).
      ...(['in', 'out', 'in_fast', 'out_fast'].includes(s.bg_zoom) && ['image', 'video'].includes(s.bg_type)
          ? { [`sb-bg-zoom-${s.bg_zoom.replace('_fast', '')}`]: true, 'sb-bg-zoom-fast': s.bg_zoom.endsWith('_fast') }
          : {}),
      'sb-has-link': !!link,
      'sb-has-mx': sideways,
      ...overflowClasses(s.overflow),
      ...visibilityClasses(s.hide_on, s.audience, s.audience_id, s.click_event),
    },
    outerVars,
    innerClasses: rowClasses,
    innerVars,
    marginVars,
    sideways,
    stickyVars,
    stickyClasses,
    widthMode,
    widthVars,
    hasOverlay: bg.hasOverlay,
    video: bg.video,
    slideshow: bg.slideshow,
    tags: bg.tags,
    anchorId: s.anchor_id || undefined,
    link,
  }
}

const HOVER_EFFECTS = new Set(['zoom', 'darken', 'lift', 'tilt'])

/**
 * "Make the whole section a link": { internal, to | href, newTab, label },
 * or null. Only site paths and http(s) / mailto / tel addresses.
 */
export function sectionLink(s = {}) {
  const url = typeof s.link_url === 'string' ? s.link_url.trim() : ''
  if (!url) return null
  const internal = url.startsWith('/') && !url.startsWith('//')
  // "#popup:{id}" opens a popup (PopupHost catches the click).
  if (!internal && !/^(https?:|mailto:|tel:|#popup:pp_)/i.test(url)) return null
  return { internal, url, newTab: !!s.link_new_tab, label: typeof s.link_label === 'string' ? s.link_label.trim() : '' }
}

/* ------------------------------------------------------------------ */
/* Block wrappers (.sb-block around every block inside a container)    */
/* ------------------------------------------------------------------ */

/**
 * Blocks with an "In a card" switch: the card is their wrapper (.sb-card in
 * app.css), a thin border, padding, corners and space below that the Style
 * tab's own values replace.
 */
const CARD_BLOCKS = new Set([
  'checkout_contact', 'checkout_shipping_address', 'checkout_billing_address', 'checkout_coupon',
  'checkout_items', 'checkout_shipping', 'checkout_payment', 'checkout_totals', 'checkout_place_order',
  // Order Summary's "In a card" did nothing before (2026-11-24): no padding, contents on its border.
  'checkout_order_summary',
  // Missing until 2026-12-14: "In a card" was on but drew nothing (ByLee's Delivery or Pickup: no frame, buttons clipped by its corners).
  'checkout_delivery_mode', 'checkout_note',
  'login_form', 'signup_form', 'account_orders', 'account_details', 'cart_items', 'cart_totals',
  'cart_coupon', 'cart_shipping', 'cart_summary',
])

export function buildBlockWrapperStyle(block) {
  if (block?.type === 'section') {
    // A nested section's own style drives its wrapper: margins, width
    // (custom → fixed width, contained → 1200px max), visibility, anchor.
    const c = buildContainerStyle(block.style)
    const vars = { ...c.marginVars, ...c.widthVars, ...c.stickyVars }
    if (c.widthMode === 'contained') vars['--sbb-maxw'] = '1200px'
    const ordered = setOrderVars(vars, block.style)
    return {
      classes: {
        'sb-block--section': true,
        'sb-has-order': ordered,
        'sb-has-mx': c.sideways,
        'sb-has-w': c.widthMode === 'custom' && hasAny(block.style?.width),
        'sb-has-maxw': c.widthMode === 'contained',
        ...c.stickyClasses,
        ...visibilityClasses(block.style?.hide_on, block.style?.audience, block.style?.audience_id, block.style?.click_event),
      },
      vars,
      anchorId: block.style?.anchor_id || undefined,
    }
  }

  const s = block?.style || {}
  const vars = {}
  const sideways = setMarginVars(vars, s)
  setResponsiveVar(vars, '--sbb-w', s.width, toCssLength)
  setResponsiveVar(vars, '--sbb-maxw', s.max_width, toCssLength)

  // Box: inner padding, corner radius and background (Style tab).
  const hasPadding = setSidesVars(vars, s.box_padding)
  const looks = setBoxLooks(vars, s, 'box_radius')
  const radius = looks.radius
  const shadow = looks.shadow
  const bg = buildBackground(s)
  Object.assign(vars, bg.vars)
  setAnimDelayVar(vars, s)
  const sticky = { ...setStickyVars(vars, s), ...setAbsoluteVars(vars, s) }
  const ordered = setOrderVars(vars, s)
  const card = CARD_BLOCKS.has(block?.type) && block?.data?.card !== false
  if (card && !looks.border) setCardBorderVars(vars, s)
  // Cart Items' own Frame Color (older than the Style tab's border): the card's colour.
  if (card && block.data?.border_color) vars['--card-bc'] = resolveGlobalColor(block.data.border_color)

  return {
    classes: {
      [`sb-block--${block?.type}`]: true,
      'sb-card': card,
      'sb-has-order': ordered,
      'sb-has-w': hasAny(s.width),
      'sb-has-maxw': hasAny(s.max_width),
      'sb-has-mx': sideways,
      'sb-has-box': hasPadding || !!radius || !!shadow || bg.painted,
      'sb-has-radius': !!radius,
      'sb-has-shadow': !!shadow,
      'sb-has-border': !!looks.border,
      ...bg.classes,
      ...sticky,
      ...visibilityClasses(s.hide_on, s.audience, s.audience_id, s.click_event),
    },
    vars,
    video: bg.video,
    slideshow: bg.slideshow,
    tags: bg.tags,
    anchorId: s.anchor_id || undefined,
  }
}
