/**
 * A scroll story for visitors who asked for no motion: their device's "reduce motion", or "Stop animations" in the
 * accessibility tool (2026-12-31, owner: the hero fell apart there). Nothing is pinned, nothing moves: every stop of the story
 * is a screen of its own, one under the other, with the film's own picture of that stop and what the story shows there.
 * Made from the story itself, so an owner has nothing to build twice. Styles: app.css .sc-still.
 */
const EMPTY = 'img, video, canvas, svg, a, button, input, iframe, model-viewer'
const isShade = (el) => !el.textContent.trim() && !el.querySelector(EMPTY)

/** The film of this screen, as SectionBgVideo.vue left it on its anchor: a phone or an upright tablet may have its own. */
export function filmOf(pin) {
  const d = pin.querySelector(':scope > .sb-bg-video-anchor')?.dataset
  if (!d) return { src: '', poster: '' }
  const up = d.filmUp && window.matchMedia('(max-width: 1023px) and (orientation: portrait)').matches
  const off = d.filmWide === '1' && window.innerWidth < 768 // "not on phones": its cover picture stands there
  return { src: off ? '' : (up ? d.filmUp : d.film) || '', poster: (up ? d.posterUp : '') || d.poster || '' }
}

/** items: [{ el, f, t }] the story's layers with their from / to (0-1); stops: where the story stands (0-1). */
export function stillStory(inner, items, stops, film) {
  const seen = (it, q) => q >= it.f - 0.001 && (q < it.t || it.t >= 1)
  const nearest = (it) => { const m = (it.f + it.t) / 2; let best = 0; stops.forEach((q, i) => { if (Math.abs(q - m) < Math.abs(stops[best] - m)) best = i }); return best }
  const placed = items.map((it) => {
    const at = stops.map((q, i) => (seen(it, q) ? i : -1)).filter((i) => i >= 0)
    const shade = isShade(it.el)
    return { ...it, shade, at: at.length ? at : shade ? [] : [nearest(it)] }
  })
  // A stop where the story says nothing is not a screen; the first one always is.
  const rows = stops.map((q, i) => i).filter((i) => i === 0 || placed.some((it) => !it.shade && it.at[0] === i))
  const made = []
  const row = (i) => rows.indexOf(i) + 1
  for (const it of placed) {
    // Texts and cards stand at their first stop; a shade (an empty box that darkens the film) at each stop it covers.
    const at = (it.shade ? it.at : it.at.slice(0, 1)).filter((i) => rows.includes(i))
    if (!at.length) { it.el.style.display = 'none'; continue }
    it.el.style.gridRow = String(row(at[0]))
    for (const i of at.slice(1)) {
      const more = it.el.cloneNode(true)
      more.removeAttribute('data-sc')
      more.setAttribute('aria-hidden', 'true')
      more.style.gridRow = String(row(i))
      inner.append(more)
      made.push(more)
    }
  }
  const pics = film.src || film.poster ? rows.map((i) => {
    const box = document.createElement('div')
    box.className = 'sc-still-pic'
    box.setAttribute('aria-hidden', 'true')
    box.style.gridRow = String(row(i))
    if (film.poster) box.style.backgroundImage = `url("${film.poster.replace(/["\\\n]/g, encodeURIComponent)}")`
    inner.append(box)
    made.push(box)
    return { box, q: stops[i] }
  }) : []
  let gone = false
  let drawing = false
  return {
    /** Once the story is near the screen. */
    draw() {
      if (drawing || gone || !film.src) return
      drawing = true
      drawPictures(film.src, pics, () => gone).catch(() => { /* the cover picture stays */ })
    },
    destroy() {
      gone = true
      for (const n of made) n.remove()
      for (const it of items) { it.el.style.gridRow = ''; it.el.style.display = '' }
    },
  }
}

const once = (el, name, ms) => new Promise((resolve, reject) => {
  const end = (ok) => { clearTimeout(timer); el.removeEventListener(name, yes); el.removeEventListener('error', no); if (ok) resolve(); else reject(new Error(name)) }
  const yes = () => end(true)
  const no = () => end(false)
  const timer = setTimeout(no, ms)
  el.addEventListener(name, yes)
  el.addEventListener('error', no)
})

/** One hidden video goes from stop to stop and its picture is drawn: only those parts of the file are loaded. */
async function drawPictures(src, pics, gone) {
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.setAttribute('playsinline', '')
  v.preload = 'metadata'
  try {
    const ready = once(v, 'loadedmetadata', 20000)
    v.src = src
    await ready
    // An iPhone shows no picture of a video that never played: one silent play that stops at once (never on screen).
    try { await v.play(); v.pause() } catch { /* not allowed: seeking may still do */ }
    for (const { box, q } of pics) {
      if (gone()) return
      const at = q * Math.max(0, v.duration - 1 / 24) + 0.01
      if (Math.abs(v.currentTime - at) > 0.005) {
        const there = once(v, 'seeked', 15000)
        v.currentTime = at
        try { await there } catch { continue } // too slow: this stop keeps the cover picture
      }
      // The picture itself may come a moment after "seeked".
      await new Promise((resolve) => { const t = setTimeout(resolve, 160); v.requestVideoFrameCallback?.(() => { clearTimeout(t); resolve() }) })
      if (gone() || !v.videoWidth) return
      const c = document.createElement('canvas')
      c.width = v.videoWidth
      c.height = v.videoHeight
      c.getContext('2d').drawImage(v, 0, 0)
      box.append(c)
    }
  } finally {
    v.removeAttribute('src')
    v.load()
  }
}
