import { computed, ref } from 'vue'
import cart from 'src/stores/cart'
import { fetchWithToken } from 'src/composables/useApiFetch.js'
import { formatCurrency } from 'src/utils/formatters.js'
import { t } from 'src/i18n/index.js'
import { typedCoupons, dealRows as rowsOfDeals, codesDiscount as discountOfCodes, dealHints as hintsOfDeals, dealNotes as notesOfDeals } from 'src/utils/deals.js'

/**
 * The cart's totals, shipping choice and codes. `cartOf`: the cart to read (the cart and
 * checkout pages pass the Store builder preview's sample cart while it's on; see sample-cart.js).
 */
const memberNote = (rate) => {
    const v = (rate.meta_data || []).find(m => m.key === 'qwoo_member_price')?.value
    return v !== undefined && v !== '' ? ` · ${t('{price} for signed-in shoppers', { price: `⁦${formatCurrency(String(v))}⁩` })}` : ''
}

export function useCartSummary(cartOf = () => cart) {
    const couponCode = ref('')
    const couponError = ref(null)
    const selectedShippingRateId = ref(null)
    const loadingCoupon = ref(false)

    const displayCart = computed(() => {
        return {
            items: cartOf().state.items,
            items_count: String(cartOf().state.items_count),
            // The codes the shopper typed only: a deal (Qwoo_Deals) is a coupon in the Store API, but never a code here.
            coupons: typedCoupons(cartOf().state.coupons, cartOf().state.cart_array),
            shipping_rates: cartOf().state.cart_array?.shipping_rates || [],
            payment_methods: cartOf().state.cart_array?.payment_methods || ['cod'],
            billing_address:
                cartOf().state.cart_array?.billing_address ||
                cartOf().state.local_cart.billing_address ||
                {},
            shipping_address:
                cartOf().state.cart_array?.shipping_address ||
                cartOf().state.local_cart.shipping_address ||
                {},
            totals: cartOf().state.totals,
            // false: nothing in the cart ships (gift cards, digital products). Unknown (offline, sample): true.
            needs_shipping: cartOf().state.cart_array?.needs_shipping !== false,
            _offline: cartOf().state.offline,
            // Handy flag for the UI if you ever want to show a subtle
            // "estimated" indicator while waiting on server confirmation
            _local: !!cartOf().state.totals?._local
        }
    })

    const itemsCount = computed(() => displayCart.value?.items_count || '0')
    const cartItems = computed(() => displayCart.value?.items || [])

    const cartTotal = computed(() => {
        const total = displayCart.value?.totals?.total_price || '0'
        return total
    })
    const cartItemsTotal = computed(() => {
        const itemsTotal = displayCart.value?.totals?.total_items || '0'
        return itemsTotal
    })
    const cartTotalDiscount = computed(() => {
        const totalDiscount = displayCart.value?.totals?.total_discount || '0'
        return totalDiscount
    })

    const couponApplied = computed(() => displayCart.value?.coupons?.length > 0)

    // Deals: a totals row each, what the typed codes took off (the discount without the deals),
    // and the store's near-miss hints and notes. From the same answer of the store as the totals.
    const dealsCart = computed(() => cartOf().state.cart_array)
    const dealRows = computed(() => rowsOfDeals(dealsCart.value))
    const codesDiscount = computed(() => discountOfCodes(dealsCart.value, cartTotalDiscount.value))
    const dealHints = computed(() => hintsOfDeals(dealsCart.value))
    const dealNotes = computed(() => notesOfDeals(dealsCart.value))

    const shippingOptions = computed(() => {
        const rates = displayCart.value?.shipping_rates?.[0]?.shipping_rates || []
        return rates.map(rate => ({
            // Name and price each in its own direction island (2026-11-30): a name mixing English and
            // Hebrew pulled the price into the Hebrew run ("Standard delivery₪30 – משלוח עד הבית").
            // A discount for signed-in shoppers (the store's qwoo_member_pct): visitors see that price beside theirs.
            label: `⁨${String(rate.name || '').trim()}⁩ – ⁦${formatCurrency(rate.price)}⁩` + memberNote(rate),
            value: rate.rate_id,
            // Local pickup's address (Settings → Shipping in the dashboard).
            address: (rate.meta_data || []).find(m => m.key === 'qwoo_pickup_address')?.value || '',
            // "Pickup point (HFD)": the shopper picks a point (CheckoutShippingBlock).
            method: rate.method_id
        }))
    })
    // The rates that are local pickup (Settings → Shipping): they need no address.
    const pickupRateIds = computed(() => (displayCart.value?.shipping_rates?.[0]?.shipping_rates || [])
        .filter(rate => ['local_pickup', 'pickup_location'].includes(rate.method_id)).map(rate => rate.rate_id))

    const fetchShippingRates = async () => {
        if (!cartOf().state.cart_array) return

        const rates = cartOf().state.cart_array.shipping_rates?.[0]?.shipping_rates || []
        if (!rates.length) return

        const selectedRate = rates.find(r => r.selected) || rates[0]
        selectedShippingRateId.value = selectedRate.rate_id
    }

    const onShippingMethodChange = async (newRateId) => {
        // Delivery prices come from the store: offline the choice stays as it was.
        // The preview's sample cart only moves the choice.
        if (cartOf().sample || cartOf().isOffline()) return
        cartOf().state.loading.cart = true
        try {
            const res = await fetchWithToken('/wp-json/wc/store/v1/cart/select-shipping-rate', {
                method: 'POST',
                body: JSON.stringify({ package_id: 0, rate_id: newRateId })
            })

            if(res.ok){
                cartOf().applyCheckoutCart(await res.json())
            } else {
                await cartOf().fetchCart(true)
            }
        } catch (error) {
            console.error('Error updating shipping method:', error)
        } finally {
            cartOf().state.loading.cart = false
        }
    }

    const applyCoupon = async (coupon) => {
        if(!coupon) {
            couponError.value = t('Please type a coupon')
            return
        }
        if (cartOf().sample) return

        loadingCoupon.value = true
        couponError.value = null
        try {
            await cartOf().applyCoupon(coupon)
        } catch (err) {
            couponError.value = t(err.message || 'Failed to apply coupon')
        } finally {
            loadingCoupon.value = false
        }
    }

    const removeCoupon = async (coupon) => {
        if (cartOf().sample) return
        try {
            await cartOf().removeCoupon(coupon)
        } catch (err) {
            couponError.value = t(err.message || 'Failed to remove coupon')
        }
    }

    return {
        displayCart, itemsCount, cartItems, cartTotal, cartItemsTotal, cartTotalDiscount, couponApplied,
        dealRows, codesDiscount, dealHints, dealNotes,
        shippingOptions, pickupRateIds, selectedShippingRateId, couponCode, couponError,
        fetchShippingRates, onShippingMethodChange, applyCoupon, removeCoupon, loadingCoupon
    }
}