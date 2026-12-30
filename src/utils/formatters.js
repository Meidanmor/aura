// src/utils/formatters.js
import cart from 'src/stores/cart'
import { currentLocale } from 'src/i18n/index.js'
import { hasMoney, rememberMoney, storeMoney } from 'src/utils/store-money.js'

const escHtml = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/**
 * An amount with a sign in front ("−250 ₪"). Amounts follow the page's direction, never dir="ltr": forced left to right, a Hebrew
 * page put the currency before the number, unlike every other price (owner, 2026-12-30). The invisible mark keeps the minus on the
 * number's left there too.
 */
export const signed = (text) => (/^[−+-]/.test(String(text ?? '')) ? `\u200e${text}` : text)

/**
 * An amount in the store's smallest unit, written the way the store writes prices
 * (`prices` = a Store API product's prices: separators, prefix, suffix). No locale
 * formatting: the server and the browser must match. Returns escaped HTML, '' when
 * the amount isn't a number.
 */
/** Spaces in a currency sign's prefix / suffix as no-break spaces: the price never splits over two lines. */
const keepTogether = (text) => String(text).replace(/ /g, '\u00a0')

export function formatStoreAmount(prices, minor) {
  rememberMoney(prices)
  const unit = Number(prices?.currency_minor_unit) || 0
  const n = Number(minor) / 10 ** unit
  if (minor === '' || minor == null || !Number.isFinite(n)) return ''
  // A whole amount shows no decimals ("₪64", not "₪64.00"); "₪64.50" stays (owner, 2026-11-30).
  const [whole, frac] = n.toFixed(Number.isInteger(n) ? 0 : unit).split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, prices.currency_thousand_separator ?? ',')
  const num = frac ? `${grouped}${prices.currency_decimal_separator ?? '.'}${frac}` : grouped
  // A no-break space between the number and the sign ("95 ₪" broke into "95" / "₪" under a long name, 2026-11-29).
  return escHtml(`${keepTogether(prices.currency_prefix ?? '')}${num}${keepTogether(prices.currency_suffix ?? '')}`)
}

export function formatCurrency(amountStr, {
  minorUnit,
  // decimalSeparator may be passed; the number is written in the store language (toLocaleString).
  prefix,
  suffix
} = {}) {
  // The cart's own currency; until the cart has one, the store's currency seen in any price
  // (src/utils/store-money.js); only then a guess.
  const cartTotals = cart.state.cart_array?.totals
  if (hasMoney(cartTotals)) rememberMoney(cartTotals)
  const totals = hasMoney(cartTotals) ? cartTotals : (storeMoney() || cartTotals)

  const resolvedMinorUnit = minorUnit ?? totals?.currency_minor_unit ?? 2
  const resolvedPrefix = prefix ?? totals?.currency_prefix ?? '$'
  const resolvedSuffix = suffix ?? totals?.currency_suffix ?? ''

  const amount = parseInt(amountStr, 10);
  if (isNaN(amount)) {
    return `${keepTogether(resolvedPrefix)}0${keepTogether(resolvedSuffix)}`;
  }

  const factor = Math.pow(10, resolvedMinorUnit);
  const number = amount / factor;
  // A whole amount shows no decimals ("₪64", not "₪64.00"); "₪64.50" stays (owner, 2026-11-30).
  const digits = Number.isInteger(number) ? 0 : resolvedMinorUnit;
  // The store's language, the same on the server and in the browser.
  return `${keepTogether(resolvedPrefix)}${number.toLocaleString(currentLocale(), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })}${keepTogether(resolvedSuffix)}`;
}