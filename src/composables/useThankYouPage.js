/**
 * The thank-you page (/thank-you?orderId=…&order_key=…&billing_email=…, Store builder → Shop pages →
 * Thank-you page): the order that was just placed. ThankYouPage.vue makes one and provides it
 * ('thankYouPage'); the Order Details block draws it.
 *
 * What it does is what the page did before it was built from blocks: the order through the Store API
 * (its address values encoded), Grow's payment check, bank transfer details, the amounts in the right
 * unit, the owner's purchase event (once per order), and a plain "we couldn't show it" when the order
 * can't be read. In the Store builder's preview there's no order: `showSample()` makes one up.
 */
import { computed, reactive } from 'vue'
import { fetchWithToken } from 'src/composables/useApiFetch.js'
import { formatCurrency } from 'src/utils/formatters.js'
import { loadPaymentConfig, paymentConfig } from 'src/payments/config'
import { takeGrowPayment, waitForGrowPayment, paysElsewhere } from 'src/payments/grow-return'
import { ecommerceOf, eventItem, trackPurchaseOnce } from 'src/utils/custom-code.js'
import { t } from 'src/i18n/index.js'
import { storeMoney } from 'src/utils/store-money.js'

export function useThankYouPage() {
  // order: the Store API's order | failed: it couldn't be read | grow: '' | 'checking' | 'paid' | 'waiting'
  const s = reactive({ order: null, failed: false, grow: '', pm: '', sample: false })

  // Bank details for orders paid by transfer (the owner's details from the store).
  const bank = computed(() => (s.order && s.pm === 'bacs' ? paymentConfig.value?.methods?.bacs || null : null))

  // WooCommerce's order answer gives line items in the store's decimals but the order totals always
  // with 2 (a ₪380 order on a 0-decimal store came out as ₪38,000). The items tell which one the
  // totals use, so this keeps working if WooCommerce fixes it.
  const storeUnit = computed(() => parseInt(s.order?.totals?.currency_minor_unit, 10) || 0)
  const totalsUnit = computed(() => {
    const items = s.order?.items || []
    const sum = items.reduce((n, it) => n + (parseInt(it.totals?.line_subtotal, 10) || 0), 0)
    const sub = parseInt(s.order?.totals?.subtotal, 10) || 0
    if (sum > 0 && sub > 0) {
      const extra = Math.round(Math.log10(sub / sum))
      if (extra >= -4 && extra <= 4) return Math.max(0, storeUnit.value + extra)
    }
    return storeUnit.value
  })

  function money(amount, minorUnit) {
    const tot = s.order?.totals || {}
    return formatCurrency(amount, {
      minorUnit,
      prefix: tot.currency_prefix,
      suffix: tot.currency_suffix,
      decimalSeparator: tot.currency_decimal_separator,
    })
  }

  function trackPurchase(data) {
    if (!data?.id) return
    const items = (data.items || []).map((item) => eventItem(item, item.quantity, storeUnit.value))
    const total = Number(data.totals?.total_price) / 10 ** totalsUnit.value
    trackPurchaseOnce(data.id, {
      ...ecommerceOf(items, data.totals?.currency_code, Number.isFinite(total) ? total : undefined),
      tax: Number(data.totals?.total_tax || 0) / 10 ** totalsUnit.value,
      shipping: Number(data.totals?.total_shipping || 0) / 10 ** totalsUnit.value,
    })
  }

  async function load(query) {
    loadPaymentConfig()
    s.pm = String(query.pm || '')
    const orderID = query.orderId
    const email = query.billing_email
    const orderKey = query.order_key

    // Back from Grow's payment page: the store asks Grow, which can take a few seconds.
    let paidLater = null
    if (paysElsewhere(query.pm) && orderID && orderKey) {
      s.grow = 'checking'
      paidLater = waitForGrowPayment(orderID, orderKey, { pm: String(query.pm) }).then((paid) => {
        s.grow = paid ? 'paid' : 'waiting'
        // Paid: no cart to put back. Not confirmed: checkout still can (it asks the store first, then puts the cart back).
        if (paid) takeGrowPayment()
        return paid
      })
    }

    try {
      const res = await fetchWithToken(
        `/wp-json/wc/store/v1/order/${encodeURIComponent(orderID || '')}?key=${encodeURIComponent(orderKey || '')}&billing_email=${encodeURIComponent(email || '')}`,
        { credentials: 'include' },
      )
      if (!res.ok) throw new Error(`Failed to fetch order: ${res.status}`)
      const data = await res.json()
      s.order = data
      // An order went through: the notifications ask may show now (useNotificationSoftAsk.js, "thanks").
      window.__QWOO_ORDER_DONE__ = true
      window.dispatchEvent(new Event('qwoo:order_done'))
      // The owner's trackers: the purchase, once per order (a card payment once it's confirmed).
      if (!paidLater || await paidLater) trackPurchase(data)
    } catch (err) {
      console.error(err)
      s.failed = true
    }
  }

  /** The Store builder's preview: a made-up order in the store's look (no tracking, nothing loaded). */
  function showSample() {
    s.sample = true
    s.failed = false
    s.grow = ''
    // The store's own currency when this browser saw it before; else plain numbers.
    const m = storeMoney() || {}
    const unit = parseInt(m.currency_minor_unit, 10) || 0
    const price = (n) => String(n * 10 ** unit)
    s.order = {
      id: 1052,
      sample: true,
      billing_address: { first_name: t('Dana'), email: 'dana@example.com' },
      totals: { subtotal: price(240), total_items: price(240), total_shipping: price(30), total_price: price(270), total_tax: '0', currency_minor_unit: unit, currency_prefix: m.currency_prefix || '', currency_suffix: m.currency_suffix || '', currency_decimal_separator: m.currency_decimal_separator || '.', currency_code: m.currency_code || '' },
      items: [
        { id: 1, name: t('Sample product'), quantity: 2, images: [], totals: { line_total: price(160), line_subtotal: price(160) } },
        { id: 2, name: t('Another product'), quantity: 1, images: [], totals: { line_total: price(80), line_subtotal: price(80) } },
      ],
      extensions: {},
    }
  }

  return { s, bank, storeUnit, totalsUnit, money, load, showSample }
}
