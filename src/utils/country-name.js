import { currentLocale } from 'src/i18n/index.js'

/**
 * A country code ("IL") as the shopper reads it, in the page's language ("ישראל" / "Israel").
 * Anything that isn't a two-letter code is shown as it is.
 */
export function countryName(code) {
  const c = String(code || '').trim()
  if (!/^[A-Za-z]{2}$/.test(c)) return c
  try {
    return new Intl.DisplayNames([currentLocale() || 'en', 'en'], { type: 'region' }).of(c.toUpperCase()) || c
  } catch {
    return c
  }
}
