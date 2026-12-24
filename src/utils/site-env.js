/**
 * The store's own public settings that used to be written into the browser files by its build. One build can
 * serve every store (QWOO_SHARED=1, scripts/pack-build.mjs), so the server sends them with each page
 * (src-ssr/middlewares/render.js: window.__QWOO_ENV__, globalThis.__QWOO_ENV on the server):
 *   backend  the WordPress address allowed to drive the live preview
 *   editor   the owner dashboard's address (the same)
 *   google   Google sign-in's Client ID (stores that don't publish their own)
 *   push     the push notifications public key
 *   stripe   Stripe's public key (backends without /payment-config)
 * Public values only, never a secret.
 */
export function siteEnv(key, builtIn = '') {
  const env = typeof window === 'undefined' ? globalThis.__QWOO_ENV : window.__QWOO_ENV__
  const value = env?.[key]
  // Text only: an HTML element that took this name in the page must never count as an address.
  return typeof value === 'string' && value ? value : builtIn || ''
}
