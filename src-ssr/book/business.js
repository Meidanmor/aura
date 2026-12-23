/**
 * Openly Bookings: the business's details for AI search tools and Google (owner, 2026-12-22), in the shape
 * api/_business.js reads: from the platform's bk/appointments/info (opening hours, contact details, address)
 * and bk/appointments/services, kept 5 minutes per business. The homepage's schema.org data reads it through
 * globalThis.__QWOO_BUSINESS (tenant.js); /__llms (server.js) writes /llms.txt from it.
 */
import { here } from './tenant.js'
import { bkJson } from './platform.js'
import { llmsText, normBusiness } from '../../api/_business.js'

const KEEP_MS = 5 * 60000
const kept = new Map() // host -> { at, raw }

/** The request's business details (raw shape), or null when the platform didn't answer. */
export async function bookBusiness() {
  const ctx = here()
  const t = ctx?.tenant
  if (!t) return null
  const hit = kept.get(t.host)
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.raw
  let raw = null
  try {
    const [info, list] = await Promise.all([
      bkJson('appointments/info', t.host, { timeout: 4000 }),
      bkJson(`appointments/services?lang=${encodeURIComponent(t.lang || '')}`, t.host, { timeout: 4000 }),
    ])
    const i = info.status === 200 && info.data && typeof info.data === 'object' ? info.data : null
    const s = list.status === 200 && list.data && typeof list.data === 'object' ? list.data : null
    if (i || s) {
      const front = String(t.front || '').replace(/\/+$/, '')
      const page = front ? `${front}/#book` : ''
      const c = i?.contact || {}
      raw = {
        lang: t.lang,
        phone: c.phone || '',
        email: c.email || '',
        whatsapp: c.whatsapp || '',
        address: c.address || '',
        currency: s?.currency || '',
        // A booking site sells nothing in a shop.
        shop: { sells: false, shows: false },
        booking: s?.enabled === false ? null : {
          url: page,
          hours: Array.isArray(i?.week) ? i.week : null,
          services: (Array.isArray(s?.services) ? s.services : []).filter((x) => x && !x.hidden).map((x) => ({
            name: x.name, description: x.description, duration: x.duration, price: x.price, url: page,
          })),
        },
      }
    }
  } catch (e) {
    console.error('[bk] business', e?.message || e)
  }
  if (kept.size > 2000) kept.clear()
  kept.set(t.host, { at: Date.now(), raw })
  return raw
}

/** /llms.txt for the request's business (served at /__llms; api/llms.js asks for it). */
export async function bookLlms(req) {
  const ctx = here()
  const t = ctx?.tenant
  const site = ctx?.site || {}
  const front = String(t?.front || '').replace(/\/+$/, '')
  const host = String(req.headers.host || '').split(',')[0].trim()
  const siteUrl = front || (host ? `https://${host}` : '')
  const raw = await bookBusiness()
  const b = normBusiness(raw || { lang: t?.lang }, { name: site.name || t?.name || '', description: site.description || '', url: siteUrl ? `${siteUrl}/` : '' })
  return llmsText(b, { siteUrl })
}
