/**
 * Openly Bookings has no cart (no products, no WooCommerce): this replaces src/stores/cart.js in the
 * bookings build, so shared code that reads the cart (App.vue's offline banner, a Button block) still
 * works and nothing calls a store backend. Paid bookings go to the platform's payment page instead
 * (phase 3, plans/bookings-plan.md).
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
  offline: typeof window !== 'undefined' ? !navigator.onLine : false,
  drawerOpen: false,
  hasCartDrawer: false,
  synced: true,
  rejected_items: [],
})

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { state.offline = false })
  window.addEventListener('offline', () => { state.offline = true })
}

const none = async () => null
const nothing = () => false

export default {
  state,
  hasItems: computed(() => false),
  fetchCartOnce: none,
  fetchCart: none,
  notifyUser: () => {},
  add: none,
  increase: none,
  decrease: none,
  remove: none,
  resetCartIdentity: () => {},
  applyCheckoutCart: () => {},
  snapshotLocalCart: () => [],
  restoreLocalCart: nothing,
  applyCoupon: none,
  isOffline: () => state.offline,
  removeCoupon: none,
  addGiftCard: none,
  // A paid booking never comes here in the bookings app (BookingBlock: product_id is always 0).
  addBooking: async () => { throw new Error('No cart in Openly Bookings') },
  removeGiftCard: none,
  placeOrder: none,
  syncLocalCartWithServer: none,
  mergeLocalCartWithServer: none,
  loadLocalCart: () => {},
  needsSync: () => false,
  signatureFor: (productId) => `${productId}::`,
}
