/**
 * The demos build's src-ssr/backend.js (QWOO_APP=demos, swapped in by src-ssr/demos/build-config.js):
 * the backend is the request's demo's sub-site (tenant.js); every demo sub-site checks the same proxy
 * secret (the shared demos backend's, Vercel env PROXY_SHARED_SECRET).
 */
import { here } from './tenant.js'

const SECRET = process.env.PROXY_SHARED_SECRET || ''

/** true: each request has its own backend (server.js proxies through router(), not a fixed target). */
export const PER_REQUEST = true

/** The request's demo's backend ('https://demos.backend.meidanm.net/forme'), or '' outside a demo's request. */
export const backendUrl = () => here()?.demo?.backend || ''

export const proxySecret = () => SECRET

/** The demo's name from the platform's list: the app manifest's name when the demo's app settings have none. */
export const fallbackName = () => here()?.demo?.name || ''

/** Server caches are kept per demo (and per backend, should a demo move). */
export const tenantKey = () => {
  const d = here()?.demo
  return d ? `${d.slug}|${d.backend}` : ''
}
