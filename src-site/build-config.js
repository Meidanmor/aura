/**
 * Websites without a store (QWOO_APP=site): one more build target of this repo, next to Openly Bookings
 * (src-book/) and the demo stores (src-ssr/demos/). Each website still has its own Vercel project and backend;
 * only the app is lighter: no products, cart, checkout, wishlist, shopper accounts, push, home screen app or
 * service worker. Read only by quasar.config.js, and only when QWOO_APP=site: the store build never runs any of it.
 *
 * The pages, header, footer and blocks are the store's own files. The shop modules they import are swapped here for
 * small stand-ins wherever they're imported (src-book/build-config.js explains how). A new module about products,
 * the cart or push that a kept file imports: add its stand-in below. qwoo-dev/tools/site-build-check.mjs says when
 * shop code found its way back in.
 */
import fs from 'node:fs'
import { resolve } from 'node:path'
import { swapVite } from '../src-book/build-config.js'

export const isSite = () => process.env.QWOO_APP === 'site'

const NOTHING = 'src-site/components/Nothing.js'

const SWAPS = [
  ['src/router/routes.js', 'src-site/router/routes.js'],
  ['src/components/sections/block-registry.js', 'src-site/components/sections/block-registry.js'],
  // "The store" → "the website" in the built-in texts.
  ['src/i18n/index.js', 'src-site/i18n/index.js'],
  ['src/api/woocommerce.js', 'src-site/api/woocommerce.js'],
  // Blog posts only.
  ['src/api/search.js', 'src-site/api/search.js'],
  ['src/stores/cart.js', 'src-site/stores/cart.js'],
  ['src/stores/products.js', 'src-site/stores/products.js'],
  ['src/stores/wishlist.js', 'src-site/stores/wishlist.js'],
  ['src/composables/useCartPage.js', 'src-site/composables/useCartPage.js'],
  ['src/services/push/web.js', 'src-site/services/push/push.js'],
  ['src/services/push/shared.js', 'src-site/services/push/shared.js'],
  ['src/services/sw-updates.js', 'src-site/services/sw-updates.js'],
  // Parts of the layout and of kept blocks that only a store shows.
  ...[
    'src/components/app/CartDrawer.vue',
    'src/components/app/WishlistDrawer.vue',
    'src/components/app/InstallHost.vue',
    'src/components/app/NotificationSoftAskModal.vue',
    'src/components/app/ShopClosed.vue',
    'src/components/app/SubsCancelLink.vue',
    'src/components/shop/QuickOptions.vue',
    'src/components/shop/ProductCard.vue',
    'src/components/shop/EmptyProducts.vue',
    'src/components/shop/ProductResultsGrid.vue',
  ].map((file) => [file, NOTHING]),
]

export const siteSwapVite = (root) => swapVite(root, SWAPS, 'openly-site-swap')

/**
 * After the build: a service worker that only removes itself. A website has none, but a visitor may still have the
 * store's one on this address (the first build was the store's, or the business stopped selling): the browser asks
 * for this file again, and with a "not found" it would keep the old one and its old pages.
 */
export function writeGoodbyeWorker(distDir) {
  const code = `self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',(e)=>e.waitUntil((async()=>{
  for(const k of await caches.keys())await caches.delete(k);
  await self.registration.unregister();
})()));
`
  fs.writeFileSync(resolve(distDir, 'client/sw.js'), code)
}
