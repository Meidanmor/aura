/**
 * Products that are only added to the cart from their own page: a gift card (its amount and who
 * it's for, GiftCardForm.vue) and a service shown as a product (a time is chosen, BookingBlock.vue).
 * Every other "Add to cart" opens that page instead (owner, 2026-12-31: a gift card went in without
 * its details from the floating button).
 */
export const needsOwnPage = (product) => !!(product?.extensions?.qwoo_giftcard?.amounts || product?.extensions?.qwoo_booking?.service_id)
