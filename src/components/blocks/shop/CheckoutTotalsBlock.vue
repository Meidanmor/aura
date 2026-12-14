<template>
  <div v-if="c?.ready" class="checkout-totals">
    <CheckoutPart :data="d" :default-title="t('Order Summary')">
      <template v-if="d.show_discount !== false">
        <DealLines :rows="c.dealRows" />
        <div v-if="Number(c.codesDiscount) > 0">{{ t('Total discount: {amount}', { amount: formatCurrency(c.codesDiscount) }) }}</div>
      </template>
      <GiftCardsApplied />
      <DealHints :hints="c.dealHints" :notes="c.dealNotes" />
      <div class="text-h6" :class="totalText.class" :style="totalText.style">
        {{ t('Total:') }} <span v-if="Number(c.cartTotalDiscount) > 0 && d.show_discount !== false"><del>{{ formatCurrency(Number(c.cartTotalDiscount) + Number(c.cartTotal)) }}</del></span> {{ formatCurrency(c.cartTotal) }}
      </div>
    </CheckoutPart>
  </div>
</template>

<script setup>
import { computed, inject } from 'vue'
import { formatCurrency } from 'src/utils/formatters.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import CheckoutPart from './CheckoutPart.vue'
import GiftCardsApplied from 'src/components/shop/GiftCardsApplied.vue'
import DealLines from 'src/components/shop/DealLines.vue'
import DealHints from 'src/components/shop/DealHints.vue'

/** "Order Totals" (checkout page template): the discount and the total to pay. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const c = inject('checkoutPage', null)
const d = computed(() => props.data.data || {})
const totalText = computed(() => textStyle(d.value, tsKeys('total'), 'headings'))
</script>
