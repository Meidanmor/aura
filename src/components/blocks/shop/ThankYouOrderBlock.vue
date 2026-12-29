<template>
  <div v-if="ty" class="container ty-order" :class="[bodyText.class, { 'ty-order--plain': d.boxed === false }]" :style="bodyText.style">
    <!-- Grow: waiting for the store to confirm the payment with Grow -->
    <div v-if="ready && s.grow === 'checking'" class="text-center q-my-xl">
      <q-spinner color="secondary" size="lg"/>
      <div class="q-mt-md">{{ t('Confirming your payment…') }}</div>
    </div>

    <div v-else-if="ready && order" class="q-gutter-md">
      <div class="text-h4 text-center ty-order__title" :class="titleText.class" :style="titleText.style">{{ title }}</div>
      <q-banner v-if="s.grow === 'waiting'" class="bg-amber-1 text-black rounded-borders">
        {{ t("We haven't received the payment confirmation yet. If you paid, you'll get an email once it arrives. If not, your order waits for payment.") }}
        <template v-slot:action><q-btn flat no-caps to="/checkout" :label="t('Back to payment')" /></template>
      </q-banner>
      <!-- "Your order is being processed" is only true once it's paid. -->
      <div v-if="d.show_greeting !== false && s.grow !== 'waiting'" class="text-subtitle1 text-center ty-order__greeting">
        <template v-if="d.greeting">{{ ownGreeting }}</template>
        <template v-else>
          {{ t('Hey {first_name}. Your order is being processed and will get to you soon! Please check your email inbox at', { first_name: order.billing_address?.first_name || '' }) }} <strong>{{ order.billing_address?.email }}</strong> {{ t('for more details.') }}
        </template>
      </div>
      <!-- Add the store to the home screen (dashboard → Notifications → Settings → Home screen). -->
      <InstallAsk v-if="!s.sample" place="thanks" />

      <q-card v-if="bank" class="q-pa-md ty-order__box">
        <q-card-section>
          <div class="text-h6">{{ t('Pay by bank transfer') }}</div>
          <q-separator class="q-my-sm"/>
          <p>{{ t('Your order ships once the transfer arrives. Please use order number') }} <strong>{{ order.id }}</strong> {{ t('as the payment reference.') }}</p>
          <p v-if="bank.instructions" style="white-space: pre-line">{{ bank.instructions }}</p>
          <div v-for="(a, i) in bank.accounts || []" :key="i" class="q-mb-sm">
            <div v-if="a.account_name"><strong>{{ t('Account name:') }}</strong> {{ a.account_name }}</div>
            <div v-if="a.bank_name"><strong>{{ t('Bank:') }}</strong> {{ a.bank_name }}</div>
            <div v-if="a.account_number"><strong>{{ t('Account number:') }}</strong> {{ a.account_number }}</div>
            <div v-if="a.sort_code"><strong>{{ t('Branch:') }}</strong> {{ a.sort_code }}</div>
            <div v-if="a.iban"><strong>{{ t('IBAN:') }}</strong> {{ a.iban }}</div>
            <div v-if="a.bic"><strong>{{ t('BIC / SWIFT:') }}</strong> {{ a.bic }}</div>
          </div>
        </q-card-section>
      </q-card>

      <q-card v-if="d.show_summary !== false || d.show_items !== false" class="q-pa-md ty-order__box">
        <q-card-section v-if="d.show_summary !== false">
          <div class="text-h6">{{ t('Order Summary') }}</div>
          <q-separator class="q-my-sm"/>
          <div><strong>{{ t('Order Number:') }}</strong> {{ order.id }}</div>

          <div v-if="order.totals.total_items === 0 || order.totals.total_items !== order.totals.subtotal"><strong>{{ t('Subtotal:') + ' ' }}</strong>
            <span style="text-decoration:line-through;">{{ money(order.totals.subtotal, totalsUnit) }}</span>{{ ' ' }}
            {{ money(order.totals.total_items, totalsUnit) }}
          </div>
          <div v-else><strong>{{ t('Subtotal:') }}</strong> {{ money(order.totals.subtotal, totalsUnit) }}</div>
          <!-- Deals the order got (Qwoo_Deals): each by its label, never as a code. -->
          <div v-for="deal in deals" :key="deal.key" class="ty-order__deal"><strong>{{ deal.label }}<template v-if="deal.amount">:</template></strong>{{ ' ' }}<span v-if="deal.amount" :dir="deal.shipping ? undefined : 'ltr'">{{ deal.amount }}</span></div>
          <div><strong>{{ t('Shipping:') }}</strong> {{ money(order.totals.total_shipping, totalsUnit) }}</div>
          <div v-if="order.extensions?.qwoo_pickup?.address" class="ty-pickup"><strong>{{ t('Pickup address') }}:</strong> {{ order.extensions.qwoo_pickup.address }}</div>
          <!-- HFD pickup point and the courier's tracking (Qwoo_Couriers). -->
          <div v-if="order.extensions?.qwoo_shipment?.point" class="ty-pickup"><strong>{{ t('Pickup point') }}:</strong> {{ order.extensions.qwoo_shipment.point.name }}<template v-if="order.extensions.qwoo_shipment.point.address">, {{ order.extensions.qwoo_shipment.point.address }}</template></div>
          <TrackingLine v-if="order.extensions?.qwoo_shipment?.tracking" :tracking="order.extensions.qwoo_shipment.tracking" />
          <div><strong>{{ t('Total:') }}</strong> {{ money(order.totals.total_price, totalsUnit) }}</div>
        </q-card-section>

        <q-card-section v-if="d.show_items !== false">
          <div class="text-h6 q-mb-md">{{ t('Products') }}</div>
          <q-table
            :rows="order.items"
            :columns="columns"
            flat
            dense
            row-key="id"
            hide-bottom
          >
            <template v-slot:body-cell-thumbnail="props">
              <q-td>
                <q-img
                  v-if="props.row.images?.[0]?.src"
                  :src="props.row.images[0].src"
                  style="width: 100px; height: 100px"
                  spinner-color="grey-5"
                  :alt="props.row.name"
                />
                <div v-else class="ty-order__nophoto" />
              </q-td>
            </template>
            <!-- The product's name with what the order line keeps (answers to its questions, a gift card's details). -->
            <template v-slot:body-cell-name="props">
              <q-td class="text-center ty-order__name">
                <div>{{ props.row.name }}</div>
                <div v-for="m in (props.row.item_data || [])" :key="m.key || m.name" class="ty-order__meta">{{ plainText(m.key || m.name) }}: {{ plainText(m.display || m.value) }}</div>
              </q-td>
            </template>
            <template v-slot:body-cell-total="props">
              <q-td class="text-center">
                {{ money(props.row.totals?.line_total, storeUnit) }}
              </q-td>
            </template>
          </q-table>
        </q-card-section>
      </q-card>
      <div v-if="d.show_continue !== false" class="text-center q-mt-lg"><q-btn v-bind="continueLink" unelevated no-caps color="secondary" :label="continueLabel" /></div>
    </div>

    <div v-else-if="ready && s.failed" class="text-center q-my-xl">
      <div class="text-h5">{{ title }}</div>
      <p class="q-mt-md">{{ t('Your order was received. We couldn\'t show its details here, but they are in the email we sent you.') }}</p>
      <div class="row justify-center q-gutter-sm q-mt-md">
        <q-btn outline no-caps color="secondary" :label="t('Try again')" @click="reloadPage" />
        <q-btn v-bind="continueLink" unelevated no-caps color="secondary" :label="continueLabel" />
      </div>
    </div>

    <div v-else class="text-center q-my-xl">
      <q-spinner color="secondary" size="lg"/>
      <div class="q-mt-md">{{ t('Loading your order...') }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed, inject, onMounted, ref } from 'vue'
// An order line's kept details as plain text (the store may send them with tags or entities).
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }
const plainText = (v) => String(v ?? '')
  .replace(/<[^>]*>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, k) => ENTITIES[k])
  .trim()
import InstallAsk from 'src/components/app/InstallAsk.vue'
import TrackingLine from 'src/components/account/TrackingLine.vue'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useI18n } from 'src/i18n/index.js'
import { orderDealRows } from 'src/utils/deals.js'

/**
 * "Order Details" (the thank-you page, Store builder → Shop pages → Thank-you page): thank you, the
 * payment notes (Grow, bank transfer), the order's amounts, pickup and tracking, its products, and
 * Continue shopping. The page loads the order; this block only chooses what shows and its texts.
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
// The order can arrive before this block takes over the server's "Loading" (its file loads later): start from the same
// "Loading", or the answer is drawn into the loading box and keeps its classes.
const ready = ref(false)
onMounted(() => { ready.value = true })
const ty = inject('thankYouPage', null)
const s = ty?.s || {}
const order = computed(() => ty?.s.order || null)
const bank = computed(() => ty?.bank.value || null)
const storeUnit = computed(() => ty?.storeUnit.value || 0)
const totalsUnit = computed(() => ty?.totalsUnit.value || 0)
const money = (amount, unit) => ty.money(amount, unit)
// The order's deals: amounts in the store's minor units, tax included.
const deals = computed(() => orderDealRows(order.value, (amount) => money(amount, storeUnit.value)))

const title = computed(() => d.value.title || t('Thank you!'))
const ownGreeting = computed(() => String(d.value.greeting || '')
  .replace(/\{first_name\}/g, order.value?.billing_address?.first_name || '')
  .replace(/\{email\}/g, order.value?.billing_address?.email || '')
  .replace(/\s+([,!.])/g, '$1'))
const continueLabel = computed(() => d.value.continue_label || t('Continue shopping'))
const continueLink = computed(() => {
  const url = String(d.value.continue_url || '/products')
  return url.startsWith('/') && !url.startsWith('//') ? { to: url } : { href: url }
})
const columns = computed(() => [
  ...(d.value.show_images !== false ? [{ name: 'thumbnail', label: '', align: 'left', field: 'thumbnail' }] : []),
  { name: 'name', label: t('Product'), align: 'center', field: 'name' },
  { name: 'quantity', label: t('Qty'), align: 'center', field: 'quantity' },
  { name: 'total', label: t('Total'), align: 'center', field: 'total' },
])
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))

function reloadPage() {
  window.location.reload()
}
</script>

<style>
.ty-order--plain .ty-order__box { box-shadow: none; background: transparent; padding: 0; }
.ty-order__nophoto { width: 100px; height: 100px; border-radius: 6px; background: color-mix(in srgb, currentColor 8%, transparent); }
.ty-order__name { white-space: normal; }
.ty-order__meta, .orders-answer { font-size: 12px; opacity: .75; white-space: normal; overflow-wrap: anywhere; }
</style>
