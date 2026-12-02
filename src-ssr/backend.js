/**
 * Which store backend the server talks to, and with which secret.
 *
 * The store build: one store per deployment (Vercel env WP_BACKEND_URL / PROXY_SHARED_SECRET), the same for
 * every request. The demos build (QWOO_APP=demos) swaps this file for src-ssr/demos/backend.js, where every
 * request's demo has its own backend (one storefront for all of Openly's demo stores).
 *
 * Server code reads the backend only through these functions, at the moment it needs it, never into a
 * module-level constant: a value kept at start-up would belong to whichever demo came first.
 */
const BACKEND = (process.env.WP_BACKEND_URL || '').replace(/\/+$/, '')
const SECRET = process.env.PROXY_SHARED_SECRET || ''

/** false: one backend for the whole deployment. */
export const PER_REQUEST = false

/** The backend's address, without a trailing slash ('' when none is set). */
export const backendUrl = () => BACKEND

/** The secret the backend checks on every call (X-Proxy-Secret). */
export const proxySecret = () => SECRET

/** What server caches are kept per ('' : one store, one set of caches). */
export const tenantKey = () => ''

/** The store's name when its published files have none (the demos build: the demo's name from the platform). */
export const fallbackName = () => ''
