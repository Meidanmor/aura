<template>
  <!-- Only in the browser: the server doesn't know this shopper's cart (an "empty" message
       there would be kept, wrong, when the browser has items). -->
  <template v-if="c && ready">
    <div v-if="c.cartItems.length === 0" class="empty-cart-msg">
      {{ d.empty_text || t('Your cart is empty.') }} <router-link to="/products/">{{ d.link_text || t('Go to shop') }}</router-link>
    </div>
    <div v-else-if="c.cart.hasItems.value && ready" class="cart-items-wrap ci" :class="[`ci--qty-${qtyLook}`, { 'ci--lines': divider }]" :style="vars">
      <div v-for="item in c.cart.state.items" :key="item.key" class="ci__row" :class="[item.key.includes('offline') ? 'offline-item' : '']" :data-offline="item.key.includes('offline') ? t('Offline item - will be added automatically when back online') : null">
        <!-- The picture opens the product too; the name next to it is the link keyboards and screen readers use. -->
        <router-link v-if="item.images" :to="productLink(item)" class="ci__pic" tabindex="-1" aria-hidden="true" @click="opened">
          <img class="ci__img" :src="c.cart.state.offline === true ? item?.images[0]?.src || '/placeholder.svg' : item.images[0]?.thumbnail || '/placeholder.svg'" alt="" />
        </router-link>
        <div class="ci__main">
          <div class="ci__top">
            <router-link :to="productLink(item)" class="ci__name cart-item-link" v-bind="nameLook" @click="opened">{{ item.name }}</router-link>
            <span v-if="item.prices" class="ci__price" v-bind="priceLook">{{ formatCurrency(item.prices.price) }}</span>
          </div>
          <div class="ci__meta">
            <GiftLineDetails v-if="item.gift" :gift="item.gift" />
            <FieldLineDetails v-if="item.fields || item.extensions?.qwoo_fields?.answers" :item="item" />
            <SubLineDetails v-if="item.sub || item.extensions?.qwoo_sub?.unit" :item="item" />
            <DealLineNote :item="item" />
            <div v-for="(variation, index) in item.variation || []" :key="index">{{ variation.attribute }}: {{ optionLabel(variation) }}</div>
          </div>
          <div class="ci__actions">
            <!-- A deal's gift: the store sets how many (it can be removed, not changed). -->
            <div v-if="item.deal?.gift" class="ci__qty ci__qty--fixed"><span>× {{ item.quantity }}</span></div>
            <div v-else class="ci__qty">
              <button type="button" class="ci__step" :aria-label="t('Decrease quantity')" :disabled="item.quantity === 1" @click="c.decrease(item.key)">−</button>
              <span class="ci__n" aria-live="polite">{{ item.quantity }}</span>
              <button type="button" class="ci__step" :aria-label="t('Increase quantity')" @click="c.increase(item.id)">+</button>
            </div>
            <button type="button" class="ci__remove" :aria-label="removeLook === 'icon' ? t('Remove') : null" @click="c.remove(item.key, item.remote_key)">
              <svg v-if="removeLook !== 'text'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
              <span v-if="removeLook !== 'icon'">{{ t('Remove') }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </template>
</template>

<script setup>
import { optionLabel } from 'src/utils/option-label'
import { computed, inject, onMounted, ref } from 'vue'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { toCssLength } from 'src/composables/useSectionStyle.js'
import { formatCurrency } from 'src/utils/formatters.js'
import GiftLineDetails from 'src/components/shop/GiftLineDetails.vue'
import FieldLineDetails from 'src/components/shop/FieldLineDetails.vue'
import SubLineDetails from 'src/components/shop/SubLineDetails.vue'
import DealLineNote from 'src/components/shop/DealLineNote.vue'

// Shown after this block mounts (not the page's isHydrated: the block hydrates after the page).
const ready = ref(false)
onMounted(() => { ready.value = true })

/** "Cart Items" (cart page template): the products in the cart, or "Your cart is empty". */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const c = inject('cartPage', null)
const d = computed(() => props.data.data || {})

const productLink = (item) => ({ path: `/product/${c.getSlugFromPermalink(item?.permalink)}`, query: c.getVariationQuery(item) })
// In a drawer, opening a product always closes it, also when that product's page is the one
// behind (no page change then, so the layout doesn't). A click for a new tab leaves it open.
const closeDrawer = inject('closeDrawer', null)
const opened = (e) => { if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) closeDrawer?.() }

// The look (2026-12-14, approved prototype): picture, name + price, details, then a rounded − n + and "Remove".
const nameLook = computed(() => textStyle(d.value, tsKeys('item_name')))
const priceLook = computed(() => textStyle(d.value, tsKeys('item_price')))
const qtyLook = computed(() => (['square', 'filled', 'plain'].includes(d.value.qty_look) ? d.value.qty_look : 'round'))
const removeLook = computed(() => (['icon', 'text'].includes(d.value.remove_look) ? d.value.remove_look : 'both'))
const divider = computed(() => d.value.divider !== false)
const vars = computed(() => {
  const v = {}
  const size = toCssLength(d.value.image_size)
  if (size) v['--ci-img'] = size
  const radius = toCssLength(d.value.image_radius)
  if (radius) v['--ci-img-r'] = radius
  const qc = resolveGlobalColor(d.value.qty_color)
  if (qc) v['--ci-qty'] = qc
  const lc = resolveGlobalColor(d.value.divider_color)
  if (lc) v['--ci-line'] = lc
  return v
})
</script>

<style scoped>
.ci { display: flex; flex-direction: column; }
.ci__row { display: flex; gap: 14px; padding: 16px 0; align-items: flex-start; }
.ci--lines .ci__row + .ci__row { border-top: 1px solid var(--ci-line, rgba(0, 0, 0, .1)); }
.ci__img { width: var(--ci-img, 84px); height: var(--ci-img, 84px); object-fit: cover; border-radius: var(--ci-img-r, 12px); display: block; background: rgba(0, 0, 0, .04); transition: opacity .15s; }
.ci__pic { flex: none; display: block; }
.ci__pic:active .ci__img { opacity: .7; }
@media (hover: hover) { .ci__pic:hover .ci__img { opacity: .88; } }
.ci__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
/* A long word stays whole: the price moves under the name instead. */
.ci__top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 2px 10px; }
.ci__name { font-size: 16px; font-weight: 700; line-height: 1.3; color: inherit; flex: 1 1 0; min-width: min-content; max-width: 100%; overflow-wrap: break-word; }
.ci__price { font-size: 16px; font-weight: 700; white-space: nowrap; }
.ci__meta { font-size: 13px; opacity: .8; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ci__actions { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 10px; margin-top: 6px; }
.ci__qty { display: inline-flex; align-items: center; height: 40px; border: 1.5px solid var(--ci-qty, rgba(0, 0, 0, .18)); border-radius: 999px; }
.ci--qty-square .ci__qty { border-radius: 8px; }
.ci--qty-filled .ci__qty { border-color: transparent; background: var(--ci-qty, rgba(0, 0, 0, .06)); }
.ci--qty-plain .ci__qty { border-color: transparent; }
.ci__qty--fixed { padding: 0 14px; font-weight: 700; }
.ci__step { width: 40px; height: 40px; border: 0; background: none; color: inherit; font: inherit; font-size: 20px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; }
.ci__step:disabled { opacity: .35; cursor: default; }
.ci__n { min-width: 22px; text-align: center; font-weight: 700; font-variant-numeric: tabular-nums; }
.ci__remove { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 4px; border: 0; background: none; color: inherit; opacity: .75; font: inherit; font-size: 14px; cursor: pointer; }
.ci__remove:hover { opacity: 1; }
.ci__step:focus-visible, .ci__remove:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; border-radius: 6px; }
</style>
