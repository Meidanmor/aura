/**
 * After `vercel build` with QWOO_SHARED=1 (.github/workflows/storefront-build.yml): the ready build as two files the
 * platform downloads (QP_Storefront_Build), instead of ~1,850 small ones:
 *   openly-build.json  { format, sha, message, node, pack: { sha256, size }, files: [ [ path, sha1, size, offset ] ] }
 *   openly-build.pack  every file's bytes one after the other (the same content once)
 * Stops when anything of a store, or of this repo's sample store, is inside.
 *
 *   node scripts/pack-build.mjs <out folder>     env: BUILD_SHA, BUILD_MESSAGE
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const OUTPUT = '.vercel/output'
const out = path.resolve(process.argv[2] || 'openly-build')
const sha = String(process.env.BUILD_SHA || '')
if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('BUILD_SHA must be the commit (40 characters).')

const names = new Set()
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = `${dir}/${e.name}`
    if (e.isDirectory()) walk(p)
    else if (e.isFile()) names.add(p)
    else throw new Error(`${p} is a link: the platform can only copy plain files.`)
  }
}
walk(OUTPUT)
for (const name of [...names]) if (name.startsWith(`${OUTPUT}/diagnostics/`)) names.delete(name)
// Files a function uses from their place in the project (dist/ssr/…).
for (const name of [...names]) {
  if (!name.endsWith('.vc-config.json')) continue
  for (const file of Object.values(JSON.parse(fs.readFileSync(name, 'utf-8')).filePathMap || {})) names.add(file)
}

const STORE_FILE = /(^|\/)(static|dist\/ssr\/client|dist\/ssr\/server|public)\/(config|data|sections|homepage-hero|branding|brand-fonts|icons)\/|(^|\/)(static|dist\/ssr\/client|public)\/favicon\.ico$|(^|\/)\.env(\.|$)/
const bad = [...names].filter((n) => STORE_FILE.test(n) || n.includes('..') || path.isAbsolute(n))
if (bad.length) throw new Error(`Store files in the shared build:\n${bad.slice(0, 20).join('\n')}`)
for (const need of [`${OUTPUT}/config.json`, `${OUTPUT}/functions/api/server.func/.vc-config.json`]) if (!names.has(need)) throw new Error(`${need} is missing.`)

fs.mkdirSync(out, { recursive: true })
const pack = fs.openSync(path.join(out, 'openly-build.pack'), 'w')
const whole = createHash('sha256')
const at = new Map()
let size = 0
const files = [...names].sort().map((file) => {
  const bytes = fs.readFileSync(file)
  const hash = createHash('sha1').update(bytes).digest('hex')
  if (!at.has(hash)) {
    at.set(hash, size)
    fs.writeSync(pack, bytes)
    whole.update(bytes)
    size += bytes.length
  }
  return [file, hash, bytes.length, at.get(hash)]
})
fs.closeSync(pack)
const runtime = JSON.parse(fs.readFileSync(`${OUTPUT}/functions/api/server.func/.vc-config.json`, 'utf-8')).runtime
fs.writeFileSync(path.join(out, 'openly-build.json'), JSON.stringify({
  format: 1, sha, message: String(process.env.BUILD_MESSAGE || '').split('\n')[0].slice(0, 200), node: runtime,
  pack: { sha256: whole.digest('hex'), size }, files,
}))
console.log(`[pack] ${files.length} files, ${at.size} different, ${(size / 1048576).toFixed(1)} MB.`)
