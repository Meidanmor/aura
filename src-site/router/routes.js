import { extraLangs, mainLang, prefixOf } from 'src/i18n/lang.js'

/**
 * The pages of a website without a store: replaces src/router/routes.js in the website build. The same pages as
 * the store's, without the shop, checkout, account, course and payment ones: those addresses are "Page not found"
 * (CustomPage says so for an address the owner has no page at).
 */
const MainLayout = () => import('layouts/MainLayout.vue')

const pages = (suffix = '') => {
  const named = (name) => name + suffix
  return [
    { path: '', component: () => import('pages/IndexPage.vue') },
    // A booking from the link in its emails (?k=key): see, move or cancel it.
    { path: 'booking/:id(\\d+)', name: named('booking'), component: () => import('pages/BookingPage.vue') },
    // The stop link in emails, or a sign-up to confirm.
    { path: 'n/:token([\\w-]+)', name: named('news'), component: () => import('pages/NewsPage.vue') },
    { path: 'blog', name: named('blog'), component: () => import('pages/BlogPage.vue') },
    { path: 'blog/category/:category', name: named('blog-category'), component: () => import('pages/BlogPage.vue') },
    { path: 'blog/author/:author', name: named('blog-author'), component: () => import('pages/BlogPage.vue') },
    { path: 'blog/authors', name: named('blog-authors'), component: () => import('pages/AuthorsPage.vue') },
    { path: 'blog/:slug', name: named('blog-post'), component: () => import('pages/BlogPostPage.vue') },
    { path: 'search', name: named('search'), component: () => import('pages/SearchPage.vue') },
    { path: 'accessibility-statement', name: named('accessibility-statement'), component: () => import('pages/AccessibilityStatementPage.vue') },
    // The owner's own pages (/about, /about/team…).
    { path: ':pagePath(.+)', name: named('custom-page'), component: () => import('pages/CustomPage.vue') },
    { path: ':catchAll(.*)*', component: () => import('pages/ErrorNotFound.vue') },
  ]
}

const routes = () => [
  { path: '/', component: MainLayout, meta: { lang: mainLang() }, children: pages() },
  ...extraLangs().map((code) => ({ path: `/${prefixOf(code)}`, component: MainLayout, meta: { lang: code }, children: pages(`@${code}`) })),
]

export default routes
