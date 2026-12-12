// src/utils/subscription.js
import { t } from 'src/i18n/index.js'
import { formatStoreAmount } from 'src/utils/formatters.js'

/**
 * Products sold as a subscription (the store's Qwoo_Subscriptions, Store API extension `qwoo_sub`).
 * A product (or a variation, fetched on its own) carries `extensions.qwoo_sub.plan`; a product with options
 * carries `extensions.qwoo_sub.variations[<id>]`. Cart lines carry the plan + `next_text` (first charge date).
 * Plan amounts are in the store's smallest unit, like the Store API's prices.
 *
 * plan: { every, unit: day|week|month|year, payments (0 = until cancelled), trial_days, signup_fee, price, cancel }
 */
export function subPlan(item, variationId = 0) {
  const ext = item?.extensions?.qwoo_sub
  // Not a subscription: PHP's empty array arrives as [] (and [].every is the array method, not a period).
  if (!ext || Array.isArray(ext) || typeof ext !== 'object') return null
  if (ext.plan) return ext.plan
  if (Number(ext.every) > 0 && ext.unit) return ext // a cart line: the plan itself
  if (variationId && ext.variations) return ext.variations[String(variationId)] || null
  return null
}

/** Every variation of a product with options is a subscription on the same period: its period. */
export function sharedPlan(item) {
  const vars = item?.extensions?.qwoo_sub?.variations
  const list = vars && typeof vars === 'object' ? Object.values(vars) : []
  if (!list.length) return null
  const first = list[0]
  return list.every((p) => p.every === first.every && p.unit === first.unit) ? first : null
}

const UNITS = {
  day: ['a day', 'every {n} days'],
  week: ['a week', 'every {n} weeks'],
  month: ['a month', 'every {n} months'],
  year: ['a year', 'every {n} years'],
}
const LONG = {
  day: ['every day', 'every {n} days'],
  week: ['every week', 'every {n} weeks'],
  month: ['every month', 'every {n} months'],
  year: ['every year', 'every {n} years'],
}

/** "a month", "every 3 months": goes right after the price ("₪99 a month"). */
export function periodShort(plan) {
  const u = UNITS[plan?.unit] || UNITS.month
  const n = Number(plan?.every) || 1
  return n === 1 ? t(u[0]) : t(u[1], { n })
}
/** "every month", "every 3 months": inside a sentence. */
export function periodLong(plan) {
  const u = LONG[plan?.unit] || LONG.month
  const n = Number(plan?.every) || 1
  return n === 1 ? t(u[0]) : t(u[1], { n })
}

const money = (prices, minor) => formatStoreAmount(prices || {}, minor).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')

/**
 * The line under the price: "7 days free trial, then ₪99 every month. Cancel any time."
 * prices: a Store API prices object (for the currency); minor: the price of each charge.
 */
export function planLine(plan, prices, minor) {
  if (!plan) return ''
  const amount = money(prices, minor ?? plan.price)
  const trial = Number(plan.trial_days) || 0
  const fee = Number(plan.signup_fee) || 0
  const payments = Number(plan.payments) || 0
  let s = trial > 0
    ? t('{n} days free trial, then {amount} {period}', { n: trial, amount, period: periodLong(plan) })
    : t('{amount} {period}', { amount, period: periodLong(plan) })
  if (payments > 0) s += t(', {n} payments in all', { n: payments })
  if (fee > 0) s += t(', plus a {fee} sign-up fee', { fee: money(prices, plan.signup_fee) })
  s += '.'
  if (plan.cancel !== false && payments === 0) s += ' ' + t('Cancel any time.')
  return s
}

/**
 * The checkout's agreement line for one subscription line, shown above Place order (wording from the Legal chat,
 * 2026-12-12; gender-free in Hebrew). Parts in order, leaving out what doesn't apply: the start (with or without a
 * free trial; "N payments" says how many and the last date), the sign-up fee, saved card or payment link (by the
 * payment method chosen now), and how to cancel. The cart line carries next_text (first charge / trial end),
 * last_text (last of N payments), contact (the store's email when shoppers can't cancel themselves), refund
 * (Israel, yearly: the unused part is refunded) and auto_methods (methods that charge each renewal by themselves).
 */
export function consentLine(plan, prices, minor, method = '') {
  const amount = money(prices, minor ?? plan.price)
  const period = periodShort(plan)
  const trial = Number(plan.trial_days) || 0
  const payments = Number(plan.payments) || 0
  const fee = Number(plan.signup_fee) || 0
  const parts = []
  if (trial > 0) {
    parts.push(payments > 0
      ? t('By placing this order, you start a free trial until {trial_end}. Then you\'ll pay {amount} {period}, from {trial_end}, {n} payments in all (the last on {last_date}).', { trial_end: plan.next_text, amount, period, n: payments, last_date: plan.last_text })
      : t('By placing this order, you start a free trial until {trial_end}. Then you\'ll pay {amount} {period}, from {trial_end}, until you cancel.', { trial_end: plan.next_text, amount, period }))
  } else {
    parts.push(payments > 0
      ? t('By placing this order, you agree to pay {amount} today and then {amount} {period}, {n} payments in all (the last on {last_date}).', { amount, period, n: payments, last_date: plan.last_text })
      : t('By placing this order, you agree to pay {amount} today and then {amount} {period} until you cancel.', { amount, period }))
  }
  if (fee > 0) parts.push(t('Plus a one-time sign-up fee of {fee} today.', { fee: money(prices, plan.signup_fee) }))
  parts.push((plan.auto_methods || []).includes(method)
    ? t('Your card is saved with the store\'s payment provider and charged on each renewal.')
    : t('Before each payment you\'ll get an email with a payment link.'))
  if (plan.cancel !== false || payments === 0) {
    parts.push(plan.refund
      ? t('You can cancel any time in My account → Subscriptions. Payments stop and the unused part is refunded.')
      : t('You can cancel any time in My account → Subscriptions. Payments stop, and time you already paid for stays open until it ends.'))
  } else if (plan.contact) {
    parts.push(t('To cancel, contact us at {email}.', { email: plan.contact }))
  }
  return parts.join(' ')
}
