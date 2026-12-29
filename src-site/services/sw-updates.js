/**
 * A website has no service worker: replaces src/services/sw-updates.js. What stays: after a new version of the
 * website's app, a tab that still runs the old one opens the next page fresh instead of failing. And a service
 * worker left from a store on this address is asked to update, which removes it (build-config.js writeGoodbyeWorker).
 */
export const JSON_UPDATED_EVENT = 'qwoo:json-updated'

let initialized = false

export function initSwUpdates(router) {
  if (initialized || typeof window === 'undefined') return
  initialized = true

  navigator.serviceWorker?.getRegistrations?.()
    .then((list) => list.forEach((r) => r.update().catch(() => {})))
    .catch(() => {})

  const KEY = 'qwoo:chunk-reload'
  router.onError((err, to) => {
    if (!/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(err?.message || '') || !to?.fullPath) return
    try {
      if (sessionStorage.getItem(KEY) === to.fullPath) return
      sessionStorage.setItem(KEY, to.fullPath)
    } catch { /* storage unavailable */ }
    // Only ever a page on this site ("//other.site" would be read as another host).
    let target
    try {
      target = new URL(to.fullPath, window.location.origin)
    } catch {
      return
    }
    if (target.origin === window.location.origin) window.location.assign(target.href)
  })
  router.afterEach(() => {
    try { sessionStorage.removeItem(KEY) } catch { /* storage unavailable */ }
  })
}
