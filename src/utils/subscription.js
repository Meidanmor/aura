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
  if (!ext) return null
  if (ext.plan) return ext.plan
  if (ext.every) return ext // a cart line: the plan itself
  if (variationId && ext.variations) return ext.variations[String(variationId)] || null
  return null
}

/** Every variation of a product with options is a subscription on the same period: its period. */
export function sharedPlan(item) {
  const vars = item?.extensions?.qwoo_sub?.variations
  const list = vars ? Object.values(vars) : []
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

/** The checkout's agreement line for one subscription line. */
export function consentLine(plan, prices, minor) {
  const amount = money(prices, minor ?? plan.price)
  const payments = Number(plan.payments) || 0
  if (payments > 0) return t('I agree to pay {amount} {period}, {n} payments in all.', { amount, period: periodLong(plan), n: payments })
  return plan.cancel !== false
    ? t('I agree to pay {amount} {period} until I cancel. I can cancel any time in my account.', { amount, period: periodLong(plan) })
    : t('I agree to pay {amount} {period} until the subscription is cancelled.', { amount, period: periodLong(plan) })
}
