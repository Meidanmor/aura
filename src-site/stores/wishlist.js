/** A website has no wishlist: replaces src/stores/wishlist.js. */
import { reactive } from 'vue'

const none = async () => {}

export default {
  state: reactive({ items: [], loading: new Set(), error: null, offline: false }),
  isLoading: () => false,
  fetchWishlistItems: none,
  toggleWishlistItem: none,
  mergeGuestWishlistOnLogin: none,
  clearWishlist: () => {},
}
