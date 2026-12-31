/**
 * A film that follows the scroll, drawn picture by picture (2026-12-29).
 *
 * Moving a <video> with the scroll means a jump (seek) per picture: phones take long and uneven time for each, so the
 * film stutters. Here the browser's own decoder (WebCodecs) makes the pictures ahead of the scroll, a piece at a time
 * (from one key frame to the next), and a canvas shows them: always the right one, in time. A small film mixes two
 * neighbours while moving; a sharp one never does (every edge would show twice), so it needs enough pictures: about one
 * per 8 px of scroll.
 *
 * In a fast swipe (owner's phone, 2026-12-30: it stood still, then jumped 20 to 59 pictures) three things keep it even:
 * the pictures on the way are decoded, not the ones where the scroll ends; when the device can't keep up, only the key
 * frames on the way (every 5 pictures: ffmpeg -g 5); and the film never runs past what is ready, it slows down as the
 * ready pictures run out. The decoder is never flushed between pieces: phones' own decoders take long for that.
 *
 * Needs an ordinary H.264 MP4 with a key frame every 24 pictures or less (ffmpeg -g 12 -movflags +faststart). Anything
 * else (an older browser, another format, far key frames, a file we may not read) → fail(), and the caller falls back to
 * the <video> that seeks.
 */
import { uploadsHere } from './uploads-address.js'

// Decoded pictures take width × height × 4 bytes each: this much at most, together.
const MAX_BYTES = 170e6
const MAX_FILE = 90e6
const EASE_MS = 90
const MIX_WIDTH = 400 // wider films never mix two pictures
const AT_ONCE = 14 // pictures inside the decoder at a time (a phone's decoder works on several at once)
const AHEAD_MS = 110 // the film runs through what is ready in about this time, so it slows down instead of stopping

export const canDrawFilm = () => typeof window !== 'undefined' && typeof window.VideoDecoder === 'function' && typeof window.createImageBitmap === 'function'

/* ---------- Reading the MP4 (only what's needed: where each picture is) ---------- */

const str = (v, at) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3))

/** The boxes between two places: [{ type, start (of its content), end }]. */
function boxes(v, from, to) {
  const out = []
  for (let at = from; at + 8 <= to;) {
    let size = v.getUint32(at)
    let head = 8
    if (size === 1) { if (at + 16 > to) break; size = v.getUint32(at + 8) * 2 ** 32 + v.getUint32(at + 12); head = 16 } else if (size === 0) size = to - at
    if (size < head) break
    out.push({ type: str(v, at + 4), start: at + head, end: at + size })
    at += size
  }
  return out
}
const inside = (v, box, ...path) => path.reduce((b, type) => (b ? boxes(v, b.start, b.end).find((x) => x.type === type) : null), box)

/** Where the moov box is in the bytes so far: its place, 'wait' (more bytes needed) or null (not at the start: no streaming). */
function findMoov(v, got, whole) {
  let at = 0
  while (at + 16 <= got) {
    let size = v.getUint32(at)
    if (size === 1) size = v.getUint32(at + 8) * 2 ** 32 + v.getUint32(at + 12)
    if (size < 8) return null
    if (str(v, at + 4) === 'moov') return at + size <= got ? { start: at + 8, end: at + size } : 'wait'
    at += size
  }
  return whole ? null : 'wait'
}

/** { config, width, height, frames: [{ at, size, key, time }] in decoding order } or null. Exported for its test. */
export function readTrack(v, moov) {
  for (const trak of boxes(v, moov.start, moov.end).filter((b) => b.type === 'trak')) {
    const mdia = inside(v, trak, 'mdia')
    const hdlr = inside(v, mdia, 'hdlr')
    if (!hdlr || str(v, hdlr.start + 8) !== 'vide') continue
    const stbl = inside(v, mdia, 'minf', 'stbl')
    const box = Object.fromEntries((stbl ? boxes(v, stbl.start, stbl.end) : []).map((b) => [b.type, b]))
    if (!box.stsd || !box.stts || !box.stsc || !box.stsz || !(box.stco || box.co64)) return null
    const entry = boxes(v, box.stsd.start + 8, box.stsd.end)[0]
    if (!entry || !['avc1', 'avc3'].includes(entry.type)) return null
    const avcC = boxes(v, entry.start + 78, entry.end).find((b) => b.type === 'avcC')
    if (!avcC) return null
    const width = v.getUint16(entry.start + 24)
    const height = v.getUint16(entry.start + 26)
    const hex = (n) => n.toString(16).padStart(2, '0')
    const codec = `avc1.${hex(v.getUint8(avcC.start + 1))}${hex(v.getUint8(avcC.start + 2))}${hex(v.getUint8(avcC.start + 3))}`

    const same = v.getUint32(box.stsz.start + 4)
    const count = v.getUint32(box.stsz.start + 8)
    if (!count || count > 20000) return null
    const frames = Array.from({ length: count }, (_, i) => ({ at: 0, size: same || v.getUint32(box.stsz.start + 12 + i * 4), key: !box.stss, time: 0 }))
    if (box.stss) for (let i = 0, n = v.getUint32(box.stss.start + 4); i < n; i++) { const f = frames[v.getUint32(box.stss.start + 8 + i * 4) - 1]; if (f) f.key = true }

    const chunks = box.stco || box.co64
    const wide = !box.stco
    const chunkCount = v.getUint32(chunks.start + 4)
    const runs = v.getUint32(box.stsc.start + 4)
    let f = 0
    for (let r = 0; r < runs; r++) {
      const row = box.stsc.start + 8 + r * 12
      const first = v.getUint32(row)
      const per = v.getUint32(row + 4)
      const last = r + 1 < runs ? v.getUint32(row + 12) - 1 : chunkCount
      for (let c = first; c <= last && f < count; c++) {
        const p = chunks.start + 8 + (c - 1) * (wide ? 8 : 4)
        let at = wide ? v.getUint32(p) * 2 ** 32 + v.getUint32(p + 4) : v.getUint32(p)
        for (let k = 0; k < per && f < count; k++, f++) { frames[f].at = at; at += frames[f].size }
      }
    }
    if (f < count) return null

    // Times: only their order counts (pictures may be stored in another order than they are shown: B-frames).
    let t = 0
    f = 0
    for (let i = 0, n = v.getUint32(box.stts.start + 4); i < n; i++) {
      const row = box.stts.start + 8 + i * 8
      for (let k = v.getUint32(row); k > 0 && f < count; k--, f++) { frames[f].time = t; t += v.getUint32(row + 4) }
    }
    if (box.ctts) {
      f = 0
      for (let i = 0, n = v.getUint32(box.ctts.start + 4); i < n; i++) {
        const row = box.ctts.start + 8 + i * 8
        for (let k = v.getUint32(row); k > 0 && f < count; k--, f++) frames[f].time += v.getInt32(row + 4)
      }
    }
    return { width, height, frames, config: { codec, codedWidth: width, codedHeight: height, description: new Uint8Array(v.buffer.slice(avcC.start, avcC.end)), optimizeForLatency: true } }
  }
  return null
}

/** The film in pieces, each starting at a key frame: [{ list (decoding order), first, end (its last byte) }]. */
function pieces(frames) {
  const order = [...frames].sort((a, b) => a.time - b.time)
  order.forEach((f, i) => { f.no = i })
  const out = []
  for (const f of frames) {
    if (!out.length || f.key) out.push({ list: [], first: Infinity, end: 0 })
    const g = out[out.length - 1]
    g.list.push(f)
    g.first = Math.min(g.first, f.no)
    g.end = Math.max(g.end, f.at + f.size)
  }
  return out
}

/* ---------- The player ---------- */

/**
 * { to(progress 0-1), destroy() }. `ready` once the first picture is drawn, `fail` when this film can't be drawn here.
 */
export function scrollFilm(canvas, src, { ready, fail } = {}) {
  // This canvas is solid black until something is drawn: the still picture under it stays in view until the film's own
  // first picture is there (a black screen for up to a second on phones, 2026-12-31).
  canvas.style.opacity = '0'
  const ctx = canvas.getContext('2d', { alpha: false })
  const stop = new AbortController()
  const pics = new Map() // picture number → ImageBitmap
  let dead = false
  let bytes = null
  let got = 0
  let film = null
  let decoder = null
  const asked = new Map() // the time stamp of a picture inside the decoder → its number
  let quiet = 0
  let goal = 0
  let cur = -1
  let way = 1
  let raf = 0
  let last = 0
  let rest = 0
  let drawn = ''
  let shown = -1
  let each = 5 // milliseconds this device needs per picture, measured as it goes
  let lastOut = 0
  let speed = 0 // pictures a second, now

  const giveUp = () => { if (dead) return; destroy(); fail?.() }

  async function load() {
    // A browser with no H.264 at all: known before the film is fetched, not after (the <video> would fetch it again).
    const any = await window.VideoDecoder.isConfigSupported({ codec: 'avc1.64001f', codedWidth: 720, codedHeight: 1280 })
    if (dead) return
    if (!any?.supported) throw new Error('film')
    const res = await fetch(uploadsHere(src), { signal: stop.signal })
    const size = Number(res.headers.get('content-length')) || 0
    if (!res.ok || !res.body || size > MAX_FILE) throw new Error('film')
    bytes = new Uint8Array(size || 4e6)
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (dead) return
      if (value) {
        if (got + value.length > MAX_FILE) throw new Error('film')
        if (got + value.length > bytes.length) { const more = new Uint8Array(Math.max(bytes.length * 2, got + value.length)); more.set(bytes); bytes = more }
        bytes.set(value, got)
        got += value.length
      }
      if (!film) await open(done)
      if (dead) return
      work()
      if (done) break
    }
    if (!film) throw new Error('film')
  }

  async function open(whole) {
    const view = new DataView(bytes.buffer)
    const moov = findMoov(view, got, whole)
    if (moov === 'wait' && !whole) return
    const track = moov && moov !== 'wait' ? readTrack(view, moov) : null
    if (!track) throw new Error('film')
    const parts = pieces(track.frames)
    const longest = Math.max(...parts.map((g) => g.list.length))
    // The piece on screen and its neighbours must fit in memory together.
    if (longest > 30 || longest * 2 * track.width * track.height * 4 > MAX_BYTES) throw new Error('film')
    const ok = await window.VideoDecoder.isConfigSupported(track.config)
    if (!ok?.supported) throw new Error('film')
    if (dead) return
    canvas.width = track.width
    canvas.height = track.height
    film = { ...track, parts, gap: longest, count: track.frames.length, room: Math.max(2 * longest, Math.floor(Math.min(48, MAX_BYTES / (track.width * track.height * 4)))) }
    open1()
    wake()
  }

  const partOf = (no) => { let i = film.parts.length - 1; while (i > 0 && film.parts[i].first > no) i--; return i }
  /**
   * What to decode, the soonest first: from the picture on screen along the way. `thin`: only the key frames (the scroll
   * is faster than this device). What stays in memory is what this list holds.
   */
  function plan() {
    const at = Math.max(0, Math.min(film.count - 1, Math.round(cur < 0 ? want() : cur)))
    const here = partOf(at)
    const to = partOf(Math.round(want()))
    const thin = Math.abs(speed) > 700 / each && Math.abs(want() - cur) > film.gap * 2
    const list = [] // { part, keyOnly }
    let room = film.room
    const add = (i, keyOnly) => { const g = film.parts[i]; if (!g) return; const n = keyOnly ? 1 : g.list.length; if (room >= n) { room -= n; list.push({ part: g, keyOnly }) } }
    if (thin) {
      add(here, true)
      for (let i = here + way; way > 0 ? i <= to : i >= to; i += way) { if (room < film.room - 12) break; add(i, true) }
      add(to, false)
      return list
    }
    // Two pieces the way the shopper goes for each one behind.
    add(here, false)
    for (let k = 1; room >= film.gap && k < film.parts.length; k++) { add(here + (2 * k - 1) * way, false); add(here + 2 * k * way, false); add(here - k * way, false) }
    return list
  }

  /** Hands the decoder the next pieces. It isn't flushed in between (slow on phones), only when it keeps the last ones. */
  function work() {
    if (dead || !film || !bytes) return
    const list = plan()
    const keep = new Set(list.flatMap((x) => (x.keyOnly ? [x.part.first] : x.part.list.map((f) => f.no))))
    for (const no of [Math.floor(cur), Math.round(cur), shown]) keep.add(no)
    for (const [no, pic] of pics) if (!keep.has(no) && pics.size > film.room - film.gap) { pic.close(); pics.delete(no) }
    const inside = new Set(asked.values())
    try {
      for (const x of list) {
        if (asked.size >= AT_ONCE) break
        const g = x.part
        const frames = x.keyOnly ? [g.list[0]] : g.list
        if (g.end > got || frames.every((f) => pics.has(f.no) || inside.has(f.no))) continue
        // A piece that is half inside already (its key frame) is decoded again from its start: pictures need the ones before.
        for (const f of frames) {
          asked.set(f.time, f.no)
          decoder.decode(new window.EncodedVideoChunk({ type: f.key ? 'key' : 'delta', timestamp: f.time, data: bytes.subarray(f.at, f.at + f.size) }))
        }
      }
    } catch { giveUp(); return }
    if (asked.size && !quiet) quiet = setTimeout(drain, 90)
  }

  /** Nothing came out for a while: this decoder waits for more before it gives the last pictures. */
  function drain() {
    quiet = 0
    if (dead || !asked.size || decoder.state !== 'configured') return
    if (performance.now() - lastOut < 80) { quiet = setTimeout(drain, 90); return }
    decoder.flush().then(() => { if (!dead) { asked.clear(); work() } }, () => { if (!dead) giveUp() })
  }

  function open1() {
    decoder = new window.VideoDecoder({
      output: (pic) => {
        const no = asked.get(pic.timestamp)
        asked.delete(pic.timestamp)
        const now = performance.now()
        if (asked.size && now - lastOut < 100) each += (Math.max(1, now - lastOut) - each) * 0.08
        lastOut = now
        if (dead || no == null || pics.has(no)) { pic.close(); if (!dead) work(); return }
        window.createImageBitmap(pic).then((b) => { if (dead || pics.has(no)) b.close(); else { pics.set(no, b); wake() } }, () => { if (!dead) giveUp() }).finally(() => { pic.close(); work() })
      },
      error: () => { if (!dead) giveUp() },
    })
    decoder.configure(film.config)
  }

  const want = () => (film ? goal * (film.count - 1) : 0)

  function paint() {
    const a = Math.floor(cur)
    const mix = film.width > MIX_WIDTH ? 0 : cur - a
    let no = film.width > MIX_WIDTH ? Math.round(cur) : a
    // Not decoded yet (a very fast jump): the nearest one that is.
    if (!pics.has(no)) { no = -1; let best = Infinity; for (const k of pics.keys()) if (Math.abs(k - cur) < best) { best = Math.abs(k - cur); no = k } }
    if (no < 0) return
    shown = no
    const two = no === a && mix > 0.04 && pics.has(a + 1)
    const key = `${no}/${two ? mix.toFixed(2) : 0}`
    if (key === drawn) return
    const first = !drawn
    drawn = key
    ctx.globalAlpha = 1
    ctx.drawImage(pics.get(no), 0, 0)
    if (two) { ctx.globalAlpha = mix; ctx.drawImage(pics.get(a + 1), 0, 0) }
    if (first) requestAnimationFrame(() => { if (dead) return; canvas.style.opacity = ''; ready?.() })
  }

  /** How far the film can go now: the last ready picture on the way with no hole wider than one piece. */
  function edge(to) {
    const dir = to > cur ? 1 : -1
    let at = dir > 0 ? Math.floor(cur) : Math.ceil(cur)
    for (let no = at + dir; dir > 0 ? no <= Math.ceil(to) : no >= Math.floor(to); no += dir) {
      if (pics.has(no)) at = no
      else if (Math.abs(no - at) > film.gap) break
    }
    return dir > 0 ? Math.min(to, at) : Math.max(to, at)
  }

  function step(now) {
    raf = 0
    if (dead || !film) return
    const dt = Math.min(50, now - (last || now))
    last = now
    const to = want()
    if (cur < 0) cur = to
    rest = Math.abs(to - cur) < 0.5 ? rest + dt : 0
    const end = rest > 120 ? Math.round(to) : to
    // A finger moves in jumps, the film doesn't: it follows a little behind, and never past what is ready.
    const move = (end - cur) * (1 - Math.exp(-dt / EASE_MS))
    const free = edge(end) - cur
    const most = Math.abs(free) * (1 - Math.exp(-dt / AHEAD_MS)) + (Math.abs(free) >= 1 ? 0.2 : 0)
    const go = pics.size && Math.abs(end - cur) > 1 ? Math.sign(move) * Math.min(Math.abs(move), most) : move
    speed += ((dt ? move * 1000 / dt : 0) - speed) * 0.4
    cur += go
    if (Math.abs(end - cur) < 0.004) cur = end
    paint()
    if (cur !== to || rest <= 120) raf = requestAnimationFrame(step)
    if (rest > 120 && cur === end) { cancelAnimationFrame(raf); raf = 0; last = 0; speed = 0 }
    work()
  }
  function wake() { if (!raf && !dead && film) raf = requestAnimationFrame(step) }

  function destroy() {
    if (dead) return
    dead = true
    stop.abort()
    cancelAnimationFrame(raf)
    clearTimeout(quiet)
    try { if (decoder && decoder.state !== 'closed') decoder.close() } catch { /* closed already */ }
    for (const pic of pics.values()) pic.close()
    pics.clear()
    bytes = null
  }

  load().catch(giveUp)

  return {
    to(p) {
      const next = Math.min(1, Math.max(0, p))
      if (next !== goal) way = next > goal ? 1 : -1
      // The scene glides, so a big step means it was off screen (a link, Back): start there, don't run through it all.
      if (Math.abs(next - goal) > 0.25) cur = -1
      goal = next
      rest = 0
      wake()
    },
    destroy,
    /** For checks: which picture is shown and how many are ready. */
    at: () => (film && cur >= 0 ? cur / (film.count - 1) : null),
    state: () => ({ cur, shown, each, speed, inside: asked.size, want: want(), ready: pics.size, count: film?.count || 0, here: film ? pics.has(Math.floor(cur)) : false, bytes: got }),
  }
}
