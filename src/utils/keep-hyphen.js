/**
 * Names like "מארזים דו-שבועיים" broke after "דו-" on phones (2026-12-01): a plain hyphen is a place
 * where a line may break. A word joiner (U+2060, invisible, needs no glyph in the font) right after a
 * hyphen between two letters keeps "word-word" together. Only for shown names (headings, product and
 * category cards, menus): never for addresses, slugs or form fields. Pure text in, text out: the server
 * and the browser give the same result (no hydration mismatch).
 */
const RE = /(\p{L})-(?=\p{L})/gu
const WJ = '⁠'

/** Plain text (Vue prints it as text). */
export function keepHyphen(value) {
  const s = String(value ?? '')
  return s.includes('-') ? s.replace(RE, `$1-${WJ}`) : s
}

/** HTML (already cleaned): only the text between tags changes, never a tag or its attributes. */
export function keepHyphenHtml(html) {
  const s = String(html ?? '')
  if (!s.includes('-')) return s
  return s.split(/(<[^>]*>)/).map((part) => (part.startsWith('<') ? part : keepHyphen(part))).join('')
}
