/**
 * Search on a website: blog posts only. Replaces src/api/search.js (products and categories from WooCommerce),
 * whatever kinds the Search block asks for.
 */
import { fetchBlogList } from 'src/api/blog.js'

export const SEARCH_TYPES = ['posts']
export const searchTypes = () => ['posts']
export const productPath = () => '/'

export async function search(q, types, limit = 5, signal = undefined) {
  const out = { products: [], categories: [], posts: [], totals: { products: 0, posts: 0 } }
  const term = String(q || '').trim().slice(0, 100)
  if (term.length < 2) return out
  try {
    const res = await fetchBlogList({ search: term, perPage: limit }, '', { signal })
    out.posts = res?.posts || []
    out.totals.posts = res?.total || out.posts.length
  } catch {
    // no results
  }
  return out
}
