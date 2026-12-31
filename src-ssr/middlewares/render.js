// ssr-src/middlewares/render.js
import { defineSsrMiddleware } from '#q-app/wrappers'
import { BACKEND_USER_AGENT, clientIp } from '../uploads.js'
import { randomBytes } from 'crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
//import { readFileSync } from 'node:fs'
//import { join } from 'node:path'
import branding from '../../public/config/branding.json' // adjust path as needed
import { onColor, ON_COLORS } from '../../src/utils/on-color.js'
import { allLangs, isExtraLang, langFromPath, mainLang, stripLang, withLang } from '../../src/i18n/lang.js'
import { LANGUAGES } from '../../src/i18n/index.js'
import { clientSite, originOf, siteGallery, siteVisibility } from '../site-content.js'
import { SHARED_KEYS, sharedScriptPath, sharedState, stateJson } from '../shared-state.js'
import { cacheablePath, cachedAnswer } from '../api-cache.js'
import { brandFontPreloads, brandFontsCss } from '../../src/utils/brand-fonts.js'
import { contentSecurityPolicy, pageCode } from '../custom-code.js'
import { A11Y_HEAD_SCRIPT } from '../../src/utils/a11y-prefs.js'
import { EARLY_SCROLL_SCRIPT } from '../../src/utils/scroll-memory.js'
// The store's backend, read per request (one store per deployment; each request's demo in the demos build).
import { PER_REQUEST, backendUrl, proxySecret, fallbackName } from '../backend.js'
import { iconHref } from '../icon-tag.js'
import { businessLd, normBusiness } from '../../api/_business.js'

/*
 * The language of each page being rendered (an extra language lives under
 * its prefix, /en/…). Requests in different languages render at the same
 * time, so it's kept per request (src/i18n/lang.js reads it), and the
 * server's own calls to the store's API say which language they want.
 */
const langStore = globalThis.__QWOO_LANG_ALS || (globalThis.__QWOO_LANG_ALS = new AsyncLocalStorage())
if (!globalThis.__QWOO_FETCH_LANG) {
    globalThis.__QWOO_FETCH_LANG = true
    const original = globalThis.fetch
    globalThis.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url || ''
        if (url.includes('/wp-json/')) {
            const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined))
            const { lang, ua, ip, origin } = langStore.getStore() || {}
            if (isExtraLang(lang)) headers.set('X-Qwoo-Lang', lang)
            // The visitor's own browser name, for the store (see server.js).
            if (ua) headers.set('X-Qwoo-Client-UA', ua)
            // Photo addresses on this domain (server.js serves /wp-content/uploads).
            headers.set('X-Qwoo-Uploads', '1')
            headers.set('User-Agent', BACKEND_USER_AGENT)
            // The page's calls to its own /wp-json go straight to the store, signed like the proxy in
            // server.js signs them: through the public address each one went out to Vercel's edge and
            // ran this function a second time before reaching the store.
            const BACKEND = backendUrl()
            const PROXY_SECRET = proxySecret()
            if (BACKEND && PROXY_SECRET && origin && typeof input !== 'object' && url.startsWith(`${origin}/wp-json/`)) {
                headers.set('X-Proxy-Secret', PROXY_SECRET)
                // The visitor's real address, for the store's rate limits (uploads.js clientIp).
                if (ip) headers.set('X-Qwoo-Client-IP', ip)
                const path = url.slice(origin.length)
                const call = () => original(BACKEND + path, { ...init, headers })
                // The store's public answers, kept until something changes on the store (api-cache.js).
                if ((!init?.method || init.method === 'GET') && cacheablePath(path)) return cachedAnswer(path, isExtraLang(lang) ? lang : '', call)
                return call()
            }
            return original(input, { ...init, headers })
        }
        return original(input, init)
    }
}

// Pages that exist in every language (products, categories, the shop and
// the homepage): they list their other-language versions for search engines.
const SHARED_TYPES = ['home', 'product', 'product_cat', 'product_archive']

function alternateLinks(ssrContext, req) {
    if (allLangs().length < 2 || !SHARED_TYPES.includes(ssrContext.seoData?.type)) return ''
    const seo = ssrContext.seoData
    let origin = `https://${req.headers.host}`
    try {
        if (seo.canonical) origin = new URL(seo.canonical).origin
    } catch {
        // the request's own address
    }
    const path = stripLang(req.path || '/')
    const href = (code) => origin + withLang(path, code)
    const escape = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
    return [...allLangs().map((code) => [code, href(code)]), ['x-default', href(mainLang())]]
        .map(([code, url]) => `<link rel="alternate" hreflang="${code}" href="${escape(url)}">`)
        .join('')
}


// The only origins ever allowed to embed this site in an iframe: the WP
// backend itself and, optionally, the store platform's owner dashboard
// (QWOO_EDITOR_ORIGIN). Derived from server config (the backend: this request's, src-ssr/backend.js),
// never trusted from the request — a client-supplied admin_origin query param is only ever used
// to CHECK AGAINST these, never to set the policy directly.
const originOfUrl = (value) => {
    try {
        return value ? new URL(value).origin : ''
    } catch (err) {
        console.warn('[render] Not a valid URL — live-preview framing stays disabled for it:', value + err)
        return ''
    }
}
const EDITOR_ORIGIN = originOfUrl(process.env.QWOO_EDITOR_ORIGIN || '')
const backendOrigins = new Map()
/** The backend's origin (a demo sub-site's backend has a folder: https://demos.<backend>/forme → its origin). */
const backendOrigin = () => {
    const backend = backendUrl()
    if (!backendOrigins.has(backend)) backendOrigins.set(backend, originOfUrl(backend))
    return backendOrigins.get(backend)
}
/** The store's public settings, sent with each page (src/utils/site-env.js): one build can serve every store. */
globalThis.__QWOO_ENV = {
    google: process.env.VITE_GOOGLE_WEB_CLIENT_ID || '',
    push: process.env.VITE_VAPID_APP_PUBLIC_KEY || '',
    stripe: process.env.VITE_STRIPE_PUBLISHABLE_KEY || '',
}
const pageEnv = () => ({ ...globalThis.__QWOO_ENV, backend: PER_REQUEST ? '' : backendOrigin(), editor: EDITOR_ORIGIN })
const editorOrigins = () => [backendOrigin(), EDITOR_ORIGIN].filter(Boolean)

// A template's demo store (Vercel env QWOO_GALLERY=1, platform 0.197.0): the owner dashboard (QWOO_EDITOR_ORIGIN,
// never the backend) may show its public pages in a frame, for "Start from a template".
const GALLERY_DEMO = process.env.QWOO_GALLERY === '1'
const GALLERY_ORIGIN = (() => {
    try {
        return process.env.QWOO_EDITOR_ORIGIN ? new URL(process.env.QWOO_EDITOR_ORIGIN).origin : ''
    } catch {
        return ''
    }
})()

// The marketing site shows the demo stores in frames too (/start/, 2026-12-03). Its origins come from the dashboard's
// own: app.openly.co.il → https://openly.co.il and https://www.openly.co.il (no new setting, no build per store).
// QWOO_SITE_ORIGINS (space separated) replaces them; the local site dev server is added only in dev.
const siteFrameCache = new Map()
const siteFrameOrigins = (galleryOrigin) => {
    if (!siteFrameCache.has(galleryOrigin)) {
        let list = []
        if (process.env.QWOO_SITE_ORIGINS) {
            list = process.env.QWOO_SITE_ORIGINS.split(/\s+/).filter((o) => /^https:\/\/[a-z0-9.-]+$/i.test(o))
        } else {
            try {
                const u = new URL(galleryOrigin)
                if (u.protocol === 'https:' && u.hostname.startsWith('app.')) {
                    const site = u.hostname.slice(4)
                    list = [`https://${site}`, `https://www.${site}`]
                }
            } catch { /* none */ }
        }
        if (process.env.DEV) list.push('http://localhost:4321', 'http://127.0.0.1:4321')
        siteFrameCache.set(galleryOrigin, list.join(' '))
    }
    return siteFrameCache.get(galleryOrigin)
}

// Claude's and ChatGPT's pages and the frames they show an app's view in (MCP Apps).
// Keep in step with YFAI_View::FRAME_HOSTS in the yallaflow-ai plugin.
const AI_APP_FRAME_HOSTS = [
    'https://claude.ai', 'https://*.claude.ai', 'https://*.claudemcpcontent.com', 'https://*.claudeusercontent.com',
    'https://chatgpt.com', 'https://*.chatgpt.com', 'https://*.oaiusercontent.com',
]

// Pages that show one shopper's data (src/router/routes.js): cart, checkout, order received,
// My account, a booking, a pay link, password and review links, the sign-in callback.
const PERSONAL_PAGE_RE = /^\/(cart|checkout|thank-you|my-account|booking|pay|forgot-password|reset-password|review|auth)(\/|$)/

const isIgnoredRequest = (url) => {
    return (
        // Published files that don't exist (static files are served before
        // this): a page would load its config again and again from itself.
        url.startsWith('/config/') ||
        url.startsWith('/data/') ||
        url.startsWith('/.well-known') ||
        url.includes('devtools') ||
        url.endsWith('.map')
    )
}

const plainText = (html = '') => String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()

// Store API prices are in the currency's minor unit ("4550" = 45.50).
const money = (amount, prices) => {
    const unit = Number(prices?.currency_minor_unit ?? 2)
    const value = Number(amount)
    return Number.isFinite(value) ? (value / 10 ** unit).toFixed(unit) : undefined
}

/**
 * schema.org data for the page being rendered: the store (homepage), the
 * product with its price and stock, and the breadcrumb trail. Google uses
 * these for rich results (price, availability, breadcrumbs under the title).
 */
function structuredData(ssrContext, req) {
    const seo = ssrContext.seoData || {}
    const origin = seo.canonical ? new URL(seo.canonical).origin : `https://${req.headers.host}`
    const home = `${origin}/`
    const out = []
    const crumb = (items) => ({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, item: item.url })),
    })

    if (seo.type === 'home') {
        out.push({ '@context': 'https://schema.org', '@type': 'WebSite', name: seo.site_name || seo.title, url: home })
        // logo: the store's own logo (Qwoo_Seo::brand_image), not the share picture (a wide photo isn't a logo).
        const logo = seo.logo || seo.og_image
        // The business (address, phone, opening hours and services while bookings are on: api/_business.js): from the
        // store's answer, or the Openly Bookings server's (src-ssr/book/business.js). A store not updated yet: the name only.
        const raw = seo.business || globalThis.__QWOO_BUSINESS || null
        out.push(raw
            ? businessLd(normBusiness(raw, { name: seo.site_name || seo.title, description: seo.description, url: home, logo: seo.logo || '' }))
            : { '@context': 'https://schema.org', '@type': 'Organization', name: seo.site_name || seo.title, url: home, ...(logo ? { logo } : {}) })
    }

    const product = ssrContext.productData
    if (product?.id) {
        const prices = product.prices || {}
        const url = seo.canonical || `${origin}/product/${product.slug}`
        const range = prices.price_range
        const availability = product.is_in_stock === false ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock'
        const offers = range && range.min_amount !== range.max_amount
            ? { '@type': 'AggregateOffer', priceCurrency: prices.currency_code, lowPrice: money(range.min_amount, prices), highPrice: money(range.max_amount, prices), offerCount: product.variations?.length || undefined, availability }
            : { '@type': 'Offer', priceCurrency: prices.currency_code, price: money(range ? range.min_amount : prices.price, prices), availability, url }
        // A product that isn't sold at a price (Settings → Products with no price) offers nothing to Google.
        const zeroPrice = product.extensions?.qwoo?.zero_price
        // Nor does a sample product (the AI's prompt setup).
        const hasOffer = (!zeroPrice || zeroPrice.action === 'buy') && product.extensions?.qwoo?.sample !== true
        // A service shown in the shop (booked here, not shipped): a Service given by the business, never "in stock".
        const service = !!product.extensions?.qwoo_booking?.service_id
        if (service) {
            delete offers.availability
            if (offers.offerCount === undefined) delete offers.offerCount
        }
        out.push({
            '@context': 'https://schema.org',
            '@type': service ? 'Service' : 'Product',
            ...(service ? { provider: { '@type': 'LocalBusiness', name: seo.site_name || '', url: home } } : {}),
            name: plainText(product.name),
            description: seo.description || plainText(product.short_description || product.description).slice(0, 5000),
            image: (product.images || []).map((image) => image.src).filter(Boolean),
            ...(product.sku && !service ? { sku: product.sku } : {}),
            url,
            ...(hasOffer ? { offers } : {}),
            // Approved reviews' average, when the store shows reviews.
            ...(product.extensions?.qwoo?.reviews === true && Number(product.review_count) > 0
                ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(product.average_rating).toFixed(1), reviewCount: Number(product.review_count), bestRating: '5', worstRating: '1' } }
                : {}),
        })
        const category = product.categories?.[0] || product.extensions?.qwoo?.default_category
        out.push(crumb([
            { name: seo.site_name || 'Home', url: home },
            // "Uncategorized" says nothing: no step for it.
            ...(category?.slug && category.slug !== 'uncategorized' ? [{ name: plainText(category.name), url: `${origin}/product-category/${category.slug}` }] : []),
            { name: plainText(product.name), url },
        ]))
    }

    // A blog post: an article for Google, and its breadcrumb (Home › Blog › post).
    const post = ssrContext.blogData?.post
    if (post?.id) {
        const url = seo.canonical || `${origin}/blog/${post.slug}`
        out.push({
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            headline: plainText(post.title).slice(0, 110),
            description: seo.description || plainText(post.excerpt),
            ...(post.image?.url ? { image: [post.image.url] } : {}),
            datePublished: new Date(post.date * 1000).toISOString(),
            dateModified: new Date((post.modified || post.date) * 1000).toISOString(),
            author: { '@type': 'Organization', name: seo.site_name || 'Store', url: home },
            publisher: { '@type': 'Organization', name: seo.site_name || 'Store', url: home },
            mainEntityOfPage: url,
            url,
        })
        out.push(crumb([
            { name: seo.site_name || 'Home', url: home },
            { name: 'Blog', url: `${origin}/blog` },
            { name: plainText(post.title), url },
        ]))
    }

    const category = ssrContext.selectedCategoryData
    if (category?.id && seo.type === 'product_cat') {
        out.push(crumb([
            { name: seo.site_name || 'Home', url: home },
            { name: plainText(category.name), url: seo.canonical || `${origin}/product-category/${category.slug}` },
        ]))
    }
    return out
}

/*
 * What used to be built in from the store's published files (colours,
 * favicon, theme colour), from the live version instead (site-content.js).
 */
const BRAND_VARS = { primary: 'primary', secondary: 'secondary', accent: 'accent', bg: 'bg', dark: 'dark', darkPage: 'dark-page', positive: 'positive', negative: 'negative', info: 'info', warning: 'warning', text: 'text' }
const CSS_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|[a-z]{3,20})$/i
const attr = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function siteHead(site) {
    if (!site) return ''
    const colors = site.json['config/branding.json']?.global_colors || {}
    const vars = Object.entries(BRAND_VARS)
        .filter(([key]) => typeof colors[key] === 'string' && CSS_COLOR.test(colors[key].trim()))
        .map(([key, name]) => `--q-${name}:${colors[key].trim()};`)
        .join('') + ON_COLORS
        .map((key) => [key, typeof colors[key] === 'string' ? onColor(colors[key]) : ''])
        .filter(([, ink]) => ink)
        .map(([key, ink]) => `--q-on-${key}:${ink};`)
        .join('')
    const has = (file) => !!site.files[file]
    // Each link carries the file's content tag (icon-tag.js): a new icon is a new address, never a browser's old copy.
    const href = (file) => attr(iconHref(`/${file}`, site.files[file]))
    const icons = [
        has('icons/favicon-32x32.png') && `<link rel="icon" type="image/png" sizes="32x32" href="${href('icons/favicon-32x32.png')}">`,
        has('favicon.ico') && `<link rel="icon" href="${href('favicon.ico')}" sizes="any">`,
        has('icons/apple-touch-icon.png') && `<link rel="apple-touch-icon" href="${href('icons/apple-touch-icon.png')}">`,
    ].filter(Boolean)
    const theme = site.json['config/pwa.json']?.theme_color
    const appName = appTitle(site)
    return [
        vars ? `<style id="qwoo-colors">:root{${vars}}</style>` : '',
        icons.length ? icons.join('') : '<link rel="icon" href="data:,">',
        typeof theme === 'string' && CSS_COLOR.test(theme.trim()) ? `<meta name="theme-color" content="${attr(theme.trim())}">` : '',
        appName ? `<meta name="apple-mobile-web-app-title" content="${attr(appName)}">` : '',
    ].join('')
}

/** The live store's name under its home screen icon (the build wrote the starter's, "My Store"). */
function appTitle(site) {
    const pwa = site?.json['config/pwa.json'] || {}
    const name = [pwa.short_name, pwa.name, site?.name, fallbackName()].find((v) => typeof v === 'string' && v.trim())
    return name ? name.trim().slice(0, 60) : ''
}

/*
 * Brand fonts (src/utils/brand-fonts.js): the @font-face rules and
 * variables, and the text and headings files preloaded. A store that
 * publishes on itself has them in the live version; older ones in the build.
 */
function fontsHead(site, lang) {
    const fonts = site ? site.json['config/branding.json']?.fonts : branding.fonts
    const css = brandFontsCss(fonts)
    if (!css) return ''
    const preloads = brandFontPreloads(fonts, lang)
        .map((href) => `<link rel="preload" as="font" type="font/woff2" href="${attr(href)}" crossorigin>`)
        .join('')
    return `${preloads}<style id="qwoo-fonts">${css.replace(/</g, '\\3c ')}</style>`
}

// *.vercel.app addresses are the deployment's internal address, not the
// store's: keep them out of search engines (the store's own address is the
// canonical one anyway).
const isInternalHost = (host = '') => /\.vercel\.app$/i.test(host.split(':')[0])

/** Section data without the Store API's _links (never shown): a smaller page. */
function withoutLinks(data) {
    const out = {}
    for (const [key, list] of Object.entries(data)) {
        out[key] = Array.isArray(list) ? list.map((item) => {
            if (!item || typeof item !== 'object' || !('_links' in item)) return item
            const { _links, ...rest } = item // eslint-disable-line no-unused-vars
            return rest
        }) : list
    }
    return out
}

/**
 * Phones, slow networks: what the first paint waits for.
 * - The app's main stylesheet goes inside the page (read once per server): the
 *   page can draw as soon as it arrives, without one more request first.
 * - No <link rel=modulepreload> for every script chunk: they were all fetched at
 *   high priority at once, sharing the connection with the stylesheet, the first
 *   image and the fonts. The entry script still loads them (a little later).
 * Measured on yf-test-ceramics' homepage (phone Lighthouse, a local copy of the
 * page): ~60 → ~85.
 */
//const inlinedCss = new Map()
/*function fasterFirstPaint(html, publicDir) {
    return html
        .replace(/<link rel="?modulepreload"?[^>]*>/g, '')
        // The entry script after the page's first image and fonts (it only makes the page interactive).
        .replace(/<script type="?module"?(?=[^>]*\ssrc="?\/assets\/index-)/, '<script type=module fetchpriority=low')
        .replace(/<link rel="?stylesheet"?\s+crossorigin\s+href="?(\/assets\/index-[\w-]+\.css)"?>/, (tag, href) => {
            if (!publicDir) return tag
            let css = inlinedCss.get(href)
            if (css === undefined) {
                try { css = readFileSync(join(publicDir, href)).toString() } catch { css = null }
                if (css && /<\/style/i.test(css)) css = null
                inlinedCss.set(href, css)
            }
            // The disabled <link> stays for Vite's chunk loader: a route chunk that lists this
            // stylesheet looks for link[href][rel=stylesheet], and without it added the file again
            // at the end of <head>, after the store's colours (Quasar's defaults won: 2026-10-21).
            return css ? `<style data-href="${href}">${css}</style><link rel="stylesheet" href="${href}" disabled>` : tag
        })
}*/

export default defineSsrMiddleware(({ app, resolve, render, /*folders*/ }) => {
    app.get(resolve.urlPath('*'), (req, res) => {
        if (isIgnoredRequest(req.url)) {
            return res.status(404).end()
        }
        const nonce = randomBytes(16).toString('base64')
        // The backend's origin, for the page's rules and preconnect (with a folder, a CSP source would allow only that one path).
        const WP_BACKEND_URL = backendOrigin()

        // Dev only: the live version's colours when there is one (the demos build has no built-in ones), else the build's.
        const colors = (process.env.DEV && globalThis.__QWOO_SITE?.json?.['config/branding.json']?.global_colors) || branding.global_colors || {};
        const brandDevFixStyle = process.env.DEV ? `
  <style data-branding-dev-fix>
    :root {
      ${Object.entries(colors).map(([key, value]) => `--q-${key}: ${value} !important;`).join('\n      ')}
    }
  </style>
` : '';

        res.setHeader('Content-Type', 'text/html')

        // Shop Builder's Live Preview panel embeds this site in an iframe
        // from wp-admin (or the platform dashboard) — cross-origin framing,
        // which the default policy below blocks as clickjacking protection.
        // Only relax it for a request that is BOTH flagged as the editor
        // (?qwoo_editor=1) AND whose declared admin_origin exactly matches one
        // of the configured editor origins. Every other request keeps the
        // strict default.
        const editorOrigin = typeof req.query?.admin_origin === 'string' ? req.query.admin_origin : ''
        const isEditorRequest =
            req.query?.qwoo_editor === '1' &&
            editorOrigins().includes(editorOrigin)

        // The view-only preview of an AI app's change (qwoo_view=1) can also be shown inside
        // Claude or ChatGPT: there the dashboard's preview page sits in the app's own frames,
        // and frame-ancestors checks every frame above, up to the app's page. Only the
        // dashboard (the direct parent, checked by origin in config-loader.js) can send the draft.
        // A template's demo store (QWOO_GALLERY=1, set by the platform on those stores only): the dashboard's
        // "Start from a template" preview shows it in a frame. Only the dashboard (QWOO_EDITOR_ORIGIN), and never
        // the pages that hold one shopper's data.
        // The platform turns it on and off live through the store's pointer (siteGallery, no build); the older
        // QWOO_GALLERY build setting still works.
        const galleryOrigin = !PERSONAL_PAGE_RE.test(stripLang(req.path || '/')) ? ((GALLERY_DEMO && GALLERY_ORIGIN) || siteGallery()) : ''
        const frameAncestors = isEditorRequest
            ? `'self' ${editorOrigin}${req.query?.qwoo_view === '1' ? ' ' + AI_APP_FRAME_HOSTS.join(' ') : ''}`
            : galleryOrigin ? `'self' ${galleryOrigin} ${siteFrameOrigins(galleryOrigin)}`.trim() : "'self'"

        // The page's own rules (src-ssr/custom-code.js); the owner's tracking
        // addresses are added after the render, once the page is known.
        const cspBase = { nonce, backend: WP_BACKEND_URL, dev: !!process.env.DEV, frameAncestors }
        res.setHeader('Content-Security-Policy', contentSecurityPolicy(cspBase))

        // Full URL to same-origin, only the origin to other sites, nothing
        // when going https -> http (the browsers' default, made explicit).
        res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')

        // Browser features the store never uses. `payment` (Stripe Express
        // Checkout / Apple & Google Pay), `fullscreen` and `autoplay` (video
        // embeds) are deliberately NOT restricted.
        res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), usb=(), browsing-topics=()')

        // Pages that open this site in a popup can't keep a handle on it
        // (blocks cross-window scripting tricks); popups this site opens
        // itself (payment / sign-in windows) keep working.
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups')

        // HTTPS only from now on (production; Vercel and Hostinger both
        // serve TLS). No includeSubDomains/preload — those affect other
        // subdomains of the same domain and are hard to undo.
        if (!process.env.DEV) {
            res.setHeader('Strict-Transport-Security', 'max-age=31536000')
        }

        // X-Frame-Options can't express "allow this one other origin" (only
        // DENY / SAMEORIGIN), so it's omitted for a validated editor request
        // and left as SAMEORIGIN for everything else. Modern browsers prefer
        // CSP frame-ancestors over this anyway, but older ones don't, so it
        // must not contradict the CSP set above.
        if (!isEditorRequest && !galleryOrigin) {
            res.setHeader('X-Frame-Options', 'SAMEORIGIN')
        }

        // Prevent MIME-sniffing of responses
        res.setHeader('X-Content-Type-Options', 'nosniff')

        // A template's demo booking page (Openly Bookings) stays out of search engines too.
        if (isInternalHost(req.headers.host) || siteVisibility()?.noindex) {
            res.setHeader('X-Robots-Tag', 'noindex')
        }

        // nonce: Quasar puts it on the scripts it writes itself (its meta and state scripts).
        const ssrContext = { req, res, nonce }
        // The store's live published version (set by site-content.js for this request), or null.
        const site = globalThis.__QWOO_SITE || null
        const pageLang = langFromPath(req.path || req.url)
        // A shopper's own pages are never kept by a browser or a shared cache.
        if (PERSONAL_PAGE_RE.test(stripLang(req.path || '/'))) res.setHeader('Cache-Control', 'private, no-store')
        // Drawn from the backup (the store can't be reached right now): never kept.
        if (site?.backup) {
            res.setHeader('Cache-Control', 'no-store')
            res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
        }

        const ua = String(req.headers['user-agent'] || '').slice(0, 512)
        langStore.run({ lang: pageLang, ua, ip: clientIp(req), origin: originOf(req) }, () => render(ssrContext))
            .then(html => {
                // NOTE: html already contains the correct <title>/<meta>/<link>/<script>
                // tags from every useMeta() call in the rendered component tree,
                // injected automatically by Quasar's render() — with the hydration
                // markers the client-side Meta plugin needs to adopt these nodes on
                // navigation. Do NOT strip or replace the <title> here.

                // The page carries this shopper's cart: never kept by a browser or a shared cache.
                if (ssrContext.cartArray) res.setHeader('Cache-Control', 'private, no-store')

                const productData = ssrContext.productData || {}
                const heroData = ssrContext.heroData || {}

                // Tracking & custom code for this page (MainLayout says which page it is).
                const code = pageCode(req, { where: ssrContext.codeWhere, nonce })
                if (code) {
                    res.setHeader('Content-Security-Policy', contentSecurityPolicy({ ...cspBase, code, relaxed: code.relaxed }))
                    if (code.relaxed) {
                        // The test browser: what the strict rules would block is reported (custom-code.js in the browser).
                        res.setHeader('Content-Security-Policy-Report-Only', contentSecurityPolicy({ ...cspBase, code }))
                    }
                    if (code.testing) {
                        res.setHeader('X-Robots-Tag', 'noindex')
                        res.setHeader('Cache-Control', 'no-store')
                    }
                }

                const states = {
                    productData,
                    brandConfig: ssrContext.brandConfig || [],
                    headerConfig: ssrContext.headerConfig || [],
                    footerConfig: ssrContext.footerConfig || null,
                    productsData: ssrContext.productsData || [],
                    categoriesData: ssrContext.categoriesData || [],
                    sectionsData: withoutLinks(ssrContext.sectionsData || {}),
                    cartArray: ssrContext.cartArray || null,
                    productsTotal: ssrContext.productsTotal || 0,
                    pagesTotal: ssrContext.pagesTotal || 1,
                    pageConfig: ssrContext.pageConfig || {},
                    selectedCategoryData: ssrContext.selectedCategoryData || {},
                    priceMeta: ssrContext.priceMeta || {},
                    attributeOptionsData: ssrContext.attributeOptionsData || null,
                    // window.__FILTER_COUNTS_DATA__: the Filters block's numbers (hidden empty choices).
                    filterCountsData: ssrContext.filterCountsData || null,
                    // The business details are for the page's schema.org data only (structuredData): not sent again.
                    seoData: ssrContext.seoData ? { ...ssrContext.seoData, business: undefined } : null,
                    blogData: ssrContext.blogData || null,
                    // window.__QWOO_SITE__: the languages and the store's name, as published.
                    qwooSite: clientSite(site),
                    // window.__QWOO_ENV__ (src/utils/site-env.js).
                    qwooEnv: pageEnv(),
                    // window.__QWOO_CODE__: the snippets this browser may run, and the consent banner.
                    qwooCode: code?.state || null
                }

                // JSON-LD structured data — appended, not replacing anything Quasar produced.
                const schemaHtml = structuredData(ssrContext, req)
                    .map((schema) => `<script type="application/ld+json" nonce="${nonce}">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`)
                    .join('')

                // The page's first image from its first section (src/utils/priority-image.js):
                // preloaded, per screen size when they differ (a CSS background is otherwise
                // found late). The old homepage hero has its own preload above.
                const attr = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
                const seenPreloads = new Set()
                const priorityPreloads = heroData.src ? '' : (ssrContext.priorityImages || [])
                    .filter((l) => l?.href && !seenPreloads.has(l.href + '|' + l.media) && seenPreloads.add(l.href + '|' + l.media))
                    // With the picture's smaller sizes (imagesrcset / imagesizes, the same as its <img>) and,
                    // for a WebP copy, its type: browsers without WebP skip it (src/utils/webp.js).
                    .map((l) => `<link rel="preload" as="image" href="${attr(l.href)}"${l.srcset ? ` imagesrcset="${attr(l.srcset)}" imagesizes="${attr(l.sizes || '100vw')}"` : ''}${l.type ? ` type="${attr(l.type)}"` : ''}${l.media ? ` media="${attr(l.media)}"` : ''} fetchpriority="high">`)
                    .join('')

                // The page's first picture goes right after <head> (output below): before the stylesheets and the
                // script preloads, so the browser asks for it first (PageSpeed on store 78, 2026-12-13).
                const imagePreloads = `${heroData.src ? `<link rel="preload" as="image" href="${attr(heroData.src)}"${heroData.srcset ? ` imagesrcset="${attr(heroData.srcset)}"` : ''}${heroData.sizes ? ` imagesizes="${attr(heroData.sizes)}"` : ''} fetchpriority="high">` : ''}${priorityPreloads}`
                // Everything goes through the storefront's own address now (pictures, uploads, videos): the backend gets
                // a preconnect only when this page really loads a file straight from it.
                const backendEsc = WP_BACKEND_URL ? WP_BACKEND_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : ''
                const backendUsed = !!backendEsc && new RegExp(`\\b(?:src|poster|srcset|data-src)=["']?${backendEsc}/`).test(html)

                const criticalHeadExtra = `
          ${code?.head || ''}
          ${schemaHtml}
          ${alternateLinks(ssrContext, req)}
          ${backendUsed ? `<link rel="preconnect" href="${WP_BACKEND_URL}">` : ''}
          <script nonce="${nonce}">addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__qwooInstallPrompt=e})</script>
          ${clientSite(site)?.a11y?.on !== false ? `<script nonce="${nonce}">${A11Y_HEAD_SCRIPT}</script>` : ''}
          <style>
            .hero-section-sec, .lcp-wrapper, .hero-img, .q-layout, .q-page-container, #q-app {
              opacity: 1 !important;
              visibility: visible !important;
              transition: none !important;
              animation: none !important;
            }
          </style>
          ${brandDevFixStyle}
          ${siteHead(site)}
          ${fontsHead(site, pageLang)}
        `

                // No blanket nonce: only the scripts written here, by Quasar (ssrContext.nonce) and by
                // custom-code.js carry it. A <script> inside store text (a description…) never runs.
                const withNonce = html

                const stateText = Object.fromEntries(Object.entries(states).map(([key, value]) => [key, stateJson(value)]))
                // The header, footer and branding configs are the same on every page: linked as one
                // cached script (src-ssr/shared-state.js) when it holds exactly what this page was
                // rendered with, and loaded before the app (ahead of its entry script); else inline.
                const shared = sharedState(site, pageLang)
                const entryScript = /<script type="?module"?/
                const useShared = !!shared && entryScript.test(withNonce) &&
                    Object.keys(SHARED_KEYS).every((key) => shared.json[key] === stateText[key])
                const bodyBottom = Object.keys(states)
                    .filter((key) => !(useShared && key in SHARED_KEYS))
                    .map((key) => {
                        const globalName = `__${key.replace(/([A-Z])/g, '_$1').toUpperCase()}__`
                        // A long one as text: a browser reads JSON.parse('…') much faster than the same written as code (2026-12-30).
                        const text = stateText[key]
                        const value = text?.length > 20000 ? `JSON.parse('${text.replace(/[\\']/g, '\\$&').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}')` : text
                        return `<script nonce="${nonce}">window.${globalName} = ${value}</script>`
                    })
                    .join('\n')
                const withShared = useShared
                    ? withNonce.replace(entryScript, (tag) => `<script defer src="${sharedScriptPath(site, pageLang)}" data-qwoo-shared nonce="${nonce}"></script>${tag}`)
                    : withNonce

                // Append (not replace) — Quasar's own head content stays intact.
                // The page's language and direction, from its address (Quasar
                // is told not to set them: in the browser it would first set
                // its default left-to-right, a flash on Hebrew pages).
                // The dashboard's "Here's your store" frame: animations wait until the dashboard lifts its cover
                // (config-loader.js removes the class on its reveal_shown message, or after a few seconds).
                const revealWait = req.query?.qwoo_editor === '1' && req.query?.qwoo_view === '1' && req.query?.qwoo_reveal === '1'
                const langAttrs = `lang="${pageLang}" dir="${LANGUAGES[pageLang]?.dir || 'ltr'}"${revealWait ? ' class="qwoo-reveal-wait"' : ''}`
                // The live version's favicon and theme colour replace the built-in ones. The built page is
                // minified, so its attributes often have no quotes (<link rel=icon …>, <meta name=theme-color …>).
                const page = site
                    ? withShared
                        .replace(/<link\s+rel=["']?(?:icon|apple-touch-icon|mask-icon)["']?(?=[\s>])[^>]*>/g, '')
                        .replace(/<meta\s+name=["']?theme-color["']?(?=[\s>])[^>]*>/g, '')
                        .replace(/<meta\s+name=["']?apple-mobile-web-app-title["']?(?=[\s>])[^>]*>/g, (tag) => (appTitle(site) ? '' : tag))
                    : withShared
                // A section image comes first: the header logo stops competing with it.
                const withLogo = ssrContext.sectionPriority
                    ? page.replace(/<img\b[^>]*\bheader-logo\b[^>]*>/, (tag) => tag.replace('fetchpriority="high"', 'fetchpriority="auto"'))
                    : page
                // The body first: the owner's code (added inside the head below) may hold "<body" or "</body>" as text.
                let output = withLogo.replace(/<html\b([^>]*)>/, (tag, attrs) => `<html ${attrs.replace(/\s(lang|dir)=("[^"]*"|\S+)/g, '').trim()} ${langAttrs}>`.replace('<html  ', '<html '))
                // After a refresh: back to where the shopper was, before the app starts (not in the Store builder's preview).
                const refreshPlace = req.query?.qwoo_editor === '1' ? '' : `<script nonce="${nonce}">${EARLY_SCROLL_SCRIPT}</script>`
                const bodyEnd = output.lastIndexOf('</body>')
                if (bodyEnd >= 0) output = output.slice(0, bodyEnd) + refreshPlace + bodyBottom + (code?.bodyEnd || '') + output.slice(bodyEnd)
                if (code?.bodyStart) output = output.replace(/<body\b[^>]*>/, (tag) => tag + code.bodyStart)
                output = output.replace('</head>', () => `${criticalHeadExtra}</head>`)
                // The store's SEO texts couldn't be read: its name, not the bare address, in the browser's tab.
                if (site?.backup && !/<title\b[^>]*>\s*[^<\s]/i.test(output)) output = output.replace(/<title\b[^>]*>\s*<\/title>/gi, '').replace('</head>', () => `<title>${attr(appTitle(site))}</title></head>`)
                if (imagePreloads) output = output.replace(/<head\b[^>]*>/, (tag) => tag + imagePreloads)

                res.send(output)
            })
            .catch(err => {
                // A router redirect: { url: '/…', code? }. Other errors can carry a `url` too (a module that
                // failed to load has its file:// address): redirecting there threw and stopped the server.
                if (typeof err.url === 'string' && /^(\/(?![/\\])|https?:\/\/)/.test(err.url)) {
                    if (Number.isInteger(err.code) && err.code >= 300 && err.code < 400) res.redirect(err.code, err.url)
                    else res.redirect(err.url)
                } else if (err.code === 404) {
                    res.status(404).send('404 | Page Not Found')
                } else if (process.env.DEV) {
                    console.error('SSR REAL ERROR:', err)
                    console.error(err.stack)
                    res.status(500).send(`<pre style="white-space: pre-wrap; color: red;">${err.stack || err.message}</pre>`)
                } else {
                    res.status(500).send('500 | Internal Server Error')
                    if (process.env.DEBUGGING) console.error(err.stack)
                }
            })
    })
})