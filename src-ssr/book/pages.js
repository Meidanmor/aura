/**
 * Openly Bookings: the small pages the booking app answers instead of a business's site: an address
 * no business has (Openly's 404), a business that isn't taking bookings right now, one that isn't
 * open yet, and "try again" when the platform can't be reached. Plain HTML, no app, never kept.
 */
const TEXTS = {
  unknown: {
    en: { title: 'Page not found', line: "There's no booking page at this address. Check the link you were given." },
    he: { title: 'הדף לא נמצא', line: 'אין דף לקביעת תורים בכתובת הזאת. כדאי לבדוק את הקישור שקיבלת.' },
  },
  paused: {
    en: { title: 'Not taking bookings right now', line: 'Please come back a little later, or contact the business directly.' },
    he: { title: 'לא מקבלים תורים כרגע', line: 'אפשר לחזור קצת יותר מאוחר, או ליצור קשר ישירות עם העסק.' },
  },
  soon: {
    en: { title: 'Coming soon', line: "We're getting our booking page ready. Come back soon." },
    he: { title: 'בקרוב', line: 'אנחנו מכינים את הדף לקביעת תורים. חזרו אלינו בקרוב.' },
  },
  error: {
    en: { title: "We couldn't open this page", line: 'Please try again in a minute.' },
    he: { title: 'לא הצלחנו לפתוח את הדף', line: 'אפשר לנסות שוב בעוד דקה.' },
  },
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** Hebrew for visitors whose browser asks for it first, else English (for pages with no business language). */
export function langOf(req) {
  const first = String(req.headers['accept-language'] || '').split(',')[0].trim().toLowerCase()
  return first.startsWith('he') || first.startsWith('iw') ? 'he' : 'en'
}

function html(kind, { name = '', lang = 'en' } = {}) {
  const text = TEXTS[kind][lang] || TEXTS[kind].en
  const title = name ? `${escapeHtml(name)} · ${text.title}` : text.title
  const openly = kind === 'unknown' || kind === 'error'
  return `<!doctype html>
<html lang="${lang}" dir="${lang === 'he' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title}</title>
<style>
  :root { color-scheme: light dark; --bg: #faf9f7; --fg: #1c1b1a; --muted: #6b6762; }
  @media (prefers-color-scheme: dark) { :root { --bg: #141312; --fg: #f3f1ee; --muted: #a29d97; } }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body { display: grid; place-items: center; padding: 24px 16px; background: var(--bg); color: var(--fg);
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, Heebo, Arial, sans-serif; text-align: center; }
  main { max-width: 520px; }
  .name { margin: 0 0 20px; font-size: 15px; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); }
  h1 { margin: 0 0 14px; font-size: clamp(30px, 7vw, 46px); font-weight: 600; line-height: 1.15; }
  p { margin: 0; font-size: 17px; line-height: 1.6; color: var(--muted); }
  .by { margin-top: 36px; font-size: 13px; letter-spacing: .08em; }
</style>
</head>
<body>
<main>
${name ? `  <p class="name">${escapeHtml(name)}</p>\n` : ''}  <h1>${text.title}</h1>
  <p>${text.line}</p>
${openly ? '  <p class="by">Openly</p>\n' : ''}</main>
</body>
</html>`
}

/** Answers one of the small pages: never cached, never indexed, nothing runs. */
export function sendPage(req, res, status, kind, opts) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
  res.setHeader('X-Robots-Tag', 'noindex')
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
  if (status === 503) res.setHeader('Retry-After', '60')
  res.status(status)
  return req.method === 'HEAD' ? res.end() : res.end(html(kind, opts))
}
