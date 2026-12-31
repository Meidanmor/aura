/**
 * "Stop animations" (the accessibility tool: html.a11y-st, src/utils/a11y-prefs.js) means the same as the device's own
 * "reduce motion", so every style rule written for the device works for the tool too (2026-12-31: only the scripts knew,
 * the styles kept waiting for them, and a scroll story fell apart). Written once, in the usual way, everywhere:
 *   @media (prefers-reduced-motion: reduce) { X }         → stays, and X also under html.a11y-st
 *   @media (prefers-reduced-motion: no-preference) { X }  → X not under html.a11y-st
 * The condition sits on the element itself in :where(), so no rule gets heavier. Runs after postcss-rtlcss ([dir] first).
 */
const parser = require('postcss-selector-parser')

const REDUCE = /\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*/i
const FREE = /\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)/i
const ON = ':where(html.a11y-st, html.a11y-st *)'
// :not() on the outside: written the other way round (:where(:not(…))) purge threw away these rules in every .vue file, so the picture tabs lost their change (2026-12-31).
const OFF = ':not(:where(html.a11y-st, html.a11y-st *))'

/** Adds the condition to the last element of a selector, before its ::before / ::after. */
const mark = (selector, condition) => parser((root) => {
  root.each((sel) => {
    let at = null
    for (const n of sel.nodes) {
      if (n.type === 'combinator') at = null
      else if (!at && parser.isPseudoElement(n)) at = n
    }
    const add = parser.pseudo({ value: condition })
    if (at) sel.insertBefore(at, add)
    else {
      const last = sel.last
      const space = last.spaces.after
      last.spaces.after = ''
      add.spaces.after = space
      sel.append(add)
    }
  })
}).processSync(selector)

const inFrames = (rule) => rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)
const markAll = (box, condition) => box.walkRules((r) => { if (!inFrames(r)) r.selector = mark(r.selector, condition) })

module.exports = () => ({
  postcssPlugin: 'aura-still',
  OnceExit(root, { AtRule }) {
    root.walkAtRules('media', (media) => {
      if (media.__still || media.params.includes(',')) return
      if (FREE.test(media.params)) { media.__still = true; markAll(media, OFF); return }
      if (!REDUCE.test(media.params)) return
      media.__still = true
      const copy = media.clone()
      markAll(copy, ON)
      const rest = media.params.replace(REDUCE, ' ').trim().replace(/^and\s+|\s+and$/gi, '').replace(/\band\s+and\b/gi, 'and').trim()
      if (rest) {
        const box = new AtRule({ name: 'media', params: rest })
        box.__still = true
        box.append(copy.nodes)
        media.after(box)
      } else media.after(copy.nodes)
    })
  },
})
module.exports.postcss = true
