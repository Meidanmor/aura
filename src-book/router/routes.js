import { extraLangs, mainLang, prefixOf } from 'src/i18n/lang.js'

/**
 * Openly Bookings: the pages of a business's booking site. Replaces src/router/routes.js in the
 * bookings build (no shop, cart, checkout, account or blog). The pages themselves are the store's:
 * the home page and the owner's pages (Store builder sections), and the booking page from the link
 * in a booking's emails and text messages.
 */
const BookLayout = () => import('../layouts/BookLayout.vue')

const pages = (suffix = '') => {
  const named = (name) => name + suffix
  return [
    { path: '', name: named('home'), component: () => import('pages/IndexPage.vue') },
    // A booking from the link in its emails / text messages (?k=key): see, move or cancel it.
    { path: 'booking/:id(\\d+)', name: named('booking'), component: () => import('pages/BookingPage.vue') },
    // Phase 3: paying for a booking (a paid service booked here, or a payment link from the business).
    { path: 'pay/:ref(\\d+-[a-f0-9]{32})', name: named('pay'), component: () => import('../pages/PayPage.vue') },
    // The stop link in news and offers, or a sign-up to confirm.
    { path: 'n/:token([\\w-]+)', name: named('news'), component: () => import('pages/NewsPage.vue') },
    // The customer's bookings (phase 4: signed in by an email link or an SMS code).
    { path: 'my-bookings', name: named('my-bookings'), component: () => import('../pages/MyBookingsPage.vue') },
    // The accessibility statement (the bottom line and the accessibility panel link it), written from the business's details.
    { path: 'accessibility-statement', name: named('accessibility-statement'), component: () => import('../pages/A11yStatementPage.vue') },
    // The business's own pages (/about, /prices…; older businesses: no new ones since owner test round 1), and the Not found page.
    { path: ':pagePath(.+)', name: named('custom-page'), component: () => import('pages/CustomPage.vue') },
  ]
}

const routes = () => [
  {
    path: '/',
    component: BookLayout,
    meta: { lang: mainLang() },
    children: pages(),
  },
  ...extraLangs().map((code) => ({
    path: `/${prefixOf(code)}`,
    component: BookLayout,
    meta: { lang: code },
    children: pages(`@${code}`),
  })),
]

export default routes
