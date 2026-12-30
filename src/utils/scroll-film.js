/**
 * A film that follows the scroll, drawn picture by picture (2026-12-29).
 *
 * Moving a <video> with the scroll means a jump (seek) per picture: phones take long and uneven time for each, so the
 * film stutters. Here the browser's own decoder (WebCodecs) makes the pictures ahead of the scroll, a piece at a time
 * (from one key frame to the next), and a canvas shows them: always the right one, in time. A small film mixes two
 * neighbours while moving; a sharp one never does (every edge would show twice), so it needs enough pictures: about one
 * per 8 px of scroll. When the shopper scrolls faster than this device decodes, only the key frames ahead are decoded
 * until they slow down, so it never stands still (a key frame every 5 pictures: ffmpeg -g 5).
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
const KEYS_AT_ONCE = 3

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

// Short pieces are joined: the decoder works on several pictures at once, one at a time is many times slower.
const PIECE = 10

/** The film in pieces, each starting at a key frame: [{ list (decoding order), first, end (its last byte) }]. */
function pieces(frames) {
  const order = [...frames].sort((a, b) => a.time - b.time)
  order.forEach((f, i) => { f.no = i })
  const out = []
  for (const f of frames) {
    if (!out.length || (f.key && out[out.length - 1].list.length >= PIECE)) out.push({ list: [], first: Infinity, end: 0 })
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
  const ctx = canvas.getContext('2d', { alpha: false })
  const stop = new AbortController()
  const pics = new Map() // picture number → ImageBitmap
  let dead = false
  let bytes = null
  let got = 0
  let film = null
  let decoder = null
  let working = false
  let goal = 0
  let cur = -1
  let way = 1
  let raf = 0
  let last = 0
  let rest = 0
  let drawn = ''
  let rate = 200 // pictures a second this device decodes, measured as it goes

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
    film = { ...track, parts, keys: track.frames.filter((f) => f.key).sort((a, b) => a.no - b.no), count: track.frames.length, room: Math.max(2, Math.floor(Math.min(48, MAX_BYTES / (track.width * track.height * 4)) / longest)) }
    wake()
  }

  const partOf = (no) => { let i = film.parts.length - 1; while (i > 0 && film.parts[i].first > no) i--; return i }
  const has = (g) => g.list.every((f) => pics.has(f.no))

  /** Pieces by how soon they're needed: this one, then two ahead for each one behind. */
  function nearby(here) {
    const out = [here]
    for (let k = 1; out.length < film.room * 2; k++) out.push(here + (2 * k - 1) * way, here + 2 * k * way, here - k * way)
    return out
  }

  /** How many pictures a second the scroll asks for now (the picture runs EASE_MS behind the finger). */
  const asked = () => (cur < 0 ? 0 : Math.abs(want() - cur) * 1000 / EASE_MS)

  /** The next key frames the way the shopper is going, or null when this device keeps up with every picture. */
  function keysAhead() {
    if (asked() < rate * 0.7) return null
    const ahead = film.keys.filter((f) => (f.no - cur) * way >= 0)
    if (way < 0) ahead.reverse()
    return ahead.slice(0, KEYS_AT_ONCE * 2)
  }

  /** Decodes one piece after another, the one on screen first, then the way the shopper is going. */
  async function work() {
    if (working || dead || !film) return
    working = true
    try {
      for (;;) {
        const here = partOf(Math.round(want()))
        const near = nearby(here).filter((i) => film.parts[i]).slice(0, film.room)
        const keys = keysAhead()
        const quick = (keys || []).filter((f) => !pics.has(f.no) && f.at + f.size <= got).slice(0, KEYS_AT_ONCE)
        const next = keys ? null : near.find((i) => !has(film.parts[i]) && film.parts[i].end <= got)
        if ((next == null && !quick.length) || dead) break
        const keep = new Set([...near.flatMap((i) => film.parts[i].list.map((f) => f.no)), ...(keys || []).map((f) => f.no), Math.round(cur)])
        for (const [no, pic] of pics) if (!keep.has(no)) { pic.close(); pics.delete(no) }
        await decode(quick.length ? { list: quick } : film.parts[next])
        wake()
      }
    } catch { giveUp() }
    working = false
  }

  async function decode(part) {
    const byTime = new Map(part.list.map((f) => [f.time, f.no]))
    const waiting = []
    const from = performance.now()
    let bad = null
    if (!decoder || decoder.state === 'closed') {
      decoder = new window.VideoDecoder({ output: (pic) => decoder.__out(pic), error: (e) => decoder.__err(e) })
      decoder.configure(film.config)
    }
    decoder.__out = (pic) => {
      const no = byTime.get(pic.timestamp)
      waiting.push(window.createImageBitmap(pic).then((b) => { if (dead || no == null || pics.has(no)) b.close(); else pics.set(no, b) }, (e) => { bad = e }).finally(() => pic.close()))
    }
    decoder.__err = (e) => { bad = e }
    for (const f of part.list) decoder.decode(new window.EncodedVideoChunk({ type: f.key ? 'key' : 'delta', timestamp: f.time, data: bytes.subarray(f.at, f.at + f.size) }))
    await decoder.flush()
    await Promise.all(waiting)
    if (dead) return
    if (part.end) rate += (part.list.length * 1000 / Math.max(1, performance.now() - from) - rate) * 0.3
    if (bad || !has(part)) throw bad || new Error('film')
  }

  const want = () => (film ? goal * (film.count - 1) : 0)

  function paint() {
    const a = Math.floor(cur)
    const mix = film.width > MIX_WIDTH ? 0 : cur - a
    let no = film.width > MIX_WIDTH ? Math.round(cur) : a
    // Not decoded yet (a very fast jump): the nearest one that is.
    if (!pics.has(no)) { no = -1; let best = Infinity; for (const k of pics.keys()) if (Math.abs(k - cur) < best) { best = Math.abs(k - cur); no = k } }
    if (no < 0) return
    const two = no === a && mix > 0.04 && pics.has(a + 1)
    const key = `${no}/${two ? mix.toFixed(2) : 0}`
    if (key === drawn) return
    const first = !drawn
    drawn = key
    ctx.globalAlpha = 1
    ctx.drawImage(pics.get(no), 0, 0)
    if (two) { ctx.globalAlpha = mix; ctx.drawImage(pics.get(a + 1), 0, 0) }
    if (first) ready?.()
  }

  function step(now) {
    raf = 0
    if (dead || !film) return
    const dt = Math.min(100, now - (last || now))
    last = now
    const to = want()
    if (cur < 0) cur = to
    rest = Math.abs(to - cur) < 0.5 ? rest + dt : 0
    const end = rest > 120 ? Math.round(to) : to
    // A finger moves in jumps, the film doesn't.
    cur += (end - cur) * (1 - Math.exp(-dt / EASE_MS))
    if (Math.abs(end - cur) < 0.004) cur = end
    paint()
    if (cur !== to || rest <= 120) raf = requestAnimationFrame(step)
    if (rest > 120 && cur === end) { cancelAnimationFrame(raf); raf = 0; last = 0 }
    work()
  }
  function wake() { if (!raf && !dead && film) raf = requestAnimationFrame(step) }

  function destroy() {
    if (dead) return
    dead = true
    stop.abort()
    cancelAnimationFrame(raf)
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
      goal = next
      rest = 0
      wake()
    },
    destroy,
    /** For checks: which picture is shown and how many are ready. */
    state: () => ({ cur, want: want(), ready: pics.size, count: film?.count || 0, here: film ? pics.has(Math.floor(cur)) : false, bytes: got }),
  }
}
