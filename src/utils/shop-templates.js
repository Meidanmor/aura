// The shop pages (All products, category pages, the product page, cart and
// checkout) are built from blocks, like the blog: Store builder → Shop pages.
// The same templates as the store's trait-sb-shop-templates.php:
//   - a config with `template: 1` is used as it is (its layouts too);
//   - an older config (sections in slots: each has a `location`) becomes the
//     default template with its sections where their slots were, so a store
//     that hasn't been updated yet looks the same;
//   - no config: the default template.

import { pickSections } from 'src/utils/layouts.js'

const LOCATIONS = {
  shop: ['before_breadcrumbs', 'after_breadcrumbs', 'before_filters', 'before_products_grid', 'after_products_grid', 'after_pagination'],
  product: ['before_breadcrumbs', 'after_breadcrumbs', 'before_product_images', 'after_product_images', 'before_add_to_cart_form', 'after_add_to_cart_form', 'after_product_summary', 'before_related_products', 'after_related_products'],
  cart: ['before_cart', 'before_cart_items', 'after_cart_items', 'before_cart_totals', 'after_cart_totals', 'after_cart'],
  checkout: ['before_checkout', 'before_customer_details', 'after_customer_details', 'before_order_review', 'before_place_order', 'after_checkout'],
}
LOCATIONS.category = LOCATIONS.shop

const rwd = (d, t = d, m = t) => ({ desktop: d, tablet: t, mobile: m })
const pad = (t, r, b, l) => ({ padding_preset: 'custom', padding: rwd({ top: t, right: r, bottom: b, left: l }) })

/** The default template of a shop page, with an older page's sections in their slots. */
export function shopTemplateSections(page, old = []) {
  const locations = LOCATIONS[page] || (['account', 'booking', 'thank_you'].includes(page) ? [] : null)
  if (!locations) return []
  const slots = {}
  for (const s of old || []) {
    if (!s) continue
    const loc = locations.includes(s.location) ? s.location : locations[0]
    ;(slots[loc] ||= []).push(s)
  }
  // Ids stay the same from one render to the next (the server's and the browser's must match).
  let n = 0
  const id = (prefix) => `${prefix}_dflt${page.slice(0, 3)}${++n}`
  const block = (type) => ({ id: id('blk'), type, enabled: true, style: {}, data: {} })
  // The blocks have no spacing of their own: the old pages' spacing, as block settings (same as the store).
  const sides = (top, right, bottom, left) => ({ top, right, bottom, left })
  const spaced = (b) => ({ ...b, style: { margin: { desktop: sides('20px', '', '20px', ''), tablet: sides('20px', '', '20px', ''), mobile: sides('20px', '', '20px', '') } } })
  const SORT_STYLE = {
    position: { desktop: 'static', tablet: 'static', mobile: 'sticky' },
    box_padding: { mobile: sides('10px', '10px', '10px', '10px') },
    bg_type: 'color',
    bg_color: 'global:primary',
  }
  const sec = (blocks, style = {}) => ({ id: id('sec'), enabled: true, style: { width_mode: 'contained', ...style }, blocks })
  const col = (blocks, width, style = {}) => ({ id: id('blk'), type: 'section', enabled: true, style: { width_mode: 'custom', width, padding_preset: 'none', ...style }, blocks })
  const top = (loc) => slots[loc] || []
  const inside = (loc) => (slots[loc] || []).map((s) => ({
    id: `blk_${String(s.id || '').replace(/^sec_/, '') || id('x')}`,
    type: 'section',
    label: s.label || '',
    enabled: s.enabled !== false,
    style: s.style || {},
    blocks: s.blocks || [],
  }))
  const types = (list) => list.map(block)

  switch (page) {
    case 'product':
      return [
        ...top('before_breadcrumbs'),
        sec([block('product_breadcrumbs')], pad('16', '16', '0', '16')),
        ...top('after_breadcrumbs'),
        sec([
          col([...inside('before_product_images'), block('product_gallery'), ...inside('after_product_images')], rwd('50%', '100%'), { gap: rwd('16px') }),
          col([
            ...types(['product_title', 'product_rating', 'product_categories', 'product_price', 'product_description', 'product_stock']),
            ...inside('before_add_to_cart_form'),
            block('product_add_to_cart'),
            ...inside('after_add_to_cart_form'),
            block('product_wishlist'),
            ...inside('after_product_summary'),
          ], rwd('50%', '100%'), { gap: rwd('16px') }),
        ], { ...pad('16', '16', '16', '16'), direction: rwd('row', 'column'), gap: rwd('24px') }),
        sec([block('product_reviews')], pad('0', '16', '0', '16')),
        ...top('before_related_products'),
        sec([block('product_related')], pad('0', '16', '16', '16')),
        ...top('after_related_products'),
      ]
    case 'shop':
    case 'category':
      return [
        ...top('before_breadcrumbs'),
        sec([spaced(block('archive_breadcrumbs'))], pad('0', '16', '0', '16')),
        ...top('after_breadcrumbs'),
        sec([spaced(block('archive_title'))], pad('0', '16', '0', '16')),
        sec([
          col([...inside('before_filters'), block('archive_filters')], rwd('25%', '25%', '100%'), { gap: rwd('25px') }),
          col([
            block('archive_count'),
            // Sticky on phones only, below the header, on the page's colour (as the old Sort bar was).
            { ...block('archive_sort'), style: SORT_STYLE },
            ...inside('before_products_grid'),
            block('archive_products'),
            ...inside('after_products_grid'),
          ], rwd('75%', '75%', '100%'), { gap: rwd('16px') }),
        ], { ...pad('0', '16', '20', '16'), direction: rwd('row', 'row', 'column'), gap: rwd('20px') }),
        ...top('after_pagination'),
      ]
    case 'cart':
      return [
        sec([block('cart_title')], pad('16', '16', '0', '16')),
        ...top('before_cart'),
        ...top('before_cart_items'),
        sec([block('cart_items')], pad('0', '16', '0', '16')),
        ...top('after_cart_items'),
        ...top('before_cart_totals'),
        sec([block('cart_totals')], pad('16', '16', '16', '16')),
        ...top('after_cart_totals'),
        ...top('after_cart'),
      ]
    case 'checkout':
      return [
        sec([block('checkout_title')], pad('16', '16', '0', '16')),
        ...top('before_checkout'),
        sec([
          block('checkout_login'),
          {
            id: id('blk'), type: 'section', enabled: true,
            style: { width_mode: 'full', padding_preset: 'none', direction: rwd('row', 'row', 'column'), justify: rwd('space-between'), align_items: rwd('flex-start'), gap: rwd('16px') },
            blocks: [
              col([...inside('before_customer_details'), block('checkout_details'), ...inside('after_customer_details')], rwd('57%', '57%', '100%')),
              col([...inside('before_order_review'), block('checkout_summary'), ...inside('before_place_order'), block('checkout_place_order')], rwd('41%', '41%', '100%')),
            ],
          },
        ], { ...pad('16', '16', '16', '16'), gap: rwd('8px') }),
        ...top('after_checkout'),
      ]
    case 'account':
      // Visitors: sign in and sign up side by side; customers: the menu beside the parts (same as the store).
      return [
        sec([block('account_title')], pad('16', '16', '0', '16')),
        sec([
          col([block('login_form')], rwd('50%', '50%', '100%')),
          col([block('signup_form')], rwd('50%', '50%', '100%')),
        ], { ...pad('16', '16', '24', '16'), audience: 'guests', direction: rwd('row', 'row', 'column'), align_items: rwd('flex-start'), gap: rwd('24px') }),
        sec([
          col([block('account_menu')], rwd('25%', '30%', '100%')),
          col(types(['account_welcome', 'account_orders', 'account_details']), rwd('75%', '70%', '100%'), { gap: rwd('16px') }),
        ], { ...pad('16', '16', '24', '16'), audience: 'customers', direction: rwd('row', 'row', 'column'), align_items: rwd('flex-start'), gap: rwd('24px') }),
      ]
    case 'booking':
      // The booking, then the service's own message (hidden when it has none). Same as the store.
      return [sec([block('booking_details'), block('booking_message')], { ...pad('16', '16', '24', '16'), gap: rwd('16px') })]
    case 'thank_you':
      return [sec([block('thankyou_order')], pad('16', '16', '16', '16'))]
  }
  return []
}

/**
 * The sections a shop page shows: its layout for this item (`match`, see
 * layouts.js) or its default, as a template.
 */
export function shopSections(page, config, match = () => false) {
  if (!config || (typeof config === 'object' && !Object.keys(config).length)) return shopTemplateSections(page)
  const picked = pickSections(config, match)
  return config.template ? picked : shopTemplateSections(page, picked)
}

const GRID_MODES = ['numbers', 'button', 'scroll', 'none']

/**
 * The Products Grid's paging (Products Per Page, More Products) on a shop page's sections:
 * { perPage: 1–48 (6), mode: 'numbers' | 'button' | 'scroll' | 'none', lead }.
 * lead: places the first page gives to cards that aren't products (the Promo card: 1), so a page of
 * 9 is 8 products + the promo card, and the next pages are 9 products each.
 */
/** A link that opens this same page (a relative address; its query and #part don't count). */
export function linksHere(url, path) {
  const u = String(url || '').trim()
  if (!u.startsWith('/') || u.startsWith('//') || !path) return false
  const norm = (p) => {
    let x = p.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
    try { x = decodeURI(x) } catch { /* keep it as it is */ }
    return x.toLowerCase()
  }
  return norm(u) === norm(String(path))
}

/**
 * Products Grid → Promo card: on, with a title or text, and not linking to the page it's on (a card that
 * says "see all of X" on X's own page: it's left out there, and the page shows one more product instead).
 */
export function promoShown(d = {}, path = '') {
  if (!d.promo || d.promo === 'false' || !(d.promo_title || d.promo_text)) return false
  return !linksHere(d.promo_url, path)
}

export function archiveGrid(sections, path = '') {
  let found = null
  const walk = (nodes) => {
    for (const n of nodes || []) {
      if (found || !n || typeof n !== 'object') continue
      if (n.type === 'archive_products' && n.enabled !== false && n.enabled !== 'false') { found = n; return }
      if (Array.isArray(n.blocks)) walk(n.blocks)
    }
  }
  walk(sections)
  const d = found?.data || {}
  const n = parseInt(d.per_page, 10)
  const perPage = Number.isFinite(n) ? Math.max(1, Math.min(48, n)) : 6
  const promo = promoShown(d, path)
  return {
    perPage,
    mode: GRID_MODES.includes(d.pagination) ? d.pagination : 'numbers',
    lead: promo && perPage > 1 ? 1 : 0,
    query: gridQuery(d),
  }
}

/**
 * A Filters block on these sections that shows product attributes (Taste, Size…): the server then
 * loads the attribute list with the products, so the filters are in the first HTML (2026-11-20).
 */
/**
 * What the page's Filters block lists, so its numbers come with the page: { attributes, categories }
 * (categories: All products only; the block's "Categories" is on unless turned off).
 */
export function archiveFilterLists(sections, mode) {
  const out = { attributes: false, categories: false }
  const on = (v) => !!v && v !== 'false'
  const walk = (nodes) => {
    for (const n of nodes || []) {
      if (!n || typeof n !== 'object') continue
      if (n.type === 'archive_filters' && n.enabled !== false && n.enabled !== 'false') {
        if (on(n.data?.show_attributes)) out.attributes = true
        if (mode === 'shop' && n.data?.show_categories !== false && n.data?.show_categories !== 'false') out.categories = true
      }
      if (Array.isArray(n.blocks)) walk(n.blocks)
    }
  }
  walk(sections)
  return out
}

export function archiveWantsAttributes(sections) {
  let found = false
  const on = (v) => !!v && v !== 'false'
  const walk = (nodes) => {
    for (const n of nodes || []) {
      if (found || !n || typeof n !== 'object') continue
      if (n.type === 'archive_filters' && n.enabled !== false && n.enabled !== 'false' && on(n.data?.show_attributes)) { found = true; return }
      if (Array.isArray(n.blocks)) walk(n.blocks)
    }
  }
  walk(sections)
  return found
}

const idList = (v) => (Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0)

/**
 * The Products Grid's Query (Content → Query) as Store API parameters:
 * { params, replacesPage, active, key }. params go on every product list request (the store plugin's
 * Qwoo_Product_List_Rules reads the qq_* ones). replacesPage: Show isn't "This page's products", so a
 * category page doesn't add its own category. Show with nothing chosen yet counts as "This page's products".
 */
export function gridQuery(d = {}) {
  const params = {}
  const set = (name, ids) => { if (ids.length) params[name] = ids.join(',') }
  let replacesPage = false
  const src = d.query_source || 'current'
  const chosen = { products: ['qq_ids', d.query_product_ids], categories: ['qq_cats', d.query_category_ids], tags: ['qq_tags', d.query_tag_ids] }[src]
  if (chosen && idList(chosen[1]).length) {
    set(chosen[0], idList(chosen[1]))
    replacesPage = true
  } else if (src === 'on_sale' || src === 'featured') {
    params[src] = 'true'
    replacesPage = true
  }
  set('qq_not_ids', idList(d.exclude_product_ids))
  set('qq_not_cats', idList(d.exclude_category_ids))
  set('qq_not_tags', idList(d.exclude_tag_ids))
  const inStock = d.hide_out_of_stock === true || d.hide_out_of_stock === 'true'
  const key = JSON.stringify([params, inStock])
  return { params, inStock, replacesPage, active: replacesPage || inStock || Object.keys(params).length > 0, key }
}

/** The block's data value for this screen size's first value (responsive fields come as { desktop, … }). */
export const desktopOf = (v) => (v && typeof v === 'object' && 'desktop' in v ? v.desktop : v)
