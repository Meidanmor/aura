<template>
  <router-link class="relative-position" :to="`/product/${getSlugFromPermalink(product.permalink)}`">
          <div class="item-loop-wl absolute">
              <q-btn :aria-label="t('Remove from wishlist')" class="q-pa-none text-caption q-mt-sm" flat :loading="wishlist.isLoading(product.id)" v-if="wishlist.state.items && Object.values(wishlist.state.items).find(obj => product.id === obj.id)" @click.prevent="addToWishlist(product.id)" color="accent" :icon="matFavorite" />
              <q-btn :aria-label="t('Add to wishlist')" class="q-pa-none text-caption q-mt-sm" flat :loading="wishlist.isLoading(product.id)" v-else @click.prevent="addToWishlist(product.id)" color="accent" :icon="matFavoriteBorder" />
          </div>
      <div
    v-if="!product.is_in_stock"
    class="absolute q-ma-sm card-badge"
  >
    <q-badge
      :label="t('Sold out')"
      class="text-caption text-weight-medium q-px-sm q-py-xs card-badge__b"
    />
  </div>
          <div
    v-if="sample"
    class="absolute q-ma-sm card-badge"
  >
    <q-badge
      :label="t('Sample')"
      class="text-caption text-weight-medium q-px-sm q-py-xs card-badge__b"
    />
  </div>
          <div
    v-else-if="product.is_in_stock && (product.on_sale || deal)"
    class="absolute q-ma-sm card-badge card-badge--stack"
  >
    <q-badge
      v-if="product.on_sale"
      :label="t('Sale!')"
      class="text-caption text-weight-medium q-px-sm q-py-xs card-badge__b"
    />
    <!-- A deal's badge (Qwoo_Deals): "1+1 on shirts". -->
    <q-badge
      v-if="deal"
      :label="deal"
      class="text-caption text-weight-medium q-px-sm q-py-xs card-badge__b"
    />
  </div>



          <q-card class="my-card full-height">
            <picture class="pic">
            <source v-if="cardWebp" type="image/webp" :srcset="cardWebp" :sizes="cardSizes" />
            <img
            :img-src="product.images[0]?.src"
            :src="product.images[0]?.src ? product.images[0].src : '/placeholder.svg'"
            :srcset="product.images[0]?.srcset"
            :sizes="product.images[0]?.srcset ? cardSizes : undefined"
            v-fit-sizes
            :alt="product.name"
            :loading="priority || eager ? 'eager' : 'lazy'"
            :fetchpriority="priority ? 'high' : 'auto'"
            height="350px"
            width="auto"
            class="rounded-borders product-img"
            />
            </picture>
            <div class="flex q-pa-md">
              <div class="full-width q-mb-sm">
              <div class="text-text">{{ keepHyphen(product.name) }}</div>
              <div class="text-subtitle2 text-text" v-html="sanitizedPrice" />
              </div>
              <div v-if="product.status && product.status === 'draft'"><b>{{ t('This is a draft product. It\'s shown for admins only!') }}</b></div>
              <template v-else-if="zero"><q-btn v-if="!zero.hide" class="btn-big loop-add-to-cart-btn" style="line-height: 1" :label="zero.label" :disable="!!zero.disabled" color="secondary" @click="followZero" /></template>
              <q-btn class="btn-big loop-add-to-cart-btn" :aria-label="t('Add to cart')" style="line-height: 1" v-else-if="product.is_in_stock && product.type !== 'variable' && !needsOwnPage(product)" :label="t('Add to Cart')" color="secondary" @click.prevent="addToCart(product)" />
              <q-btn class="btn-big loop-add-to-cart-btn" :aria-label="t('Choose options')" style="line-height: 1" v-else-if="product.is_in_stock" :label="t('Choose options')" color="secondary" @click="chooseOptions" />
              <div v-else>{{ t('Out of stock') }}</div>
              </div>
          </q-card>
  </router-link>
</template>

<script setup>
import { webpOfImage } from 'src/utils/webp.js'
import { keepHyphen } from 'src/utils/keep-hyphen.js'
import { matFavorite, matFavoriteBorder } from '@quasar/extras/material-icons'
import cart from 'src/stores/cart.js'
import { zeroPriceButton } from 'src/utils/zero-price.js'
import { needsOwnPage } from 'src/utils/own-page.js'
import { isSampleProduct } from 'src/utils/sample-product.js'
import { dealBadge } from 'src/utils/deals.js'
import { canQuickChoose, openQuickOptions } from 'src/composables/useQuickOptions.js'
import { useRouter } from 'vue-router'
import wishlist from 'src/stores/wishlist.js'
import { productPriceHtml } from 'src/utils/product-price.js'
import { useQuasar } from 'quasar'
import { computed } from 'vue'
import { vFitSizes, croppedSizes, ratioFromSrcset } from 'src/utils/responsive-image.js'

// WordPress's own `sizes` says the full screen width: a card is a column of a grid.
// The photo is cropped to a 350px-high box: a wide photo needs a wider file.
const CARD_COLS = { desktop: 25, tablet: 33, mobile: 50 }
const BOX = { desktop: { height: '350px' }, tablet: { height: '350px' }, mobile: { height: '350px' } }

const $q = useQuasar()

const props = defineProps({
  product: {
    type: Object,
    required: true
  },
  priority: Boolean,
  // Loaded right away, without competing with the page's first image.
  eager: Boolean
})

// Faster pictures: the store's WebP copy (src/utils/webp.js).
const cardWebp = computed(() => (props.product.images?.[0]?.src ? webpOfImage(props.product.images[0]) : undefined))
const cardSizes = computed(() => croppedSizes(CARD_COLS, BOX, ratioFromSrcset(props.product.images?.[0]?.srcset)))
const sanitizedPrice = computed(() => productPriceHtml(props.product))

/*const isWishlisted = computed(() => {
  const items = cart.state.wishlist_items || {}

  return Object.values(items).some(
    item => item.id === props.product.id
  )
})*/

const getSlugFromPermalink = (permalink) => {
  return permalink.split('/').filter(Boolean).pop()
}
const addToCart = (product) => {
  cart.add(product.id, 1)
}
const zero = computed(() => zeroPriceButton(props.product))
const sample = computed(() => isSampleProduct(props.product))
const deal = computed(() => (sample.value ? '' : dealBadge(props.product)))
// Options chosen in a popup, without leaving the list; a product it can't show opens its page (the card's link).
function chooseOptions(e) {
  if (!canQuickChoose(props.product)) return
  e.preventDefault()
  e.stopPropagation()
  openQuickOptions(props.product)
}
const router = useRouter()

// The whole card is a link, and a link inside a link breaks the page's HTML: this is a plain
// button that goes to the replacement's address.
function followZero(e) {
  e.preventDefault()
  e.stopPropagation()
  const { to, href, external } = zero.value
  if (zero.value.disabled) return
  if (to) router.push(to)
  else if (external) window.open(href, '_blank', 'noopener')
  else window.location.href = href
}

async function addToWishlist(objID = 0) {
  await wishlist.toggleWishlistItem(objID, $q);
}

</script>

<style>
/* Sale! and a deal's badge together: one under the other. */
.card-badge--stack { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
</style>
