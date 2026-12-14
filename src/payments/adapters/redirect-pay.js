// PayPlus (Israeli stores) and PayPal (every store): the store answers the order with the provider's
// page (payment_result.redirect_url) and checkout sends the shopper there. The store checks the
// payment itself when the shopper comes back (src/payments/grow-return.js).

const HOSTS = {
    payplus: /(^|\.)payplus\.co\.il$/,
    openly_paypal: /(^|\.)paypal\.com$/,
}

function redirectAdapter(id, label) {
    return {
        id,
        label,
        component: null,
        redirects: true,
        async getPaymentData() {
            return []
        },
        async handlePaymentResult(response) {
            const url = response?.payment_result?.redirect_url || ''
            let ok = false
            try {
                const u = new URL(url)
                ok = u.protocol === 'https:' && HOSTS[id].test(u.hostname)
            } catch { ok = false }
            if (!ok) throw new Error("The payment page couldn't be opened. Please try again or choose another payment method.")
            return { redirect: url }
        },
    }
}

export default [
    redirectAdapter('payplus', 'Credit card, Bit and more'),
    redirectAdapter('openly_paypal', 'PayPal'),
]
