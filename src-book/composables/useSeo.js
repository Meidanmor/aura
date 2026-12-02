/**
 * Openly Bookings: page titles and descriptions without a store backend. Replaces
 * src/composables/useSeo.js in the bookings build: useSeoMeta() and deferSeo() are the store's own,
 * fetchSeoForPath() answers from the business's published pages (config/pages.json) instead of the
 * store's qwoo/v1/seo route. The canonical address is the business's main one (tenant `front`), so its
 * own domain and its myopenly.com address don't compete in search results.
 */
import { loadPageConfig } from 'src/utils/config-loader.js'
import { storeDescription, storeName } from 'src/utils/site-info.js'
import { stripLang } from 'src/i18n/lang.js'

export { useSeoMeta, deferSeo } from 'src/composables/useSeo.js'

const NOINDEX = 'noindex, nofollow'

const plain = (s) => {
  let text = String(s || '')
  try { text = decodeURIComponent(text) } catch { /* keep it as it is */ }
  return text.toLowerCase().replace(/^\/+|\/+$/g, '')
}

/** The business's main address ('https://dana.myopenly.com'), or ''. */
function front() {
  const site = typeof window === 'undefined' ? globalThis.__QWOO_SITE : window.__QWOO_SITE__
  const value = site?.front
  return typeof value === 'string' && /^https?:\/\/[^/]+$/.test(value) ? value : ''
}

export async function fetchSeoForPath(path, origin = '') {
  const name = storeName()
  const base = front()
  const at = path === 'homepage' ? '' : plain(stripLang(String(path || '')))
  const result = {
    title: name,
    description: storeDescription(),
    robots: 'index, follow, max-image-preview:large',
    canonical: base ? `${base}/${at}` : '',
    og_image: '',
    og_type: 'website',
    site_name: name,
    type: at ? 'page' : 'home',
  }
  if (!at) return result
  const list = await loadPageConfig('pages', false, origin)
  const entry = (list?.pages || []).find((p) => plain(p.path || p.slug) === at)
  if (!entry) return { ...result, robots: NOINDEX, canonical: '', not_found: true }
  const title = String(entry.seo_title || entry.title || '').trim()
  return {
    ...result,
    title: title ? (name ? `${title} | ${name}` : title) : name,
    description: String(entry.seo_description || '').trim() || result.description,
  }
}
