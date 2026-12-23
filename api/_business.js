/**
 * What a business is, for AI search tools and Google (owner, 2026-12-22): one shape for the store build (the
 * store's homepage SEO answer, `business`: Qwoo_Seo::business()) and the Openly Bookings build (the platform's
 * bk/appointments/info + services: src-ssr/book/business.js), written two ways:
 *   - businessLd(): schema.org data for the homepage (LocalBusiness with opening hours and services while
 *     bookings are on, else Store / OnlineStore), used by src-ssr/middlewares/render.js;
 *   - llmsText(): /llms.txt, with the business details, the opening hours, the services and the shop apart, in
 *     the site's own language (api/llms.js, and the bookings server's /__llms).
 * Plain JS with no imports: api/* functions and the server bundle both use it.
 *
 * Normalised shape:
 *   { name, description, url, logo, lang, phone, email, whatsapp,
 *     address: { street, city, postcode, country } | null, country, currency,
 *     shop: { sells, shows } | null, serviceProducts: [ids],
 *     booking: { url, hours: [7 × [[from, to] minutes]], services: [{ name, description, duration, price, url }] } | null }
 */

const str = (v, n = 500) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '')
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v)

/** Any answer (store or bookings) → the normalised shape, or null when there's nothing to say. */
export function normBusiness(raw, base = {}) {
  if (!raw || typeof raw !== 'object') raw = {}
  const a = raw.address
  let address = null
  if (a && typeof a === 'object' && str(a.street)) {
    address = { street: str(a.street, 200), city: str(a.city, 100), postcode: str(a.postcode, 20), country: str(a.country, 2) }
  } else if (typeof a === 'string' && str(a)) {
    address = { street: str(a, 200), city: '', postcode: '', country: str(raw.country, 2) }
  }
  const b = raw.booking && typeof raw.booking === 'object' ? raw.booking : null
  const hours = b && Array.isArray(b.hours)
    ? Array.from({ length: 7 }, (_, d) => (Array.isArray(b.hours[d]) ? b.hours[d] : [])
      .filter((r) => Array.isArray(r) && Number.isFinite(+r[0]) && Number.isFinite(+r[1]) && +r[1] > +r[0])
      .map((r) => [+r[0], Math.min(1440, +r[1])]))
    : null
  return {
    name: str(base.name || raw.name, 200),
    description: str(base.description || raw.description, 600),
    url: str(base.url || raw.url, 300),
    logo: str(base.logo || raw.logo, 500),
    lang: str(raw.lang || base.lang, 5) || 'en',
    phone: str(raw.phone, 40),
    email: str(raw.email, 190),
    whatsapp: str(raw.whatsapp, 40).replace(/\D/g, ''),
    address,
    country: str(raw.country, 2),
    currency: str(raw.currency, 3),
    shop: raw.shop && typeof raw.shop === 'object' ? { sells: !!raw.shop.sells, shows: !!raw.shop.shows } : null,
    serviceProducts: Array.isArray(raw.service_products) ? raw.service_products.map(Number).filter(Boolean) : [],
    booking: b
      ? {
          url: str(b.url, 300),
          hours: hours && hours.some((d) => d.length) ? hours : null,
          services: (Array.isArray(b.services) ? b.services : []).slice(0, 60).map((s) => ({
            name: str(s?.name, 200),
            description: str(s?.description, 300),
            duration: num(s?.duration),
            price: num(s?.price) > 0 ? num(s.price) : null,
            url: str(s?.url, 500),
          })).filter((s) => s.name),
        }
      : null,
  }
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const hm = (m) => (m >= 1440 ? '23:59' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
const money = (amount, currency) => (amount === null || !currency ? undefined : (Math.round(amount * 100) / 100).toFixed(2))

/** schema.org data for the homepage (replaces the plain Organization). */
export function businessLd(b) {
  const type = b.booking ? 'LocalBusiness' : b.address ? 'Store' : 'OnlineStore'
  const out = { '@context': 'https://schema.org', '@type': type, name: b.name, url: b.url }
  if (b.description) out.description = b.description
  if (b.logo) { out.logo = b.logo; out.image = b.logo }
  if (b.phone) out.telephone = b.phone
  if (b.email) out.email = b.email
  if (b.address) {
    out.address = {
      '@type': 'PostalAddress',
      streetAddress: b.address.street,
      ...(b.address.city ? { addressLocality: b.address.city } : {}),
      ...(b.address.postcode ? { postalCode: b.address.postcode } : {}),
      ...((b.address.country || b.country) ? { addressCountry: b.address.country || b.country } : {}),
    }
  }
  if (b.booking?.hours) {
    out.openingHoursSpecification = []
    b.booking.hours.forEach((ranges, d) => {
      for (const [from, to] of ranges) {
        out.openingHoursSpecification.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: `https://schema.org/${DAYS[d]}`, opens: hm(from), closes: hm(to) })
      }
    })
  }
  if (b.booking?.services.length) {
    out.hasOfferCatalog = {
      '@type': 'OfferCatalog',
      name: b.lang === 'he' ? 'שירותים' : 'Services',
      itemListElement: b.booking.services.map((s) => ({
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: s.name,
          ...(s.description ? { description: s.description } : {}),
          ...(s.url ? { url: s.url } : {}),
        },
        ...(s.price !== null && b.currency ? { price: money(s.price, b.currency), priceCurrency: b.currency } : {}),
      })),
    }
  }
  if (b.booking?.url) {
    out.potentialAction = { '@type': 'ReserveAction', target: b.booking.url, name: b.lang === 'he' ? 'קביעת תור' : 'Book an appointment' }
  }
  return out
}

/* ---------------- /llms.txt ---------------- */

const WORDS = {
  en: {
    details: 'Business details', address: 'Address', phone: 'Phone', whatsapp: 'WhatsApp', email: 'Email', site: 'Website', book: 'Book online',
    hours: 'Opening hours', closed: 'Closed', services: 'Services (book an appointment)', shop: 'Shop', all: 'All products', cats: 'Categories',
    products: 'Products', pages: 'Pages', home: 'Home', min: 'min', note: 'Opening hours are the hours appointments can be booked.',
    both: 'Book an appointment online, or buy in the online shop.', bookOnly: 'Book an appointment online.', shopOnly: 'An online shop.',
    catalog: 'Products are shown here; they are not sold online.',
  },
  he: {
    details: 'פרטי העסק', address: 'כתובת', phone: 'טלפון', whatsapp: 'וואטסאפ', email: 'אימייל', site: 'אתר', book: 'קביעת תור אונליין',
    hours: 'שעות פתיחה', closed: 'סגור', services: 'שירותים (קביעת תור)', shop: 'חנות', all: 'כל המוצרים', cats: 'קטגוריות',
    products: 'מוצרים', pages: 'עמודים', home: 'דף הבית', min: 'דקות', note: 'שעות הפתיחה הן השעות שבהן אפשר לקבוע תור.',
    both: 'אפשר לקבוע תור אונליין, וגם לקנות בחנות האונליין.', bookOnly: 'אפשר לקבוע תור אונליין.', shopOnly: 'חנות אונליין.',
    catalog: 'המוצרים מוצגים כאן, אבל לא נמכרים אונליין.',
  },
}

const plain = (html, max = 160) => {
  const text = String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max).trim()}…` : text
}

function priceText(amount, currency, lang) {
  if (amount === null || amount === undefined || !currency) return ''
  try {
    return new Intl.NumberFormat(lang === 'he' ? 'he-IL' : lang, { style: 'currency', currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount).replace(/[\u200e\u200f\u061c]/g, '').replace(/\s+/g, ' ')
  } catch {
    return `${amount} ${currency}`
  }
}

function dayName(d, lang) {
  try { return new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : lang, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + d))) } catch { return DAYS[d] }
}

/**
 * The /llms.txt text. products / categories: the store's published lists (data/*.json; empty for bookings).
 * The products that are services are left out of the products (they're listed with the services).
 */
export function llmsText(b, { siteUrl, products = [], categories = [] }) {
  const w = WORDS[b.lang] || WORDS.en
  const lines = []
  const add = (...l) => lines.push(...l)
  const svc = new Set(b.serviceProducts)
  const goods = b.shop?.shows === false ? [] : products.filter((p) => p && !svc.has(Number(p.id)))
  const services = b.booking?.services || []

  add(`# ${b.name || siteUrl}`, '')
  if (b.description) add(`> ${b.description}`, '')
  const intro = services.length && goods.length ? w.both : services.length ? w.bookOnly : goods.length ? w.shopOnly : ''
  if (intro) add(intro, '')

  const details = []
  if (b.address) details.push(`- ${w.address}: ${[b.address.street, b.address.city].filter(Boolean).join(', ')}`)
  if (b.phone) details.push(`- ${w.phone}: ${b.phone}`)
  if (b.whatsapp) details.push(`- ${w.whatsapp}: https://wa.me/${b.whatsapp}`)
  if (b.email) details.push(`- ${w.email}: ${b.email}`)
  details.push(`- ${w.site}: ${b.url || `${siteUrl}/`}`)
  if (b.booking?.url) details.push(`- ${w.book}: ${b.booking.url}`)
  add(`## ${w.details}`, ...details, '')

  if (b.booking?.hours) {
    add(`## ${w.hours}`)
    b.booking.hours.forEach((ranges, d) => {
      add(`- ${dayName(d, b.lang)}: ${ranges.length ? ranges.map(([f, t]) => `${hm(f)}–${hm(t)}`).join(', ') : w.closed}`)
    })
    add('', w.note, '')
  }

  if (services.length) {
    add(`## ${w.services}`)
    for (const s of services) {
      const facts = [s.duration ? `${s.duration} ${w.min}` : '', priceText(s.price, b.currency, b.lang)].filter(Boolean).join(' · ')
      const text = [facts, s.description].filter(Boolean).join('. ')
      add(`- ${s.url ? `[${s.name}](${s.url})` : s.name}${text ? `: ${text}` : ''}`)
    }
    add('')
  }

  if (goods.length) {
    add(`## ${w.shop}`)
    if (b.shop && !b.shop.sells) add(w.catalog, '')
    add(`- [${w.all}](${siteUrl}/products)`, '')
    const cats = categories.filter((c) => c && c.slug !== 'uncategorized' && Number(c.count) > 0)
    if (cats.length) {
      add(`### ${w.cats}`, ...cats.map((c) => `- [${plain(c.name, 100)}](${siteUrl}/product-category/${c.slug})`), '')
    }
    add(`### ${w.products}`)
    for (const p of goods) {
      const unit = Number(p.prices?.currency_minor_unit ?? 2)
      const raw = p.prices?.price_range ? p.prices.price_range.min_amount : p.prices?.price
      const price = b.shop?.sells === false || raw === undefined || raw === '' ? '' : priceText(Number(raw) / 10 ** unit, p.prices?.currency_code, b.lang)
      const summary = plain(p.short_description) || plain(p.description)
      const text = [price, summary].filter(Boolean).join('. ')
      add(`- [${plain(p.name, 200)}](${siteUrl}/product/${p.slug})${text ? `: ${text}` : ''}`)
    }
    add('')
  }

  add(`## ${w.pages}`, `- [${w.home}](${siteUrl}/)`)
  if (b.booking?.url && b.booking.url.replace(/\/+$/, '') !== siteUrl) add(`- [${w.book}](${b.booking.url})`)
  return lines.join('\n').trim() + '\n'
}
