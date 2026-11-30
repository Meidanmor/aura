// src/utils/sanitizeHtml.js
import xss, { FilterXSS } from 'xss'
import { colorSpan } from './text-colors.js'

// Only allow safe URL schemes anywhere a URL attribute (href/src) is allowed.
// This is the equivalent of sanitize-html's allowedSchemes/allowedSchemesByTag.
function isSafeUrl(url, allowedSchemes) {
    if (!url) return false
    const trimmed = String(url).trim()
    // relative/protocol-relative/anchor/query urls are fine
    if (/^(\/|\.\/|\.\.\/|#|\?)/.test(trimmed)) return true
    const match = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/)
    if (!match) return true // no scheme at all, e.g. "example.com/x" — treat as relative
    return allowedSchemes.includes(match[1].toLowerCase())
}

/*
 * Spans in Store builder headings and texts (the store checked their values when the design was saved):
 *   data-c / data-g / data-ga  coloured or gradient words (src/utils/text-colors.js), drawn as class + CSS variables;
 *   data-copy …                a code shoppers tap to copy (src/boot/copy-codes.js).
 * Every other attribute goes. The span is rebuilt from known values only, never copied.
 */
const SPAN_ATTRS = ['data-c', 'data-g', 'data-ga', 'data-copy', 'data-look', 'data-end', 'data-ok', 'data-ends']

function spanAttrs(html) {
    const out = {}
    const re = /([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi
    let m
    while ((m = re.exec(html))) {
        const name = m[1].toLowerCase()
        if (SPAN_ATTRS.includes(name)) out[name] = String(m[2] ?? m[3] ?? '').replace(/&quot;/g, '"').replace(/&#0*39;/g, "'").replace(/&amp;/g, '&')
    }
    return out
}

function builderSpan(html) {
    const a = spanAttrs(html)
    if (a['data-copy']) {
        const code = String(a['data-copy']).trim().slice(0, 60)
        if (!code) return '<span>'
        const look = ['underline', 'tag', 'bold'].includes(a['data-look']) ? a['data-look'] : 'tag'
        const end = a['data-end'] === 'hide' ? 'hide' : 'text'
        const ok = a['data-ok'] === '0' ? '0' : '1'
        const ends = /^\d{4}-\d{2}-\d{2}$/.test(a['data-ends'] || '') ? ` data-ends="${a['data-ends']}"` : ''
        return `<span data-copy="${xss.escapeAttrValue(code)}" data-look="${look}" data-end="${end}" data-ok="${ok}"${ends}>`
    }
    return colorSpan(a) || '<span>'
}

/** onTag for filters that keep Store builder spans. */
function spanOnTag(tag, html, options) {
    if (tag === 'span' && !options.isClosing) return builderSpan(html)
}

// For rich-text fields: product descriptions, category/page content
const descriptionFilter = new FilterXSS({
    whiteList: {
        p: [], br: [], strong: [], em: [], b: [], i: [],
        ul: [], ol: [], li: [], span: [],
        h3: [], h4: [],
        a: ['href', 'target', 'rel'],
        img: ['src', 'alt', 'width', 'height', 'loading']
    },
    stripIgnoreTag: true,
    stripIgnoreTagBody: ['script', 'style'],
    onTagAttr(tag, name, value) {
        if (tag === 'a' && name === 'href') {
            if (!isSafeUrl(value, ['http', 'https', 'mailto'])) return ''
        }
        if (tag === 'img' && name === 'src') {
            if (!isSafeUrl(value, ['https'])) return ''
        }
    },
    onTag(tag, html, options) {
        if (options.isClosing) {
            // let closing tags (</a>) pass through the default whitelist handling
            return
        }
        if (tag === 'a') {
            // rebuild with forced rel/target, same as sanitize-html's simpleTransform
            const hrefMatch = html.match(/href\s*=\s*"([^"]*)"/i)
            const href = hrefMatch ? hrefMatch[1] : ''
            if (!isSafeUrl(href, ['http', 'https', 'mailto'])) return ''
            return `<a href="${xss.escapeAttrValue(href)}" target="_blank" rel="noopener noreferrer">`
        }
        if (tag === 'img') {
            const srcMatch = html.match(/src\s*=\s*"([^"]*)"/i)
            const altMatch = html.match(/alt\s*=\s*"([^"]*)"/i)
            const src = srcMatch ? srcMatch[1] : ''
            if (!isSafeUrl(src, ['https'])) return ''
            const alt = altMatch ? altMatch[1] : ''
            return `<img src="${xss.escapeAttrValue(src)}" alt="${xss.escapeAttrValue(alt)}" loading="lazy">`
        }
    }
})

// For WooCommerce price_html: just formatting, no links, no lists
const priceFilter = new FilterXSS({
    whiteList: {
        span: ['class'],
        del: ['class'],
        ins: ['class'],
        bdi: []
    },
    stripIgnoreTag: true,
    stripIgnoreTagBody: ['script', 'style']
})

// For single-line fields that should really just be plain text
// (category names, hero titles) — strips everything
const plainTextFilter = new FilterXSS({
    whiteList: {},
    stripIgnoreTag: true,
    stripIgnoreTagBody: ['script', 'style']
})

const heroTitleFilter = new FilterXSS({
    whiteList: { br: [], strong: [], em: [], b: [], i: [], u: [], span: SPAN_ATTRS },
    stripIgnoreTag: true,
    stripIgnoreTagBody: ['script', 'style'],
    onTag: spanOnTag
})

// For the Shop Builder Text block: paragraphs, lists, headings and links.
// Unlike descriptionFilter, links keep the target the admin chose (internal
// "/path" and "#anchor" links stay in the same tab).
const builderTextFilter = new FilterXSS({
    whiteList: {
        p: [], br: [], strong: [], em: [], b: [], i: [], u: [], s: [], del: [], span: SPAN_ATTRS,
        ul: [], ol: [], li: [], blockquote: [], hr: [],
        h2: [], h3: [], h4: [], h5: [], h6: [],
        a: ['href', 'target', 'rel', 'title']
    },
    stripIgnoreTag: true,
    stripIgnoreTagBody: ['script', 'style'],
    onTag(tag, html, options) {
        if (tag === 'span') return spanOnTag(tag, html, options)
        if (options.isClosing || tag !== 'a') return
        const hrefMatch = html.match(/href\s*=\s*"([^"]*)"/i)
        const href = hrefMatch ? hrefMatch[1] : ''
        if (!isSafeUrl(href, ['http', 'https', 'mailto', 'tel'])) return '<a>'
        const newTab = /target\s*=\s*"_blank"/i.test(html)
        return newTab
            ? `<a href="${xss.escapeAttrValue(href)}" target="_blank" rel="noopener noreferrer">`
            : `<a href="${xss.escapeAttrValue(href)}">`
    }
})

// For blog posts: the store's Qwoo_Blog::TAGS. Links to other sites open in
// a new tab; images only over https (the store keeps its own uploads only).
const blogFilter = new FilterXSS({
    whiteList: {
        p: [], br: [], strong: [], em: [], b: [], i: [], u: [],
        ul: [], ol: [], li: [], blockquote: [], hr: [],
        h2: [], h3: [], h4: [],
        a: ['href', 'title'],
        img: ['src', 'alt', 'width', 'height', 'loading']
    },
    stripIgnoreTag: true,
    stripIgnoreTagBody: ['script', 'style'],
    onTag(tag, html, options) {
        if (options.isClosing) return
        if (tag === 'a') {
            const href = (html.match(/href\s*=\s*"([^"]*)"/i) || [])[1] || ''
            if (!isSafeUrl(href, ['http', 'https', 'mailto', 'tel'])) return '<a>'
            const outside = /^https?:/i.test(href)
            return outside
                ? `<a href="${xss.escapeAttrValue(href)}" target="_blank" rel="noopener noreferrer">`
                : `<a href="${xss.escapeAttrValue(href)}">`
        }
        if (tag === 'img') {
            const src = (html.match(/src\s*=\s*"([^"]*)"/i) || [])[1] || ''
            if (!/^https:\/\//i.test(src)) return ''
            const alt = (html.match(/alt\s*=\s*"([^"]*)"/i) || [])[1] || ''
            return `<img src="${xss.escapeAttrValue(src)}" alt="${xss.escapeAttrValue(alt)}" loading="lazy" decoding="async">`
        }
    }
})

export function sanitizeBlogHtml(html) {
    return blogFilter.process(html || '')
}

export function sanitizeBuilderHtml(html) {
    return builderTextFilter.process(html || '')
}

export function sanitizeDescription(html) {
    return descriptionFilter.process(html || '')
}

export function sanitizePriceHtml(html) {
    return priceFilter.process(html || '')
}

export function sanitizePlainText(html) {
    return plainTextFilter.process(html || '')
}

export function sanitizeHeroTitle(html) {
    return heroTitleFilter.process(html || '')
}