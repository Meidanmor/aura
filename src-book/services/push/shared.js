/**
 * Openly Bookings: replaces src/services/push/shared.js in the bookings build. Everything is the store's
 * own except getPushConfig(): there's no store backend to ask (qwoo/v1/pwa/config). The customers' own
 * alerts (phase 4) go through src-book/services/bk-customer.js, not the store's push code, so no key here; "add to home screen"
 * follows the business's app settings (tenant app.installs, in window.__QWOO_SITE__.install).
 */
export * from 'src/services/push/shared.js'

let configPromise = null
export function getPushConfig() {
  if (!configPromise) {
    const site = typeof window === 'undefined' ? null : window.__QWOO_SITE__
    const on = !!site?.install
    configPromise = Promise.resolve({
      key: '',
      ask: { when: 'views', views: 3, seconds: 20, texts: null },
      notifyMe: false,
      backForm: false,
      backPush: false,
      backEmail: false,
      backWa: false,
      backSms: false,
      // The second-visit ask and My bookings (phase 4: "account"); after booking, BkAfterBook asks itself.
      install: on ? { on: true, thanks: false, repeat: true, account: true } : { on: false },
    })
  }
  return configPromise
}
