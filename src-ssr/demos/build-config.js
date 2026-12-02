/**
 * Openly's demo stores, one storefront for all of them: the third build target of this repo
 * (QWOO_APP=demos; plans/demos-shared-backend.md §4). One Vercel project ("openly-demos") serves every
 * demo at its own address (forme.myopenly.com…); the demo comes from the request's host (tenant.js) and
 * its backend is that demo's sub-site on the shared demos WordPress.
 *
 * The app (browser and page render) is the store's own, unchanged. Only three server files are swapped,
 * wherever they're imported (read by quasar.config.js, and only when QWOO_APP=demos):
 *   src-ssr/server.js            → src-ssr/demos/server.js   (which demo, then the store's middlewares)
 *   src-ssr/backend.js           → src-ssr/demos/backend.js  (the request's demo's backend)
 *   public/config/branding.json  → src-ssr/demos/branding.json (no built-in store colours in render.js)
 */
import { swapEsbuild } from '../../src-book/build-config.js'

export const isDemos = () => process.env.QWOO_APP === 'demos'

const SERVER_SWAPS = [
  ['src-ssr/server.js', 'src-ssr/demos/server.js'],
  ['src-ssr/backend.js', 'src-ssr/demos/backend.js'],
  ['public/config/branding.json', 'src-ssr/demos/branding.json'],
]

export const demosSwapEsbuild = (root) => swapEsbuild(root, SERVER_SWAPS, 'openly-demos-swap')
