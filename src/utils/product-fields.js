/**
 * Questions for the shopper (the store's Qwoo_Product_Fields): text, long text, date, choice,
 * checkbox and file questions a product (or its category) asks before Add to cart, each with an
 * optional extra price. The product carries extensions.qwoo_fields.fields (prices in minor units).
 *
 * useProductFields(productRef) keeps the shopper's answers for the product on screen (the product
 * page and the options popup each have their own), checks them, and gives what the cart sends:
 * { key, answers: { id: value, _key }, lines: [{ label, value, price }], extra (minor units) }.
 * The store checks everything again and sets the price itself.
 */
import { computed, reactive, watch } from 'vue'
import { t } from 'src/i18n/index.js'
import { fetchWithToken } from 'src/composables/useApiFetch.js'

export const fieldsOf = (product) => {
  const list = product?.extensions?.qwoo_fields?.fields
  return Array.isArray(list) ? list : []
}

export const hasRequiredFields = (product) => fieldsOf(product).some((f) => f.required)

// "Choose with quantities": { option id: count } → the total.
export const picksTotal = (v) => (v && typeof v === 'object' ? Object.values(v).reduce((a, n) => a + (Number(n) || 0), 0) : 0)
const isEmpty = (v) => v === undefined || v === null || v === '' || v === false || (typeof v === 'object' && !picksTotal(v))

/** "6 × Pistachio, 4 × Salted caramel · 14 of the store's choice", in the owner's order. */
export function picksText(f, picks) {
  const parts = []
  let total = 0
  for (const o of f.options || []) {
    const n = Number(picks?.[o.id]) || 0
    if (n > 0) { parts.push(`${n} × ${o.label}`); total += n }
  }
  let text = parts.join(', ')
  if (total < (Number(f.max) || 0)) text += ' · ' + t('{n} of the store\'s choice', { n: Number(f.max) - total })
  return text
}

// A short key for a set of answers (letters and digits), the same for the same answers.
function keyOf(answers) {
  const text = JSON.stringify(Object.keys(answers).sort().map((k) => [k, answers[k]]))
  let h = 5381
  let h2 = 52711
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) + h + text.charCodeAt(i)) >>> 0
    h2 = ((h2 << 5) + h2 + text.charCodeAt(i) * 7) >>> 0
  }
  return (h.toString(36) + h2.toString(36)).slice(0, 14).padEnd(8, '0')
}

export function useProductFields(product) {
  const s = reactive({
    answers: {}, // id → value (text, option id, true, 'u:<token>')
    files: {}, // id → { name, uploading, error }
    errors: {}, // id → message
  })
  const list = computed(() => fieldsOf(product.value))
  watch(() => product.value?.id, () => reset())

  function reset() {
    s.answers = {}
    s.files = {}
    s.errors = {}
  }

  function priceOf(f) {
    const v = s.answers[f.id]
    if (isEmpty(v) || f.type === 'qty') return 0
    if (f.type === 'choice') return Number(f.options?.find((o) => o.id === v)?.price) || 0
    return Number(f.price) || 0
  }
  const extra = computed(() => list.value.reduce((sum, f) => sum + priceOf(f), 0))

  function errorFor(f) {
    const v = s.answers[f.id]
    const empty = isEmpty(v)
    if (f.type === 'qty' && !empty && Number(f.min) > 0 && picksTotal(v) < Number(f.min)) return t('Choose at least {n}.', { n: f.min })
    if (s.files[f.id]?.uploading) return t('Wait until the file finishes uploading.')
    if (empty) {
      if (!f.required) return ''
      if (f.type === 'checkbox') return t('Tick this to continue.')
      if (f.type === 'file') return t('Add a file.')
      if (f.type === 'choice') return t('Choose one.')
      if (f.type === 'qty') return Number(f.min) > 0 ? t('Choose at least {n}.', { n: f.min }) : t('Choose at least one.')
      return t('Fill this in.')
    }
    if ((f.type === 'text' || f.type === 'textarea') && String(v).length > (Number(f.max) || 500)) return t('Up to {n} characters.', { n: f.max })
    return ''
  }

  /** Marks every question with a problem; true when all is well. */
  function validate() {
    const errors = {}
    for (const f of list.value) {
      const e = errorFor(f)
      if (e) errors[f.id] = e
    }
    s.errors = errors
    return !Object.keys(errors).length
  }
  function check(f) {
    if (!(f.id in s.errors)) return
    const e = errorFor(f)
    if (e) s.errors[f.id] = e
    else delete s.errors[f.id]
  }

  function set(f, value) {
    s.answers[f.id] = value
    check(f)
  }

  /** What goes to the cart, or null when the product asks nothing. */
  function forCart() {
    if (!list.value.length) return null
    const answers = {}
    const lines = []
    for (const f of list.value) {
      const v = s.answers[f.id]
      if (isEmpty(v)) continue
      if (f.type === 'qty') {
        const picks = {}
        for (const o of f.options || []) if (Number(v[o.id]) > 0) picks[o.id] = Number(v[o.id])
        answers[f.id] = picks
        lines.push({ id: f.id, label: f.label, value: picksText(f, picks), price: '0' })
        continue
      }
      answers[f.id] = f.type === 'text' || f.type === 'textarea' ? String(v).trim() : v
      if (answers[f.id] === '') { delete answers[f.id]; continue }
      let shown = String(v)
      if (f.type === 'choice') shown = f.options?.find((o) => o.id === v)?.label || ''
      if (f.type === 'checkbox') shown = t('Yes')
      if (f.type === 'file') shown = s.files[f.id]?.name || ''
      lines.push({ id: f.id, label: f.label, value: shown, price: String(priceOf(f)) })
    }
    if (!lines.length) return null
    const key = keyOf(answers)
    return { key, answers: { ...answers, _key: key }, lines, extra: extra.value }
  }

  /** The first question with a problem, shown on screen (scrolled to, focused). */
  function showFirstError(root = document) {
    const id = list.value.find((f) => s.errors[f.id])?.id
    if (!id) return
    const el = root.querySelector?.(`[data-field-q="${id}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el?.querySelector('input, textarea, select, button')?.focus({ preventScroll: true })
  }

  async function upload(f, file) {
    if (!file) return
    s.errors[f.id] = ''
    delete s.errors[f.id]
    s.files[f.id] = { name: file.name, uploading: true, error: '' }
    try {
      const out = await uploadFieldFile(file, f, product.value?.id)
      s.answers[f.id] = out.file
      s.files[f.id] = { name: out.name, uploading: false, error: '' }
    } catch (e) {
      delete s.answers[f.id]
      s.files[f.id] = { name: '', uploading: false, error: e.message || t('The file couldn\'t be added. Try again.') }
    }
  }
  // Choose with quantities: one more / one less of a choice, fill the rest, clear.
  const picksOf = (f) => (s.answers[f.id] && typeof s.answers[f.id] === 'object' ? s.answers[f.id] : {})
  const canAdd = (f, o) => !o.out && picksTotal(picksOf(f)) < Number(f.max) && (!Number(f.per) || (Number(picksOf(f)[o.id]) || 0) < Number(f.per))
  function plus(f, o) {
    if (!canAdd(f, o)) return
    const p = { ...picksOf(f) }
    p[o.id] = (Number(p[o.id]) || 0) + 1
    set(f, p)
  }
  function minus(f, o) {
    const p = { ...picksOf(f) }
    const n = (Number(p[o.id]) || 0) - 1
    if (n > 0) p[o.id] = n
    else delete p[o.id]
    set(f, p)
  }
  function fillRest(f) {
    const p = { ...picksOf(f) }
    const open = (f.options || []).filter((o) => !o.out)
    let total = picksTotal(p)
    let added = true
    while (total < Number(f.max) && added) {
      added = false
      for (const o of open) {
        if (total >= Number(f.max)) break
        if (Number(f.per) && (Number(p[o.id]) || 0) >= Number(f.per)) continue
        p[o.id] = (Number(p[o.id]) || 0) + 1
        total++
        added = true
      }
    }
    set(f, p)
  }
  function clearPicks(f) {
    set(f, {})
  }

  function clearFile(f) {
    delete s.answers[f.id]
    delete s.files[f.id]
  }

  return { s, list, extra, priceOf, validate, check, set, forCart, reset, showFirstError, upload, clearFile, picksOf, canAdd, plus, minus, fillRest, clearPicks }
}

const readAsDataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result))
  r.onerror = () => reject(new Error(t('The file couldn\'t be read.')))
  r.readAsDataURL(blob)
})

/**
 * A shopper's file for a question: photos are made smaller here first (at most 2400px; PNG stays
 * PNG), PDFs go as they are. The store checks it and keeps it private. → { file: 'u:<token>', name }.
 */
export async function uploadFieldFile(file, field, productId) {
  const accept = field.accept || 'both'
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '')
  const isImage = /^image\/(jpeg|png|webp)$/.test(file.type || '')
  if ((isPdf && accept === 'image') || (isImage && accept === 'pdf') || (!isPdf && !isImage)) {
    throw new Error(accept === 'image' ? t('Choose a JPG or PNG photo.') : accept === 'pdf' ? t('Choose a PDF file.') : t('Choose a photo (JPG or PNG) or a PDF.'))
  }
  const maxBytes = (Number(field.max) || 3) * 1024 * 1024
  let data
  if (isPdf) {
    if (file.size > maxBytes) throw new Error(t('The file is too big. Up to {n} MB.', { n: field.max || 3 }))
    data = (await readAsDataUrl(file)).replace(/^data:[^;]*;/, 'data:application/pdf;')
  } else {
    if (file.size > 40 * 1024 * 1024) throw new Error(t('The file is too big. Up to {n} MB.', { n: field.max || 3 }))
    const bitmap = await createImageBitmap(file).catch(() => null)
    if (!bitmap) throw new Error(t('This file isn\'t a photo we can use.'))
    const png = file.type === 'image/png'
    let side = 2400
    for (let tries = 0; tries < 4; tries++) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      data = canvas.toDataURL(png ? 'image/png' : 'image/jpeg', 0.88)
      if (data.length * 0.75 <= maxBytes) break
      side = Math.round(side * 0.7)
    }
    if (data.length * 0.75 > maxBytes) throw new Error(t('The file is too big. Up to {n} MB.', { n: field.max || 3 }))
  }
  const res = await fetchWithToken('/wp-json/qwoo/v1/field-file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ product: productId, field: field.id, name: file.name || 'file', data }),
  })
  const out = await res.json().catch(() => null)
  if (!res.ok || !out?.file) throw new Error(out?.message || t('The file couldn\'t be added. Try again.'))
  return out
}
