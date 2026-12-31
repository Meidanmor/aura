import { defineRouter } from '#q-app/wrappers'
import { createRouter, createMemoryHistory, createWebHistory, createWebHashHistory } from 'vue-router'
import routes from './routes'
import { initSwUpdates } from 'src/services/sw-updates'
import { isEditorMode, isRevealPreview, keepPreviewParams } from 'src/utils/config-loader'
import { currentLang, isExtraLang, langFromPath, withLang } from 'src/i18n/lang.js'
import { shopGate } from 'src/utils/shop-mode.js'
import { scrollPositionFor } from 'src/composables/useAnchorSpy.js'
import { installPageMotion, pageGap, pageMoving, pageScrollTarget } from 'src/utils/page-motion.js'
import { installRouteFocus } from 'src/utils/route-focus.js'
import { installScrollMemory, placeAfterRefresh, settleAt } from 'src/utils/scroll-memory.js'

/**
 * On a page of an extra language, every link and navigation stays in it:
 * '/cart' becomes '/en/cart', and { name: 'products' } the language's own
 * 'products@en'. Addresses that already name a language are left alone (the
 * language switcher).
 */
function localize(router, to) {
  const lang = currentLang()
  if (!isExtraLang(lang)) return to
  const local = (path) => (typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') && langFromPath(path) !== lang && !path.startsWith('/auth/') ? withLang(path, lang) : path)
  if (typeof to === 'string') return local(to)
  if (!to || typeof to !== 'object') return to
  if (typeof to.name === 'string' && !to.name.includes('@') && router.hasRoute(`${to.name}@${lang}`)) return { ...to, name: `${to.name}@${lang}` }
  if (typeof to.path === 'string') return { ...to, path: local(to.path) }
  return to
}

/*
 * If not building with SSR mode, you can
 * directly export the Router instantiation;
 *
 * The function below can be async too; either use
 * async/await or return a Promise which resolves
 * with the Router instance.
 */

export default defineRouter(function (/* { store, ssrContext } */) {
  const createHistory = process.env.SERVER
    ? createMemoryHistory
    : (process.env.VUE_ROUTER_MODE === 'history' ? createWebHistory : createWebHashHistory)

  const Router = createRouter({
    scrollBehavior: (to, from, savedPosition) => {
      // With a page animation (Branding → Moving between pages) the window only scrolls
      // between its two halves: the old page is gone, the new one is in place but not shown
      // yet. So the scroll is never seen (src/utils/page-motion.js).
      if (pageMoving()) {
        return pageGap().then(() => {
          if (savedPosition) return settleAt(savedPosition.top)
          if (to.hash && to.hash !== '#') return scrollPositionFor(to.hash)
          return { left: 0, top: 0 }
        })
      }

      // 0. The first page of this load: after a refresh, back to where the shopper was (src/utils/scroll-memory.js:
      // the router's own saved place is an old one there).
      if (!from.matched.length && !isEditorMode()) {
        const place = placeAfterRefresh(savedPosition)
        if (place !== null) return place
        savedPosition = null
      }

      // 1. If user clicked "Back" or "Forward", restore exactly where they were
      // (and stay there while products that load a moment later make the page longer).
      if (savedPosition) {
        return settleAt(savedPosition.top)
      }

      // A link to a section of a page ("/#contact"): to that section, below a header that stays on screen.
      if (to.hash && to.hash !== '#') {
        return scrollPositionFor(to.hash)
      }

      // 2. If we are navigating to the EXACT same path (e.g., just changing a query ?color=red)
      // do not scroll to the top.
      if (to.path === from.path) {
        return false
      }

      // 3. For all other navigations (new links), to the top: smoothly, or right away
      // (the owner's choice in Branding → Moving between pages; always right away with a
      // page animation). A tiny timeout lets the new content start rendering first.
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve(pageScrollTarget())
        }, 10)
      })
    },
    routes: routes(),
    history: createHistory(process.env.VUE_ROUTER_BASE)
  })

  // Links (RouterLink resolves) and navigations keep the page's language.
  for (const method of ['resolve', 'push', 'replace']) {
    const original = Router[method].bind(Router)
    Router[method] = (to, ...rest) => original(localize(Router, to), ...rest)
  }

  // Another language is another app (its own texts and store answers): load it fresh.
  if (process.env.CLIENT) {
    Router.beforeEach((to, from) => {
      const lang = to.meta?.lang || langFromPath(to.path)
      if (from.matched.length && lang !== currentLang()) {
        window.location.assign(keepPreviewParams(to.fullPath))
        return false
      }
    })
  }

  // Sell online off, "Go to the home page" (the server answers a redirect for page loads: MainLayout).
  if (process.env.CLIENT) {
    Router.beforeEach((to) => {
      if (shopGate(to.path) === 'home') return withLang('/', langFromPath(to.path))
    })
  }

  // Branding → Moving between pages: the page animation around each move to another page.
  if (process.env.CLIENT) installPageMotion(Router)

  // Where the shopper is on the page, for a refresh.
  if (process.env.CLIENT && !isEditorMode()) installScrollMemory(Router)

  // Screen readers: after a move to another page, focus goes to its heading and its title is said.
  if (process.env.CLIENT) installRouteFocus(Router, { skip: isEditorMode })

  // --- Start Preview Lock Logic ---
  Router.beforeEach((to, from, next) => {
    // Shop Builder's Live Preview iframe (?qwoo_editor=1) shows one page;
    // clicking around inside it would drop the editor params.
    const isPreview = to.query.qwoo_editor === '1' || from.query.qwoo_editor === '1';

    if (isPreview) {
      // Allow the initial load (when there is no 'from' name or path is just root)
      if (!from.name && from.fullPath === '/') {
        return next();
      }

      // The dashboard's "Here's your store" frame may move around the store: a full page load with its params.
      if (process.env.CLIENT && isRevealPreview()) {
        window.location.assign(keepPreviewParams(to.fullPath));
        return next(false);
      }

      // Block all other manual clicks/navigation inside the iframe
      console.warn('Navigation blocked: Iframe is in Preview Mode');
      return next(false);
    }

    next();
  });
  // --- End Preview Lock Logic ---

  // Pick up a newer service worker (and its updated JSON) before route
  // changes. Not in the Shop Builder iframe, which gets data via postMessage.
  if (process.env.CLIENT && !isEditorMode()) initSwUpdates(Router)

  return Router
})