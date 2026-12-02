/**
 * App icons and the favicon keep fixed names (/icons/favicon-32x32.png, /favicon.ico…), so their links
 * carry a short tag of the file's content (?v=…): a new icon is a new address, and an address with the
 * right tag can be kept for good. Used by the page head (middlewares/render.js), the app manifest and
 * the file answers (site-content.js, book/site-content.js), the same for every store, demo and business.
 */
import { createHash } from 'node:crypto'

/** The tag of a published file ({ sha } in a store's version, { media } for a booking business's icon). */
export function iconTag(file) {
  const key = String(file?.sha || file?.media || '')
  return key ? createHash('sha1').update(key).digest('hex').slice(0, 12) : ''
}

/** "/icons/x.png?v=tag" (just the path when the file has nothing to tag). */
export function iconHref(path, file) {
  const tag = iconTag(file)
  return tag ? `${path}?v=${tag}` : path
}

/** The request asked for this exact file (its ?v= matches): the answer can be kept for a year. */
export function iconTagMatches(req, file) {
  const v = req?.query?.v
  return typeof v === 'string' && v !== '' && v === iconTag(file)
}
