/**
 * Openly Bookings: the second build target of this repo (QWOO_APP=book). One Vercel project serves
 * every bookings business, each at its own address ({slug}.myopenly.com); the business comes from
 * the request's host (src-ssr/book/). Read only by quasar.config.js, and only when QWOO_APP=book:
 * the store build never runs any of this.
 *
 * A few store modules are swapped for their bookings versions (src-book/…) wherever they're
 * imported, whatever the import is written like ('src/stores/cart', '../stores/cart.js'):
 *   - the app (Vite: browser and server render): bookingsSwapVite()
 *   - the server (esbuild: src-ssr/server.js and site-content.js): bookingsSwapEsbuild()
 * A replacement may import the module it replaces (to re-export parts of it): that import is
 * left alone.
 */
import { resolve } from 'node:path'

export const isBookings = () => process.env.QWOO_APP === 'book'

const norm = (p) => resolve(String(p || '').split('?')[0]).replace(/\\/g, '/').toLowerCase()

function table(root, pairs) {
  const map = new Map()
  for (const [from, to] of pairs) map.set(norm(resolve(root, from)), resolve(root, to))
  return map
}

/** The app's modules swapped in the bookings build. */
const APP_SWAPS = [
  ['src/router/routes.js', 'src-book/router/routes.js'],
  ['src/components/sections/block-registry.js', 'src-book/components/sections/block-registry.js'],
  ['src/stores/cart.js', 'src-book/stores/cart.js'],
  ['src/api/woocommerce.js', 'src-book/api/woocommerce.js'],
  ['src/composables/useBooking.js', 'src-book/composables/useBooking.js'],
  ['src/composables/useSeo.js', 'src-book/composables/useSeo.js'],
  ['src/services/push/shared.js', 'src-book/services/push/shared.js'],
  ['src/composables/useContactOptions.js', 'src-book/composables/useContactOptions.js'],
  // The booking page in two columns on computers (the booking form at the side), one column on phones.
  ['src/components/sections/SectionRenderer.vue', 'src-book/components/sections/SectionRenderer.vue'],
]

/** The server's modules swapped in the bookings build. */
const SERVER_SWAPS = [
  ['src-ssr/server.js', 'src-ssr/book/server.js'],
  ['src-ssr/site-content.js', 'src-ssr/book/site-content.js'],
  // render.js's built-in store colours and fonts (used for the dev-only colour fix and pages with no site): none.
  ['public/config/branding.json', 'src-ssr/book/branding.json'],
]

export function bookingsSwapVite(root) {
  return swapVite(root, APP_SWAPS, 'openly-bookings-swap')
}

/** A Vite plugin that swaps app modules ([from, to] paths under root) wherever they're imported. Shared with the website build (src-site/build-config.js). */
export function swapVite(root, pairs, name) {
  const map = table(root, pairs)
  const targets = new Set([...map.values()].map(norm))
  return {
    name,
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || targets.has(norm(importer)) || source.startsWith('\0')) return null
      const found = await this.resolve(source, importer, { ...options, skipSelf: true })
      if (!found || found.external) return null
      const to = map.get(norm(found.id))
      return to || null
    },
  }
}

export function bookingsSwapEsbuild(root) {
  return swapEsbuild(root, SERVER_SWAPS, 'openly-bookings-swap')
}

/**
 * An esbuild plugin that swaps server modules ([from, to] paths under root) wherever they're imported.
 * Shared with the demos build (src-ssr/demos/build-config.js).
 */
export function swapEsbuild(root, pairs, name) {
  const map = table(root, pairs)
  const targets = new Set([...map.values()].map(norm))
  // Only imports that end like one of the swapped files are looked at.
  const names = [...new Set(pairs.map(([from]) => from.split('/').pop().replace(/\.(js|json)$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))]
  const filter = new RegExp(`(${names.join('|')})(\\.js|\\.json)?$`)
  return {
    name,
    setup(build) {
      build.onResolve({ filter }, async (args) => {
        if (args.pluginData?.bookingsSwap || targets.has(norm(args.importer))) return undefined
        const found = await build.resolve(args.path, { resolveDir: args.resolveDir, kind: args.kind, importer: args.importer, pluginData: { bookingsSwap: true } })
        // A file that isn't there (the shared build has no public/config) is swapped by its address.
        const missing = found.errors?.length || !found.path
        if (missing && !args.path.startsWith('.')) return undefined
        const to = map.get(norm(missing ? resolve(args.resolveDir, args.path) : found.path))
        return to ? { path: to } : undefined
      })
    },
  }
}
