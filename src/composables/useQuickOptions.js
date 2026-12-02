import { reactive } from 'vue'

/**
 * "Choose options" from a product card: the product whose options are being chosen
 * (QuickOptions.vue, once in the layout, draws the sheet / window). Browser only.
 */
export const quickOptions = reactive({ product: null })

/**
 * Products the sheet handles: ones sold in variations (sizes, colours…), and simple products that
 * ask the shopper something (Qwoo_Product_Fields). Gift cards, services and grouped products open their page.
 */
export function canQuickChoose(product) {
  if (!product || product.extensions?.qwoo_giftcard?.amounts || product.extensions?.qwoo_booking?.service_id) return false
  if (product.type === 'simple' && Array.isArray(product.extensions?.qwoo_fields?.fields) && product.extensions.qwoo_fields.fields.length) return true
  return product.type === 'variable'
    && Array.isArray(product.variations) && product.variations.length > 0
    && Array.isArray(product.attributes)
}

export function openQuickOptions(product) {
  quickOptions.product = product
}

export function closeQuickOptions() {
  quickOptions.product = null
}
