<template>
  <!-- A div, not a form: it sits inside the Booking block's own form (a nested form's submit bubbles up to it). -->
  <div class="bkf" role="group" :aria-label="form.name">
    <b class="bkf-title">{{ form.name }}</b>
    <p v-if="form.intro" class="bkf-intro">{{ form.intro }}</p>
    <template v-for="q in form.fields" :key="q.id">
      <p v-if="q.type === 'heading'" class="bkf-read">{{ q.label }}</p>
      <div v-else-if="q.type === 'signature'" class="bkf-field">
        <span class="bkf-label">{{ q.label }}{{ q.required ? ' *' : '' }}</span>
        <div class="bkf-pad" :class="{ inked: inked }">
          <canvas ref="pad" class="bkf-canvas" role="img" :aria-label="t('Sign here with your finger or mouse')" @pointerdown="down" @pointermove="drawTo" @pointerup="up" @pointercancel="up" @pointerleave="up" />
          <span v-if="!inked" class="bkf-hint" aria-hidden="true">{{ t('Sign here') }}</span>
        </div>
        <button type="button" class="bkf-link" :disabled="!inked" @click="clearPad">{{ t('Clear the signature') }}</button>
      </div>
      <label v-else-if="q.type === 'check'" class="bkf-check">
        <input :id="id(q)" v-model="answers[q.id]" type="checkbox">
        <span>{{ q.label }}{{ q.required ? ' *' : '' }}</span>
      </label>
      <fieldset v-else-if="q.type === 'yesno'" class="bkf-field bkf-yn">
        <legend class="bkf-label">{{ q.label }}{{ q.required ? ' *' : '' }}</legend>
        <div class="bkf-yn-row">
          <label class="bkf-pill" :class="{ on: answers[q.id] === 'yes' }"><input v-model="answers[q.id]" type="radio" :name="id(q)" value="yes"> {{ t('Yes') }}</label>
          <label class="bkf-pill" :class="{ on: answers[q.id] === 'no' }"><input v-model="answers[q.id]" type="radio" :name="id(q)" value="no"> {{ t('No') }}</label>
        </div>
        <textarea v-if="q.details && answers[q.id] === 'yes'" v-model="answers[q.id + '_details']" class="bkf-input" rows="2" maxlength="1000" :aria-label="t('Details')" :placeholder="t('Please tell us more')" />
      </fieldset>
      <div v-else class="bkf-field">
        <label class="bkf-label" :for="id(q)">{{ q.label }}{{ q.required ? ' *' : '' }}</label>
        <textarea v-if="q.type === 'textarea'" :id="id(q)" v-model="answers[q.id]" class="bkf-input" rows="3" maxlength="3000" />
        <select v-else-if="q.type === 'choice'" :id="id(q)" v-model="answers[q.id]" class="bkf-input">
          <option value="">{{ t('Choose') }}</option>
          <option v-for="o in q.options" :key="o" :value="o">{{ o }}</option>
        </select>
        <input v-else-if="q.type === 'date'" :id="id(q)" v-model="answers[q.id]" class="bkf-input" type="date" dir="ltr">
        <input v-else :id="id(q)" v-model="answers[q.id]" class="bkf-input" maxlength="300">
      </div>
    </template>
    <p v-if="problem || own" class="bkf-problem" role="alert">{{ own || problem }}</p>
    <button type="button" class="bkf-cta" :disabled="busy" @click="send">{{ busy ? t('One moment…') : submitLabel || t('Sign and send') }}</button>
    <p class="bkf-note">{{ t('Your answers go only to {store}.', { store: storeName || t('the business') }) }}</p>
  </div>
</template>

<script setup>
import { nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'src/i18n/index.js'

/**
 * A form to sign (Openly Bookings phase 6b): a health declaration, a consent or questions, with a signature drawn
 * by finger or mouse. Used by the Booking block (when booking asks for it) and the booking page (before the visit).
 * Browser only (it appears after a tap or on the booking page, which loads in the browser). Emits
 * submit({ answers, signature }): the signature as a PNG data URL ('' when the form has none).
 */
const props = defineProps({
  form: { type: Object, required: true },
  busy: { type: Boolean, default: false },
  problem: { type: String, default: '' },
  submitLabel: { type: String, default: '' },
  storeName: { type: String, default: '' },
})
const emit = defineEmits(['submit'])
const { t } = useI18n()
const answers = reactive({})
const own = ref('')
const uid = Math.random().toString(36).slice(2, 8)
const id = (q) => `bkf-${uid}-${q.id}`

/* ---------- the signature pad ---------- */
const pad = ref(null)
const inked = ref(false)
let ctx = null
let drawing = false
let last = null
function setup() {
  const c = Array.isArray(pad.value) ? pad.value[0] : pad.value
  if (!c) return
  const r = c.getBoundingClientRect()
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  c.width = Math.max(1, Math.round(r.width * dpr))
  c.height = Math.max(1, Math.round(r.height * dpr))
  ctx = c.getContext('2d')
  ctx.scale(dpr, dpr)
  ctx.lineWidth = 2.4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#111827'
  inked.value = false
}
onMounted(() => nextTick(setup))
watch(() => props.form, () => nextTick(setup))
const canvasEl = () => (Array.isArray(pad.value) ? pad.value[0] : pad.value)
const at = (e) => { const r = canvasEl().getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
function down(e) {
  if (!ctx) setup()
  drawing = true
  last = at(e)
  canvasEl().setPointerCapture?.(e.pointerId)
  ctx.beginPath()
  ctx.arc(last.x, last.y, 1.1, 0, Math.PI * 2)
  ctx.fillStyle = '#111827'
  ctx.fill()
  e.preventDefault()
}
function drawTo(e) {
  if (!drawing || !ctx) return
  const p = at(e)
  ctx.beginPath()
  ctx.moveTo(last.x, last.y)
  ctx.lineTo(p.x, p.y)
  ctx.stroke()
  last = p
  inked.value = true
  e.preventDefault()
}
function up() { drawing = false }
function clearPad() {
  const c = canvasEl()
  if (!c || !ctx) return
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.restore()
  inked.value = false
}

function send() {
  own.value = ''
  for (const q of props.form.fields || []) {
    if (!q.required || q.type === 'heading') continue
    if (q.type === 'signature' ? !inked.value : !answers[q.id]) {
      own.value = q.type === 'signature' ? t('Please sign the form.') : t('Please answer "{q}".', { q: String(q.label).slice(0, 80) })
      return
    }
  }
  const hasSig = (props.form.fields || []).some((q) => q.type === 'signature')
  emit('submit', { answers: { ...answers }, signature: hasSig && inked.value ? canvasEl().toDataURL('image/png') : '' })
}
</script>

<style>
.bkf { display: grid; gap: 12px; border: 1px solid var(--bkp-line, rgba(127, 127, 127, .3)); border-radius: 14px; padding: 14px; text-align: start; }
.bkf-title { font-size: 1.1em; }
.bkf-intro, .bkf-read { margin: 0; white-space: pre-line; }
.bkf-read { opacity: .85; }
.bkf-field { display: grid; gap: 6px; border: 0; padding: 0; margin: 0; min-width: 0; }
.bkf-label { font-weight: 600; padding: 0; }
.bkf-input { font: inherit; color: inherit; background: transparent; border: 1px solid rgba(127, 127, 127, .45); border-radius: 10px; padding: 10px 12px; width: 100%; box-sizing: border-box; }
.bkf-input:focus { outline: 2px solid var(--q-secondary); outline-offset: 1px; }
.bkf-check { display: flex; gap: 10px; align-items: flex-start; white-space: pre-line; }
.bkf-check input { width: 20px; height: 20px; margin-top: 2px; flex: none; accent-color: var(--q-secondary); }
.bkf-yn-row { display: flex; gap: 8px; }
.bkf-pill { flex: 1; display: flex; justify-content: center; align-items: center; gap: 6px; border: 1px solid rgba(127, 127, 127, .45); border-radius: 10px; padding: 10px; cursor: pointer; font-weight: 600; }
.bkf-pill input { position: absolute; opacity: 0; pointer-events: none; }
.bkf-pill.on { background: var(--q-secondary); border-color: var(--q-secondary); color: var(--q-on-secondary, #fff); }
.bkf-pill:focus-within { outline: 2px solid var(--q-secondary); outline-offset: 2px; }
.bkf-pad { position: relative; height: 150px; border: 1px dashed rgba(127, 127, 127, .6); border-radius: 12px; background: #fff; overflow: hidden; }
.bkf-canvas { width: 100%; height: 100%; display: block; touch-action: none; cursor: crosshair; }
.bkf-hint { position: absolute; inset: 0; display: grid; place-items: center; color: #9ca3af; pointer-events: none; font-size: 1.05em; }
.bkf-link { justify-self: start; background: none; border: 0; padding: 0; color: inherit; text-decoration: underline; font: inherit; font-size: .9em; cursor: pointer; }
.bkf-link:disabled { opacity: .4; cursor: default; }
.bkf-problem { margin: 0; color: var(--q-negative); }
.bkf-cta { font: inherit; font-weight: 700; border: 0; border-radius: 12px; padding: 13px 18px; background: var(--q-secondary); color: var(--q-on-secondary, #fff); cursor: pointer; }
.bkf-cta:disabled { opacity: .6; }
.bkf-note { margin: 0; font-size: .85em; opacity: .7; }
</style>
