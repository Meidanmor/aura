/**
 * The signed-in customer's details beyond their name and email (the store's /qwoo/v1/me/details): phone, city, number
 * of paid orders, when the account was made. Asked for once per account, only on a page with a block that shows one of
 * them, and kept in memory only (the name and email are also in this browser's `user_session`; a phone never is).
 */
import { reactive } from 'vue'
import { fetchWithToken } from 'src/composables/useApiFetch.js'

const state = reactive({ forUser: 0, data: null })
let asking = 0

export async function loadCustomerDetails(userId) {
  if (typeof window === 'undefined' || !userId || state.forUser === userId || asking === userId) return
  asking = userId
  state.data = null
  try {
    const res = await fetchWithToken('/wp-json/qwoo/v1/me/details', { cache: 'no-store' })
    // Signed out, or someone else signed in, while it was on its way: not theirs.
    if (asking !== userId) return
    // An older store plugin has no such address: the blocks stay empty.
    if (res.ok) state.data = await res.json()
    if (res.ok || res.status === 404) state.forUser = userId
  } catch { /* no connection: asked again by the next block */ } finally {
    if (asking === userId) asking = 0
  }
}

export function forgetCustomerDetails() {
  asking = 0
  state.forUser = 0
  state.data = null
}

/** The details of this customer only. */
export const customerDetails = (userId) => (userId && state.forUser === userId ? state.data : null)
