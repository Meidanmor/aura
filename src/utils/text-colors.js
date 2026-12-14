/**
 * Coloured and gradient text (owner, 2026-11-30: "a second heading is a very bad practice").
 *
 * Words inside a heading or a text: the Store builder wraps them as
 *   <span data-c="global:accent">word</span>                         one colour
 *   <span data-g="global:primary,global:accent" data-ga="90" data-c="#hex">word</span>   gradient (+ fallback colour)
 * The store checks the values when the design is saved; the sanitizer (sanitizeHtml.js) rebuilds the span from
 * them here as class + CSS variables, so a store colour changed in Branding reaches every coloured word.
 *
 * A whole Heading title or Text block: the block fields {prefix}_gradient (on/off), _gradient_from, _gradient_mid,
 * _gradient_to, _gradient_angle (0-360, empty = 90), _gradient_fallback (empty = the first colour): blockGradient().
 *
 * The CSS is in app.css (.tx-c / .tx-g): the gradient shows only inside @supports (background-clip: text), so a
 * browser without it keeps the solid fallback colour instead of invisible text.
 */

const GLOBAL_RE = /^global:(primary|secondary|accent|text)$/
const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/

/** A store colour or a hex as CSS ('' when not one of them). */
export function cssColor (value) {
  const v = String(value ?? '').trim().toLowerCase()
  if (GLOBAL_RE.test(v)) return `var(--q-${v.slice(7)})`
  return HEX_RE.test(v) ? v : ''
}

function angleOf (value) {
  const n = Number.parseFloat(value)
  return Number.isFinite(n) && n >= 0 && n <= 360 ? Math.round(n) : 90
}

/**
 * CSS variables of a gradient: --tx-c (the solid fallback), --tx-g (left to right pages) and --tx-gr (the same
 * gradient mirrored for right-to-left pages, so it starts where reading starts). null when fewer than two colours.
 */
export function gradientVars (stops, angle, fallback) {
  const list = (Array.isArray(stops) ? stops : []).map(cssColor).filter(Boolean).slice(0, 3)
  if (list.length < 2) return null
  const a = angleOf(angle)
  const joined = list.join(', ')
  return {
    '--tx-c': cssColor(fallback) || list[0],
    '--tx-g': `linear-gradient(${a}deg, ${joined})`,
    '--tx-gr': `linear-gradient(${(360 - a) % 360}deg, ${joined})`,
  }
}

const styleText = (vars) => Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';')

/** The span's own attributes (raw values) → the span the page draws, or '' when nothing valid is set. */
export function colorSpan (attrs) {
  const g = String(attrs['data-g'] || '')
  if (g) {
    const vars = gradientVars(g.split(','), attrs['data-ga'], attrs['data-c'])
    if (vars) return `<span class="tx-g" style="${styleText(vars)}">`
  }
  const c = cssColor(attrs['data-c'])
  return c ? `<span class="tx-c" style="--tx-c:${c}">` : ''
}

/** A whole title / text in a gradient: { class, style } to bind, or null when it's off. */
export function blockGradient (d, prefix) {
  return gradientOf(d, `${prefix}_gradient`)
}

/** The same from the switch's own field name (every text style has one, 2026-12-14: "{prefix}_gradient"). */
export function gradientOf (d, base) {
  if (!d || !base || !d[base]) return null
  const vars = gradientVars([d[`${base}_from`], d[`${base}_mid`], d[`${base}_to`]], d[`${base}_angle`], d[`${base}_fallback`])
  return vars ? { class: 'tx-g', style: vars } : null
}
