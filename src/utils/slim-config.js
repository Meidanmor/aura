/**
 * Smaller Store builder configs. Every section and block carries its whole
 * `style` (every field, empty ones and defaults included): ~2 KB each, so a
 * homepage config came to ~200 KB, sent again inside the page's HTML for the
 * browser to read before it can start. This keeps only what changes the look:
 *
 * - empty values ('', null, empty objects; a device map with nothing set),
 * - the background's fields when there's no background (bg_type none),
 * - the shadow's fields when there's no shadow on any screen size,
 * - values that are what an unset field does anyway (DEFAULTS, 2026-12-30): a page of 1,061 blocks carried 1.8 MB of them,
 *   and the phone had to read it all before the page woke up.
 *
 * Arrays, numbers and false stay as they are (false can differ from "not
 * set"). Only `style` objects of sections and blocks are changed: their
 * reader (useSectionStyle.js) treats empty and missing alike. Used on the
 * live version once (site-content.js) and on config files read otherwise.
 */

const isEmpty = (v) => v === '' || v == null || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)

function slimValue(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v
  const out = {}
  for (const [k, x] of Object.entries(v)) {
    const y = slimValue(x)
    if (!isEmpty(y)) out[k] = y
  }
  return out
}

/** What each field does when it isn't there (useSectionStyle.js, SectionTemplate.vue, app.css .sb-inner): add one only after checking its readers. */
const DEFAULTS = {
  sticky_below_header: true, sticky_edge: 'top', pos_z: 5, border_style: 'solid', audience: 'all', animation: 'none', animation_delay: 0,
  link_new_tab: false, hover_effect: 'none', shadow: false, align_content: 'normal', flow: 'none', flow_seconds: 40, drawer_pin: false,
  sc_play: 'scroll', sc_from: 0, sc_to: 100, sc_in: 'fade', sc_out: 'same', sc_while: 'none', sc_ease: 'smooth', sc_delay: 0, sc_count: false,
  sc_move_x: 0, sc_move_y: 0, sc_scale_from: 100, sc_scale: 100, sc_rotate: 0, sc_fade_to: 0, sc_speed: 'normal', sc_row_cards: 'cards', sc_layers: false,
  scene_mode: 'none', scene_phone: 'same', scene_length: 3, scene_steps: 4, scene_speed: 'normal', scene_progress: 'none', scene_bg_motion: 'none',
  scene_video: false, scene_carry: false, scene_snap: false, header_late: false,
}
/** The same per screen size: left out when all three are this. */
const SCREEN_DEFAULTS = { position: 'static', order: 0, overflow: 'visible', direction: 'column', wrap: 'nowrap', justify: 'flex-start', align_items: 'stretch', hide_on: false }

function isDefault(k, v) {
  if (k in DEFAULTS) return v === DEFAULTS[k]
  if (!(k in SCREEN_DEFAULTS) || !v || typeof v !== 'object' || Array.isArray(v)) return false
  const all = Object.values(v)
  return 'desktop' in v && all.every((x) => x === SCREEN_DEFAULTS[k])
}

const anyOn = (screens) => !!screens && typeof screens === 'object' && Object.values(screens).some(Boolean)

export function slimStyle(style) {
  if (!style || typeof style !== 'object' || Array.isArray(style)) return style
  const screens = style._screens && typeof style._screens === 'object' ? style._screens : {}
  const noBg = (!style.bg_type || style.bg_type === 'none') && !anyOn(screens.bg_type)
  const noShadow = !style.shadow && !anyOn(screens.shadow)
  const out = {}
  for (const [k, v] of Object.entries(style)) {
    if (noBg && k.startsWith('bg_') && k !== 'bg_type') continue
    if (noShadow && k.startsWith('shadow_')) continue
    const y = slimValue(v)
    if (!isEmpty(y) && !isDefault(k, y)) out[k] = y
  }
  return out
}

/** A config file's content, with every section's and block's style slimmed (a new object). */
export function slimConfig(node) {
  if (Array.isArray(node)) return node.map(slimConfig)
  if (!node || typeof node !== 'object') return node
  const isItem = typeof node.id === 'string' && ('blocks' in node || 'type' in node)
  const out = {}
  for (const [k, v] of Object.entries(node)) {
    out[k] = isItem && k === 'style' ? slimStyle(v) : slimConfig(v)
  }
  return out
}
