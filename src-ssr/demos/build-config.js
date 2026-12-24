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
import fs from 'node:fs'
import path from 'node:path'
import { swapEsbuild } from '../../src-book/build-config.js'

export const isDemos = () => process.env.QWOO_APP === 'demos'

const SERVER_SWAPS = [
  ['src-ssr/server.js', 'src-ssr/demos/server.js'],
  ['src-ssr/backend.js', 'src-ssr/demos/backend.js'],
  ['public/config/branding.json', 'src-ssr/demos/branding.json'],
]

export const demosSwapEsbuild = (root) => swapEsbuild(root, SERVER_SWAPS, 'openly-demos-swap')

/** One build for every store (src-ssr/shared-build.js): only the built-in store colours go. */
export const isShared = () => process.env.QWOO_SHARED === '1' && !process.env.QWOO_APP
export const sharedSwapEsbuild = (root) => swapEsbuild(root, SERVER_SWAPS.slice(2), 'openly-shared-swap')

/**
 * After a build of the demos or the booking app ON VERCEL: the sample store's files leave public/.
 *
 * Vercel serves public/ as plain files before the server is asked (the store build does the same in
 * scripts/after-build.mjs), so the sample's /icons/*, /favicon.ico and /config/* answered for every demo
 * and business: every demo showed aura's own icon and favicon (found 2026-12-02). The server's own copy
 * (dist/ssr/client) is never served for them (demos/server.js, book/site-content.js answer first).
 * Locally nothing is removed (the files belong to this repo) unless QWOO_DROP_SAMPLE=1 asks for it.
 */
const SAMPLE_CONTENT = ['config', 'data', 'sections', 'homepage-hero', 'branding', 'brand-fonts', 'icons', 'favicon.ico']
export function dropSampleContent(root) {
  if (!process.env.VERCEL && process.env.QWOO_DROP_SAMPLE !== '1') return
  const target = path.resolve(root, 'public')
  for (const name of SAMPLE_CONTENT) fs.rmSync(path.join(target, name), { recursive: true, force: true })
  console.log("[content] Shared app: the sample store's files were removed from public/ (each site serves its own).")
}
