/**
 * A website has no cart: replaces src/stores/cart.js, so shared code that asks the cart (a Button block, the
 * layout, the booking form) still works and nothing is asked from the backend.
 */
import { computed, reactive } from 'vue'

const state = reactive({
  cart_array: null,
  local_cart: { items: [] },
  items: [],
  items_count: 0,
  totals: {},
  coupons: [],
  loading: { cart: false, quickbuy: false },
  error: null,
  offline: false,
  drawerOpen: false,
  hasCartDrawer: false,
  synced: true,
  rejected_items: [],
})

const none = async () => null

export default {
  state,
  hasItems: computed(() => false),
  fetchCartOnce: none,
  fetchCart: none,
  add: none,
  // Paid bookings need a store: a website's bookings are free or paid at the business.
  addBooking: async () => { throw new Error('No cart on a website') },
  resetCartIdentity: () => {},
  isOffline: () => false,
}
