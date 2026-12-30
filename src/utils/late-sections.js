/**
 * Plain sections far down a page wake up when the shopper gets near them.
 *
 * The server's HTML is complete, so a section of texts, pictures, links and tabs already shows; waking it (Vue's hydration)
 * only makes its links and tabs react. Doing that for a long page in one go held a phone still for seconds
 * (OREV's homepage, 1,061 blocks: 2026-12-30). So on the first page a visitor opens, these sections wait until they
 * are about two screens away. Everything else (products, carts, forms, films, scroll scenes, 3D) wakes up at once as before:
 * those read live data, and waking them late could leave them with an old look.
 */
import { defineAsyncComponent, getCurrentInstance, hydrateOnVisible } from 'vue'
import { useRouter } from 'vue-router'
import SectionTemplate from 'src/components/sections/SectionTemplate.vue'
import { isEditorMode } from 'src/utils/config-loader.js'

const PLAIN = new Set(['heading', 'text_block', 'image_block', 'spacer', 'icon', 'icon_list', 'social_links', 'payment_icons', 'contact_card'])
// Product tags (dots on a picture, a background or a slide) show live prices.
const TAGS = /"(bg_)?tags":\[\{/

function plainBlock(b) {
  if (!b || b.enabled === false) return true
  if (b.type === 'section') return plainBlocks(b.blocks)
  const d = b.data || {}
  // Buttons that show or hide with the cart, the wishlist or the page's product wake up at once.
  if (b.type === 'button') return !d.click_action || d.click_action === 'link' || (['add_to_cart', 'buy_now'].includes(d.click_action) && !d.product_current)
  // A menu with a phone button opens a drawer the header may ask for.
  if (b.type === 'menu_widget') return !d.enable_mobile_menu
  if (b.type === 'tabs') return plainBlocks(b.blocks)
  return PLAIN.has(b.type)
}
const plainBlocks = (list) => (Array.isArray(list) ? list : []).every(plainBlock)

/** True for a section that only shows what the owner wrote and has no movement tied to the scroll. */
export function isPlainSection(s) {
  const mode = s?.style?.scene_mode
  if (mode && mode !== 'none') return false
  return plainBlocks(s?.blocks) && !TAGS.test(JSON.stringify(s))
}

const onVisible = hydrateOnVisible({ rootMargin: '1600px 0px' })
// The footer stays while the shopper moves to another page, and its menus mark the page they're on: it wakes up just before
// the first move, on the page the server drew it for.
const beforeMove = new Set()
let moves = false
function whenNearOrMoving(hydrate, forEach) {
  let stop = null
  const go = () => { stop?.(); if (beforeMove.delete(go)) hydrate() }
  beforeMove.add(go)
  stop = onVisible(go, forEach)
  return () => { stop?.(); beforeMove.delete(go) }
}
const late = (hydrate) => (process.env.CLIENT ? defineAsyncComponent({ loader: () => Promise.resolve(SectionTemplate), hydrate, suspensible: false }) : SectionTemplate)
const LateSection = late(onVisible)
const LateFooter = late(whenNearOrMoving)

/**
 * Called in setup: which component draws each section. Only while the page takes over the server's HTML
 * (an element is already there); a page opened by a click inside the store draws everything itself.
 * `all`: the footer, whose every section is far down.
 */
export function sectionDrawer(lateIds, all = false) {
  const waking = process.env.CLIENT && !!getCurrentInstance()?.vnode.el && !isEditorMode() && typeof IntersectionObserver !== 'undefined'
  if (!waking) return () => SectionTemplate
  if (all && !moves) {
    moves = true
    useRouter().beforeEach((to, from) => { if (to.path !== from.path) for (const go of [...beforeMove]) go() })
  }
  const chosen = new Map() // one answer per section, so it never changes hands later
  return (s) => {
    if (!chosen.has(s.id)) chosen.set(s.id, (all || lateIds.value?.has(s.id)) && isPlainSection(s) ? (all ? LateFooter : LateSection) : SectionTemplate)
    return chosen.get(s.id)
  }
}
