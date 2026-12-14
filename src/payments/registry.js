import stripe from './adapters/stripe'
import cod from './adapters/cod'
import bacs from './adapters/bacs'
import grow from './adapters/grow'
import cardcom from './adapters/cardcom'
import redirectPay from './adapters/redirect-pay'

const adapters = [stripe, cod, bacs, ...grow, ...cardcom, ...redirectPay]

export function getAdapter(id) {
    return adapters.find(a => a.id === id) || null
}

// Only show UI for methods WooCommerce actually returns for this cart
export function getAvailableAdapters(availableIds = []) {
    return adapters.filter(a => availableIds.includes(a.id))
}