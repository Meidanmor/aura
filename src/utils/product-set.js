import productsStore from 'src/stores/products.js'
import { fetchProductById } from 'src/api/woocommerce.js'
import { needsOwnPage } from 'src/utils/own-page.js'
import { zeroPriceButton } from 'src/utils/zero-price.js'
import { productPath } from 'src/utils/slug.js'

/**
 * The Product Set block: several products, each with its options already chosen by the owner, that go in the cart together.
 * An item: { product_ids: [id], options: '250 g, For filter', label, quantity }.
 */
const clean = (s) => { let v = String(s ?? ''); try { v = decodeURIComponent(v) } catch { /* not encoded */ } return v.trim().toLowerCase().replace(/\s+/g, ' ') }

/**
 * The combination the owner meant: `options` are the choices' names, separated by commas. The one that fits the most of
 * them wins; with nothing written (or a name that's gone) that is the product's first combination. What it is always shows
 * on the page, so the shopper sees what goes in the cart.
 */
export function pickVariation(product, options) {
  const wanted = String(options || '').split(',').map(clean).filter(Boolean)
  const termsOf = (name) => (product.attributes || []).find((a) => a.name === name)?.terms || []
  let best = null
  for (const v of product.variations || []) {
    let hits = 0
    const variation = []
    for (const a of v.attributes || []) {
      const terms = termsOf(a.name)
      const fits = (t) => wanted.includes(clean(t.name)) || wanted.includes(clean(t.slug))
      // "Any …": the owner's choice, else the first one.
      const term = a.value ? terms.find((t) => clean(t.slug) === clean(a.value) || clean(t.name) === clean(a.value)) : (terms.find(fits) || terms[0])
      const value = a.value || term?.slug || ''
      if (term ? fits(term) : wanted.includes(clean(value))) hits++
      variation.push(term && term.name !== value ? { attribute: a.name, value, label: term.name } : { attribute: a.name, value })
    }
    if (!best || hits > best.hits) best = { id: v.id, variation, hits }
  }
  return best && { id: best.id, variation: best.variation }
}

/** The set's rows with the store's own prices. Small on purpose: it travels inside the page. */
export async function loadSet(items, ssrContext = null) {
  const list = (Array.isArray(items) ? items : []).map((it) => ({ ...it, pid: Number(it?.product_ids?.[0]) || 0 })).filter((it) => it.pid)
  if (!list.length) return []
  const found = await productsStore.getFeaturedProducts([...new Set(list.map((it) => it.pid))], ssrContext)
  const byId = new Map((Array.isArray(found) ? found : []).map((p) => [Number(p.id), p]))
  const rows = await Promise.all(list.map(async (it) => {
    const p = byId.get(it.pid)
    if (!p) return null
    const choice = p.type === 'variable' ? pickVariation(p, it.options) : null
    const own = choice ? await fetchProductById(choice.id, ssrContext).catch(() => null) : p
    const pr = own?.prices
    const asks = (p.extensions?.qwoo_fields?.fields || []).some((f) => f?.required)
    const sells = !!pr && Number(pr.price) > 0 && own.is_in_stock !== false && own.is_purchasable !== false
      && !needsOwnPage(p) && !asks && !zeroPriceButton(p) && !['grouped', 'external'].includes(p.type) && (p.type !== 'variable' || !!choice)
    const photo = own?.images?.[0] || p.images?.[0]
    return {
      id: p.id, name: it.label || p.name, title: p.name, link: own?.permalink || p.permalink || '', limits: own?.add_to_cart ? { minimum: own.add_to_cart.minimum, maximum: own.add_to_cart.maximum, multiple_of: own.add_to_cart.multiple_of } : null,
      photo: photo ? { id: photo.id, src: photo.src, thumbnail: photo.thumbnail, alt: photo.alt || '' } : null, path: productPath(p), sells, out: own?.is_in_stock === false,
      qty: Math.min(20, Math.max(1, Math.round(Number(it.quantity)) || 1)),
      note: choice ? choice.variation.map((v) => v.label || v.value).join(' · ') : '',
      variationId: choice?.id || null, variation: choice?.variation || [],
      prices: pr ? { price: pr.price, regular_price: pr.regular_price, sale_price: pr.sale_price, currency_code: pr.currency_code, currency_symbol: pr.currency_symbol, currency_minor_unit: pr.currency_minor_unit, currency_decimal_separator: pr.currency_decimal_separator, currency_thousand_separator: pr.currency_thousand_separator, currency_prefix: pr.currency_prefix, currency_suffix: pr.currency_suffix } : null,
    }
  }))
  return rows.filter(Boolean)
}
