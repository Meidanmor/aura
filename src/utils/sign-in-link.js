/**
 * Where a "Sign in or create an account" link goes (the cashback lines' Sign-in Link field):
 * empty = My account; a store path = a router link; "#popup:…" or another address = a plain link
 * (popups.js opens "#popup:" links on click). Returns { is, attrs } for <component :is v-bind>.
 */
export function signInLink(url) {
  const u = String(url || '').trim()
  if (!u) return { is: 'router-link', attrs: { to: '/my-account' } }
  if (u.startsWith('/') && !u.startsWith('//')) return { is: 'router-link', attrs: { to: u } }
  return { is: 'a', attrs: { href: u } }
}
