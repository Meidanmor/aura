/**
 * Moving to another page inside the store (no full load): a screen reader heard nothing and focus
 * stayed on the old link (NVDA test 2026-12-17, fault 1). After each move to another page, focus
 * goes to the new page's level 1 heading (else the main content, else the section a "#" link names)
 * without a visible ring or a scroll, and the new title is said in a polite live region.
 * Not on the first load, not for a filter / sort / section change on the same page.
 */
import { announce } from 'src/utils/announce.js'
import { pageGap } from 'src/utils/page-motion.js'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function visible(el) {
  if (!el || el.closest('[aria-hidden="true"], [inert], [hidden]')) return false
  const r = el.getBoundingClientRect()
  return (r.width > 0 || r.height > 0) && getComputedStyle(el).visibility !== 'hidden'
}

function focusQuietly(el) {
  if (!el) return false
  if (!el.matches('a[href], button, input, select, textarea, [tabindex]')) {
    el.setAttribute('tabindex', '-1')
    el.setAttribute('data-route-focus', '') // app.css: no outline
    el.addEventListener('blur', () => {
      el.removeAttribute('tabindex')
      el.removeAttribute('data-route-focus')
    }, { once: true })
  }
  el.focus({ preventScroll: true })
  return document.activeElement === el
}

/** What is said: the new page's title (else its main heading). */
function pageTitle(main) {
  const h1 = main && [...main.querySelectorAll('h1, [aria-level="1"]')].find(visible)
  return (document.title || h1?.textContent || '').trim()
}

export function installRouteFocus(router, { skip = () => false } = {}) {
  if (typeof window === 'undefined') return
  let turn = 0
  router.afterEach(async (to, from, failure) => {
    if (failure || !from.matched.length || to.path === from.path || skip()) return
    const mine = ++turn
    const before = document.title
    // Let the page's animation finish, open drawers close (focus goes back to their button), and the
    // page's data and title arrive (at most about 2 seconds).
    await pageGap()
    await wait(250)
    for (let i = 0; i < 18 && document.title === before; i++) {
      await wait(100)
      if (mine !== turn) return
    }
    if (mine !== turn) return
    // The shopper already moved on (typed in a field, opened a drawer): leave focus alone.
    const active = document.activeElement
    if (active && active !== document.body && active.closest('input, textarea, select, [role="dialog"], .q-dialog')) return
    const main = document.getElementById('main-content')
    let target = null
    if (to.hash && to.hash.length > 1) {
      try { target = document.getElementById(decodeURIComponent(to.hash.slice(1))) } catch { target = null }
      if (!visible(target)) target = null
    }
    if (!target && main) target = [...main.querySelectorAll('h1, [aria-level="1"]')].find(visible) || main
    const focused = target ? focusQuietly(target) : false
    // Said once (NVDA retest 2026-12-21: the h1 and then the title read the same name twice): a focused
    // heading is read by the screen reader itself, so the title is said only when it adds something.
    const title = pageTitle(main)
    const heading = focused && target.matches('h1, [aria-level="1"]') ? (target.textContent || '').replace(/\s+/g, ' ').trim() : ''
    if (!heading || !title.includes(heading)) announce(title)
  })
}
