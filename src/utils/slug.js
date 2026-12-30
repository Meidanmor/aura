// Slugs come encoded from the API ("%d7%98…") and decoded from the
// router ("טבעות"): compare them decoded.
export function plainSlug(s = '') {
  try { return decodeURIComponent(String(s)).toLowerCase() } catch { return String(s).toLowerCase() }
}

export function sameSlug(a = '', b = '') {
  return plainSlug(a) === plainSlug(b)
}

/**
 * A product's address on this storefront. Never the permalink's own path: it's WordPress's, and a store on the shared
 * backend has its name in it ("/bagina/product/<slug>/": a 404 here, owner 2026-12-30).
 */
export function productPath(product) {
  const slug = slugOfPermalink(String(product?.permalink || '').split(/[?#]/)[0]) || String(product?.slug || '').split('/').filter(Boolean).pop() || ''
  return slug ? `/product/${slug}` : ''
}

/** The product's slug from its permalink (".../product/<slug>/"). */
export function slugOfPermalink(permalink = '') {
  const match = String(permalink).match(/product\/([^/]+)\/?$/)
  return match ? match[1] : ''
}
