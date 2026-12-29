/** A website has no WooCommerce: replaces src/api/woocommerce.js. */
export const fetchAPI = async () => null

export async function fetchProductById() {
  throw new Error('Product not found')
}
