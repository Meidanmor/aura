<template>
<q-scroll-area ref="scrollEl" :visible="false" class="fit">
  <div class="sticky cart-drawer-header flex justify-between q-mb-md">
    <div v-if="title !== ''" class="text-h6" data-cart-heading>{{ title ?? t('Cart') }}</div><span v-else />
    <q-btn flat dense :aria-label="t('Close cart drawer')" padding="none" :icon="matClose" @click="emit('toggle-cart')"/>
  </div>

  <div v-if="itemsCount && Number(itemsCount) !== 0">
    <div v-for="item in cart.state.items" :key="item.key" class="q-pa-sm row items-center" :class="[item.key.includes('offline') ? 'offline-item' : '']" :data-offline="item.key.includes('offline') ? t('Offline item - will be added automatically when back online') : null">
      <div class="q-ml-sm flex">
        <router-link v-if="item.images" :to="{ path: `/product/${getSlugFromPermalink(item?.permalink)}`, query: getVariationQuery(item) }" tabindex="-1" aria-hidden="true" @click="opened">
        <img
            width="70"
            height="70"
            :src="cart.state.offline === true ? item?.images[0]?.src || '/placeholder.svg' : item.images[0]?.thumbnail || '/placeholder.svg'"
            style="width: 70px; height: 70px; object-fit: cover"
            alt=""
        />
        </router-link>
        <div class="product-meta text-text">
          <div>
            <router-link
                :to="{ path: `/product/${getSlugFromPermalink(item?.permalink)}`, query: getVariationQuery(item) }"
                class="cart-item-link"
                @click="opened">
              {{ item.name }}
            </router-link>
          </div>
          <GiftLineDetails v-if="item.gift" :gift="item.gift" />
          <FieldLineDetails v-if="item.fields || item.extensions?.qwoo_fields?.answers" :item="item" />
          <SubLineDetails v-if="item.sub || item.extensions?.qwoo_sub?.unit" :item="item" />
          <DealLineNote :item="item" />
          <div v-if="item.variation && item.variation.length > 0">
            <div
                v-for="(variation, index) in item.variation"
                :key="index"
            >
              {{ variation.attribute }}: {{ optionLabel(variation) }}
            </div>
          </div>
          <div v-if="item.prices">
            {{formatCurrency(item.prices.price)}}
          </div>
        </div>
      </div>
      <div class="row items-center">
        <!-- A deal's gift: the store sets how many (it can be removed, not changed). -->
        <div v-if="item.deal?.gift" class="qty-wrap qty-wrap--fixed"><span class="q-mx-sm">× {{ item.quantity }}</span></div>
        <div v-else class="qty-wrap">
          <q-btn size="xs" padding="xs" :flat="true" :icon="matRemove" :aria-label="t('Decrease quantity: {name}', { name: lineName(item) })" @click="decrease(item.key)" :disable="item.quantity === 1" />
          <span class="q-mx-sm">{{ item.quantity }}</span>
          <q-btn size="xs" padding="xs" :flat="true" :icon="matAdd" :aria-label="t('Increase quantity: {name}', { name: lineName(item) })" @click="increase(item)" />
        </div>
        <q-btn :outline="true" size="xs" padding="xs" :icon="matClose" :aria-label="t('Remove: {name}', { name: lineName(item) })" data-cart-remove @click="remove(item.key, item.remote_key)" class="q-ml-sm" />
      </div>
    </div>

  </div>
  <div v-else class="q-pa-sm column items-start">
    <h2 class="text-h5 q-mb-sm" data-cart-empty>{{ t('seems like your cart is empty') }}</h2>
    <!-- The button is the link (a button inside a link was read as both). -->
    <q-btn
        to="/products/"
        color="secondary"
        :label="t('Shop now!')"
    />
  </div>

  <div class="cart-details sticky" v-if="Number(itemsCount) > 0">
    <div class="coupon-wrap">
      <div class="row items-center q-col-gutter-sm q-mb-sm">
        <div class="col"><q-input v-model="couponCode" :label="t('Coupon code')" dense filled @keydown.enter.stop.prevent="applyCoupon(couponCode)"/></div>
        <div class="col-auto"><q-btn :label="t('Apply')" color="secondary" :loading="loadingCoupon" @click="applyCoupon(couponCode)" /></div>
      </div>
      <!-- Live regions (always there, so screen readers hear the message when it appears). -->
      <div role="alert" aria-atomic="true"><div v-if="couponError" class="text-negative">{{ couponError }}</div></div>
      <div aria-live="polite" aria-atomic="true"><div v-if="couponApplied" class="text-positive q-mt-sm">
        {{ t('Coupon applied successfully!') }}
      </div></div>
      <div v-if="couponApplied">
        <div v-for="coupon in displayCart.coupons" :key="coupon.code" class="row items-center q-mb-sm">
          <q-chip color="secondary" text-color="white" style="line-height:1">{{ coupon.code }}</q-chip>
          <q-btn flat color="negative" :label="t('Remove')" @click="removeCoupon(coupon.code)" />
        </div>
      </div>
    </div>
    <div class="cart-totals">
      <DealLines :rows="dealRows" />
      <div class="flex justify-between" v-if="Number(codesDiscount) > 0"><span>{{ t('Total discount:') }}</span> <span>{{formatCurrency(codesDiscount)}}</span></div>
      <div class="flex justify-between"><span>{{ t('Subtotal:') }}</span> <div><span v-if="Number(cartTotalDiscount) > 0"><del>{{formatCurrency((Number(cartTotalDiscount)+Number(cartItemsTotal)))}}</del> {{formatCurrency((Number(cartItemsTotal)-Number(cartTotalDiscount)))}}</span> <span v-else>{{ formatCurrency(cartItemsTotal) }}</span></div></div>
    </div>
    <DealHints :hints="dealHints" :notes="dealNotes" />
    <div class="buttons-wrap">
      <!-- The buttons are the links (a button inside a link was read as both). -->
      <q-btn
          to="/checkout/"
          color="secondary"
          :label="t('Checkout')"
      />
      <q-btn
          to="/cart/"
          :outline="true"
          color="transparent"
          :label="t('View Cart')"
      />
    </div>
  </div>
</q-scroll-area>
</template>
<script setup>
import { optionLabel } from 'src/utils/option-label'
import {useQuasar} from "quasar"
import { nextTick, ref } from 'vue'
import { announce } from 'src/utils/announce.js'
import { decodeEntities } from 'src/utils/entities.js'
import {formatCurrency} from 'src/utils/formatters.js'
import GiftLineDetails from 'src/components/shop/GiftLineDetails.vue'
import FieldLineDetails from 'src/components/shop/FieldLineDetails.vue'
import SubLineDetails from 'src/components/shop/SubLineDetails.vue'
import DealLineNote from 'src/components/shop/DealLineNote.vue'
import DealLines from 'src/components/shop/DealLines.vue'
import DealHints from 'src/components/shop/DealHints.vue'
import cart from 'src/stores/cart.js'
import {
  matAdd,
  matClose,
  matRemove } from '@quasar/extras/material-icons'
import {useCartSummary} from "src/composables/useCartSummary.js";
import { useI18n } from 'src/i18n/index.js'

const { t } = useI18n()

defineProps({
  // The widget's drawer title (null: the default; '': no title).
  title: { type: String, default: null },
})

const emit = defineEmits([
  'toggle-cart',
])

const $q = useQuasar();
// Opening a product always closes the drawer, also when its page is the one behind (no page change
// then, so the layout doesn't close it). A click for a new tab leaves it open.
const opened = (e) => { if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) emit('toggle-cart') }
// Wrap cart methods so template can call directly
// A line's name for its buttons: the product and its options ("Remove: Dukkah, 250 g bag"), so sizes of
// one product don't sound the same (NVDA retest 2026-12-21).
const lineName = (item) => [decodeEntities(item.name), ...(item.variation || []).map((v) => decodeEntities(String(optionLabel(v) ?? '')))]
  .filter(Boolean).join(', ')
// After − / +, screen readers hear "Quantity: N" (the number itself isn't a live region: it was read bare).
const sayQty = async (key, before) => {
  await nextTick()
  const line = cart.state.items.find((i) => i.key === key)
  if (line && line.quantity !== before) announce(t('Quantity: {n}', { n: line.quantity }))
}
const increase = async (item) => {
  if(item?.quantity_limits){
    if(item.quantity === item.quantity_limits.maximum){
      cart.notifyUser($q, 'negative', t('There are only {n} in stock', { n: 9 }))
      return;
    }
  }
  const before = item.quantity
  await cart.increase(item.id)
  sayQty(item.key, before)
}
const decrease = async (id) => {
  const before = cart.state.items.find((i) => i.key === id)?.quantity
  await cart.decrease(id)
  sayQty(id, before)
}
// After removing a line, focus goes to the next line's Remove button (else the one before, else the
// drawer's heading or the empty-cart text), so a keyboard or screen reader keeps its place.
const scrollEl = ref(null)
const remove = async (itemKey=null, itemAPIkey=null) => {
  const root = scrollEl.value?.$el
  const buttons = root ? [...root.querySelectorAll('[data-cart-remove]')] : []
  const at = Math.max(0, buttons.indexOf(document.activeElement))
  await cart.remove(itemKey,itemAPIkey)
  await nextTick()
  if (!root) return
  const left = [...root.querySelectorAll('[data-cart-remove]')]
  const target = left[Math.min(at, left.length - 1)] || root.querySelector('[data-cart-empty]') || root.querySelector('[data-cart-heading]')
  if (target && !target.matches('button, a[href]')) {
    target.setAttribute('tabindex', '-1')
    target.setAttribute('data-route-focus', '') // app.css: no outline
  }
  target?.focus({ preventScroll: false })
  // Said after the focus moved, so the message lands inside the open drawer (aria-modal).
  announce(t('Removed from cart'))
}
const getSlugFromPermalink = (permalink) => {
  if (!permalink) return ''
  const cleanUrl = permalink.split('?')[0]
  const match = cleanUrl.match(/product\/([^/]+)\/?$/)
  return match ? match[1] : ''
}

const getVariationQuery = (item) => {
  if (!item.variation?.length) return {}
  return Object.fromEntries(item.variation.map(v => [v.attribute, v.value]))
}

const {
  displayCart, couponApplied, couponCode, cartItemsTotal, cartTotalDiscount, couponError, itemsCount, applyCoupon, removeCoupon, loadingCoupon,
  dealRows, codesDiscount, dealHints, dealNotes
} = useCartSummary()

</script>