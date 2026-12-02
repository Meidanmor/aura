/** Openly Bookings has no WooCommerce: replaces src/api/woocommerce.js in the bookings build. */
export const fetchAPI = async () => null

export async function fetchProductById() {
  throw new Error('Product not found')
}
