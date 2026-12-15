/**
 * A file that script reads (a 3D model, a video drawn on a canvas) must come from this address: on the store's own
 * address it would need CORS. A file in the store's uploads folder is read through this storefront's
 * /wp-content/uploads instead (src-ssr/uploads.js). Published designs usually already say so; the previews carry the
 * store's address. A demo on the shared backend has its sub-site folder first (/<site>/wp-content/uploads/sites/<id>/…):
 * the part from /wp-content/uploads/ on is what this storefront serves.
 */
export function uploadsHere(url, ext = /\.(glb|mp4|m4v|webm|mov)$/i) {
  if (typeof window === 'undefined' || !url) return url || ''
  try {
    const u = new URL(url, location.href)
    const at = u.pathname.indexOf('/wp-content/uploads/')
    if (u.origin !== location.origin && at >= 0 && ext.test(u.pathname)) return u.pathname.slice(at) + u.search
  } catch { /* not an address */ }
  return url
}
