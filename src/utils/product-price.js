// src/utils/product-price.js
import { formatStoreAmount } from 'src/utils/formatters.js'
import { sanitizePriceHtml } from 'src/utils/sanitizeHtml.js'
import { t } from 'src/i18n/index.js'
import { periodShort, sharedPlan } from 'src/utils/subscription.js'

/**
 * A product's (or a chosen variation's) price as HTML, built from the Store API's
 * numbers (`prices`) in the store's own format (formatStoreAmount). Never the store's
 * ready-made `price_html`: it carries hidden English text ("Price range: ₪159 through
 * ₪199") and the backend's markup, which showed on the storefront (owner, 2026-11-24).
 *
 * mode: 'range' (lowest – highest for products with options), 'lowest', or 'from'
 * ("From ₪159"). On sale: the old price struck through, then the price.
 * amountClass: a class for each amount (product cards style theirs).
 * Returns escaped HTML, or '' when there's no price.
 */
export function productPriceHtml(item, opts = {}) {
  const html = priceOnly(item, opts)
  // Sold as a subscription (Qwoo_Subscriptions): "₪99 a month".
  const plan = item?.extensions?.qwoo_sub?.plan || sharedPlan(item)
  return html && plan ? `${html} <span class="price-period">${periodShort(plan)}</span>` : html
}

function priceOnly(item, { mode = 'range', amountClass = '' } = {}) {
  const p = item?.prices
  if (!p || p.price === undefined || p.price === null || p.price === '') return storeText(item)
  // No price or 0 with the store's 'Products with no price' rule (extensions.qwoo.zero_price): the owner's text
  // ('מחיר לפי כמות'), which the store puts in price_html, never '₪0' (2026-12-14, ByLee).
  if (item?.extensions?.qwoo?.zero_price && !Number(p.price) && !(p.price_range && Number(p.price_range.max_amount))) {
    const own = storeText(item)
    if (own) return own
  }
  const wrap = (html) => (html && amountClass ? `<span class="${amountClass}">${html}</span>` : html)
  const amount = (minor) => wrap(formatStoreAmount(p, minor))
  const range = p.price_range
  if (range && range.min_amount !== range.max_amount) {
    const low = amount(range.min_amount)
    const high = amount(range.max_amount)
    if (!low || !high) return storeText(item)
    if (mode === 'lowest') return low
    if (mode === 'from') return t('From {price}', { price: low })
    return `${low} – ${high}`
  }
  const now = amount(p.price)
  if (!now) return storeText(item)
  const onSale = Number(p.regular_price) > Number(p.price) && formatStoreAmount(p, p.regular_price)
  // Screen readers hear which price is which (the store's hidden English text did that before).
  const sr = (text) => `<span class="screen-reader-text">${text}</span>`
  // .price-sale (app.css): a row with a gap (--old-gap) and the old price before or after (--old-order); 2026-12-14,
  // ByLee: in Hebrew the numbers reordered the two prices and a space + margin made a gap nobody could change.
  return onSale ? `<span class="price-sale"><del>${sr(t('Old price:'))}${amount(p.regular_price)}</del><ins>${sr(t('Price now:'))}${now}</ins></span>` : now
}

// Only when the numbers are missing (older answers): the store's text without its hidden part.
function storeText(item) {
  const html = String(item?.price_html || '').replace(/<span class="screen-reader-text">[\s\S]*?<\/span>/g, '')
  return sanitizePriceHtml(html)
}
