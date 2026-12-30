/**
 * Deals (the store's Qwoo_Deals): discounts that apply by themselves. In the Store API each
 * applied deal is a coupon named "qwoo-deal-<id>", so it sits in the cart's `coupons` and inside
 * `totals.total_discount`. A deal is never shown as a code the shopper typed, and can't be removed:
 * these helpers split the two. The cart's `extensions.qwoo_deals` has the deals' labels and amounts.
 */
import { formatCurrency, signed } from 'src/utils/formatters.js'
import { t } from 'src/i18n/index.js'

export const DEAL_PREFIX = 'qwoo-deal-'

/** The store's cart extension, or {} (the Store API sends [] for an empty one). */
export function cartDeals(cartArray) {
  const ext = cartArray?.extensions?.qwoo_deals
  return ext && !Array.isArray(ext) ? ext : {}
}

export function isDealCode(code, cartArray = null) {
  const prefix = cartDeals(cartArray).prefix || DEAL_PREFIX
  return String(code || '').toLowerCase().startsWith(prefix)
}

/** The codes the shopper typed: the cart's coupons without the deals. */
export function typedCoupons(coupons, cartArray = null) {
  return (Array.isArray(coupons) ? coupons : []).filter((c) => !isDealCode(c?.code, cartArray))
}

/**
 * A totals row per applied deal: { key, label, amount } with amount ready to show ("−₪40.00"),
 * or "Free shipping" for a free-shipping deal. Amounts are shown like the cart's own discount
 * total (the Store API's numbers as they come).
 */
export function dealRows(cartArray) {
  const applied = cartDeals(cartArray).applied
  if (!Array.isArray(applied)) return []
  const out = []
  for (const d of applied) {
    const label = String(d?.label || '').trim() || t('Deal')
    if (d?.shipping) out.push({ key: `deal-${d.id}`, label, amount: t('Free shipping'), shipping: true })
    else if (Number(d?.amount) > 0) out.push({ key: `deal-${d.id}`, label, amount: signed(`−${formatCurrency(String(d.amount))}`), shipping: false })
    // A gift deal takes its gift's price off: with nothing taken off (yet) there is no row.
  }
  return out
}

/** What the typed codes took off: the cart's discount without the deals' part (minor units, as a string). */
export function codesDiscount(cartArray, totalDiscount) {
  const all = Number(totalDiscount) || 0
  const deals = Number(cartDeals(cartArray).total) || 0
  return String(Math.max(0, all - deals))
}

/** Near-miss hints ("Add 1 more to get: 1+1") and notes, as the store wrote them. */
export function dealHints(cartArray) {
  const hints = cartDeals(cartArray).hints
  return (Array.isArray(hints) ? hints : []).map((h) => ({ id: h?.id, text: String(h?.text || '').trim() })).filter((h) => h.text)
}
export function dealNotes(cartArray) {
  const notes = cartDeals(cartArray).notes
  return (Array.isArray(notes) ? notes : []).map((n) => String(n || '').trim()).filter(Boolean)
}

/** A cart line's deals: { labels: [..], gift } (local line `deal`, or the store's extension). */
export function lineDeal(item) {
  const ext = item?.extensions?.qwoo_deals
  const d = item?.deal || (ext && !Array.isArray(ext) ? ext : null)
  if (!d) return null
  const labels = [...new Set((Array.isArray(d.deals) ? d.deals : []).map((x) => String(x?.label || '').trim()).filter(Boolean))]
  return labels.length || d.gift ? { labels, gift: !!d.gift } : null
}

/** A product's deal badge text ("1+1 on shirts"), or ''. */
export function dealBadge(product) {
  const ext = product?.extensions?.qwoo_deals
  return ext && !Array.isArray(ext) ? String(ext.badge || '').trim() : ''
}

/**
 * An order's deals (thank-you page): rows { key, label, amount } from the order's top-level
 * `qwoo_deals` (amount in minor units, tax included). `money(amount)` formats in the order's currency.
 */
export function orderDealRows(order, money) {
  const list = Array.isArray(order?.qwoo_deals) ? order.qwoo_deals : []
  return list.map((d, i) => ({
    key: d?.code || `deal-${i}`,
    label: String(d?.label || '').trim() || t('Deal'),
    amount: d?.shipping ? t('Free shipping') : (Number(d?.amount) > 0 ? signed(`−${money(d.amount)}`) : ''),
    shipping: !!d?.shipping,
  }))
}
