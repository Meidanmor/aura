<template>
  <div ref="rootEl" class="form-block" :class="[layoutClasses, fieldText.class, { 'form-block--ink': !!fieldInk }]" :style="[cssVars, fieldText.style, fieldInk ? { '--fb-ink': fieldInk } : null]">
    <div v-if="submitted" class="form-block__success" role="status" v-bind="messageText" :style="accentVars">
      <q-icon :name="matCheckCircle" size="24px" />
      <span>{{ successMessage }}</span>
    </div>

    <q-form
        v-else
        ref="formRef"
        class="form-block__form"
        :style="accentVars"
        greedy
        novalidate
        @submit.prevent="onSubmit"
        @validation-error="onValidationError"
    >
      <div class="form-block__fields">
        <div
            v-for="field in fields"
            :key="field.key"
            class="form-block__field"
            :class="{ 'form-block__field--half': field.width === 'half' }"
        >
          <!-- Single checkbox (e.g. consent) -->
          <q-field :for="fid(`${field.key}-1`)"
              v-if="field.field_type === 'checkbox'"
              v-model="values[field.key]"
              borderless
              dense
              :rules="field.required ? [(v) => v === true || t('Please check “{name}”.', { name: field.label })] : []"
              :error="!!serverErrors[field.key]"
              :error-message="serverErrors[field.key]"
          >
            <template #control>
              <q-checkbox v-model="values[field.key]" :label="labelFor(field)" />
            </template>
          </q-field>

          <!-- Radio group / checkbox group -->
          <q-field :for="fid(`${field.key}-2`)"
              v-else-if="field.field_type === 'radio' || field.field_type === 'checkboxes'"
              v-model="values[field.key]"
              borderless
              :label="labelFor(field)"
              stack-label
              :rules="groupRules(field)"
              :error="!!serverErrors[field.key]"
              :error-message="serverErrors[field.key]"
          >
            <template #control>
              <q-option-group
                  v-model="values[field.key]"
                  :options="optionList(field)"
                  :type="field.field_type === 'radio' ? 'radio' : 'checkbox'"
                  inline
              />
            </template>
          </q-field>

          <!-- Dropdown -->
          <q-select :for="fid(`${field.key}-3`)"
              v-else-if="field.field_type === 'select'"
              v-model="values[field.key]"
              :options="optionValues(field)"
              :label="labelFor(field)"
              v-bind="inputStyleProps"
              :rules="field.required ? [(v) => !!v || t('“{name}” is required.', { name: field.label })] : []"
              :error="!!serverErrors[field.key]"
              :error-message="serverErrors[field.key]"
              lazy-rules
          />

          <!-- Text-like inputs -->
          <q-input :for="fid(`${field.key}-4`)"
              v-else
              v-model="values[field.key]"
              :type="inputType(field)"
              :label="labelFor(field)"
              :placeholder="field.placeholder || undefined"
              :autogrow="field.field_type === 'textarea'"
              :autocomplete="autocomplete(field)"
              v-bind="inputStyleProps"
              :rules="textRules(field)"
              :error="!!serverErrors[field.key]"
              :error-message="serverErrors[field.key]"
              lazy-rules
              @update:model-value="serverErrors[field.key] = ''"
          />
        </div>
      </div>

      <!-- Honeypot: hidden from people, filled in by naive bots. -->
      <div class="hp-field" aria-hidden="true">
        <label>{{ t('Leave this empty') }} <input v-model="honeypotField" type="text" tabindex="-1" autocomplete="off" /></label>
      </div>

      <div class="form-block__actions">
        <q-btn
            type="submit"
            :label="d.submit_text || t('Submit')"
            :loading="submitting"
            :outline="buttonStyle === 'outline'"
            :unelevated="buttonStyle !== 'outline'"
            :color="buttonStyle === 'secondary' ? 'secondary' : 'primary'"
            class="form-block__submit"
            :class="buttonText.class"
            :style="[submitStyle, buttonText.style]"
            :size="['sm', 'md', 'lg'].includes(d.button_size) ? d.button_size : 'md'"
            no-caps
        />
      </div>

      <p v-if="formError" class="form-block__error" role="alert">{{ formError }}</p>
    </q-form>
  </div>
</template>

<script setup>
import { useFieldIds } from 'src/utils/field-id.js'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { contrast, onColor, inkOn } from 'src/utils/on-color.js'
import { matCheckCircle } from '@quasar/extras/material-icons'
import { useHoneypot } from 'src/composables/useHoneypot.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { asResponsive, setResponsiveVar, toCssLength, alignToFlex } from 'src/composables/useSectionStyle.js'
import { useI18n } from 'src/i18n/index.js'

const rootEl = ref(null)
import { gradientOf } from 'src/utils/gradient.js'
import { mergeBinds, textStyle, textVars, tsKeys } from 'src/utils/text-style.js'

const fid = useFieldIds()

const { t } = useI18n()

const props = defineProps({
  data: { type: Object, required: true },
  blockId: { type: String, default: '' },
  page: { type: String, default: 'home' },
})

const d = computed(() => props.data.data || {})

/**
 * The fields this form shows. Newsletter/contact forms have a fixed
 * shape that MUST match form_field_definitions() in the plugin
 * (trait-sb-forms.php); custom forms use the fields built in the admin.
 */
const fields = computed(() => {
  switch (d.value.form_type) {
    case 'contact':
      return [
        { key: 'name', label: t('Name'), field_type: 'text', required: true, width: 'half' },
        { key: 'email', label: t('Email'), field_type: 'email', required: true, width: 'half' },
        { key: 'phone', label: t('Phone'), field_type: 'tel', required: false, width: 'full' },
        { key: 'message', label: t('Message'), field_type: 'textarea', required: true, width: 'full' },
      ]
    case 'custom':
      return (d.value.fields || []).filter((f) => f.key && f.label)
    default: {
      const list = []
      if (d.value.collect_name) list.push({ key: 'name', label: t('Name'), field_type: 'text', required: false, width: 'full' })
      list.push({ key: 'email', label: t('Email'), field_type: 'email', required: true, width: 'full', placeholder: 'you@example.com' })
      return list
    }
  }
})

const values = reactive({})
const serverErrors = reactive({})

// (Re)initialize values whenever the field list changes (e.g. live preview edits).
watch(fields, (list) => {
  for (const f of list) {
    if (f.key in values) continue
    values[f.key] = f.field_type === 'checkbox' ? false : (f.field_type === 'checkboxes' ? [] : '')
  }
}, { immediate: true })

const { honeypotField, isLikelyBot } = useHoneypot()
const formRef = ref(null)
const submitting = ref(false)
const submitted = ref(false)
const formError = ref('')
const successMessage = ref('')

const buttonStyle = computed(() => d.value.button_style || 'primary')

// Text styles: labels and input text are drawn inside Quasar's fields (CSS
// variables, read below); the button and the thank-you message directly.
const fieldText = computed(() => mergeBinds(
  textVars(d.value, tsKeys('label'), 'text', 'fl'),
  textVars(d.value, tsKeys('input'), 'text', 'fi'),
))
const buttonText = computed(() => textStyle(d.value, tsKeys('button', { size: 'button_text_size', color: null }), 'buttons'))
const messageText = computed(() => textStyle(d.value, tsKeys('message')))

// Fill set explicitly: the theme's global `body .q-btn { background: … }`
// rule would otherwise override Quasar's bg-primary/bg-secondary.
const submitStyle = computed(() => {
  const bg = ownColor(d.value.button_bg_color)
  const txt = ownColor(d.value.button_text_color)
  const style = {}
  if (buttonStyle.value === 'outline') {
    if (bg) style['border-color'] = bg
  } else {
    const own = gradientOf(d.value.button_bg_color, d.value.button_bg_color2, 90)
    style.background = own
      ? own.replaceAll('var(--q-primary)', 'var(--qf-store-primary, var(--q-primary))')
      : `var(--q-${buttonStyle.value === 'secondary' ? 'secondary' : 'primary'})`
  }
  if (txt) style.color = `${txt} !important`
  return style
})

const inputStyleProps = computed(() => {
  const style = d.value.field_style || 'outlined'
  return { outlined: style === 'outlined', filled: style === 'filled' }
})

const labelFor = (f) => (f.required ? `${f.label} *` : f.label)

const optionValues = (f) => String(f.options || '').split('\n').map((o) => o.trim()).filter(Boolean)
const optionList = (f) => optionValues(f).map((o) => ({ label: o, value: o }))

const INPUT_TYPES = { email: 'email', tel: 'tel', number: 'number', url: 'url', date: 'date', textarea: 'textarea' }
const inputType = (f) => INPUT_TYPES[f.field_type] || 'text'

const autocomplete = (f) => {
  if (f.field_type === 'email') return 'email'
  if (f.field_type === 'tel') return 'tel'
  if (f.key === 'name') return 'name'
  return undefined
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function textRules(f) {
  const rules = []
  if (f.required) rules.push((v) => (v !== '' && v != null) || t('“{name}” is required.', { name: f.label }))
  if (f.field_type === 'email') rules.push((v) => !v || EMAIL_RE.test(v) || t('Please enter a valid email address.'))
  if (f.field_type === 'url') rules.push((v) => !v || /^https?:\/\/\S+$/i.test(v) || t('Please enter a full URL (https://…).'))
  return rules
}

function groupRules(f) {
  if (!f.required) return []
  return f.field_type === 'radio'
      ? [(v) => !!v || t('Please choose an option for “{name}”.', { name: f.label })]
      : [(v) => (Array.isArray(v) && v.length > 0) || t('Please choose at least one option for “{name}”.', { name: f.label })]
}

function onValidationError() {
  requestAnimationFrame(() => {
    const el = document.activeElement
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })
}

async function onSubmit() {
  formError.value = ''
  Object.keys(serverErrors).forEach((k) => { serverErrors[k] = '' })

  if (isLikelyBot()) {
    // Quietly pretend it worked.
    successMessage.value = d.value.success_message || t('Thanks!')
    submitted.value = true
    return
  }

  submitting.value = true
  try {
    const payload = {}
    for (const f of fields.value) payload[f.key] = values[f.key]

    const res = await fetch('/wp-json/qwoo/v1/forms/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ page: props.page, block_id: props.blockId, values: payload, hp: honeypotField.value }),
    })
    const json = await res.json().catch(() => ({}))

    if (!res.ok) {
      const fieldErrors = json?.data?.fields || {}
      Object.assign(serverErrors, fieldErrors)
      formError.value = t(json?.message || 'Something went wrong. Please try again.')
      return
    }

    successMessage.value = d.value.success_message || t(json.message || 'Thanks!')
    submitted.value = true
    // The owner's events (Analytics → Events): a form was sent. Never what was written.
    window.dispatchEvent(new CustomEvent('qwoo:form_sent', { detail: { el: rootEl.value } }))
  } catch (err) {
    console.error('[FormBlock] submit failed', err)
    formError.value = t('Could not send the form. Please check your connection and try again.')
  } finally {
    submitting.value = false
  }
}

const layoutClasses = computed(() => {
  const layout = asResponsive(d.value.layout || 'stacked')
  const align = asResponsive(d.value.button_align || 'left')
  return {
    'fb-inline-d': layout.desktop === 'inline',
    'fb-inline-t': layout.tablet === 'inline',
    'fb-inline-m': layout.mobile === 'inline',
    'fb-btn-full-d': align.desktop === 'stretch',
    'fb-btn-full-t': align.tablet === 'stretch',
    'fb-btn-full-m': align.mobile === 'stretch',
  }
})

const cssVars = computed(() => {
  const vars = {}
  setResponsiveVar(vars, '--fb-maxw', d.value.max_width, toCssLength)
  setResponsiveVar(vars, '--fb-btn-align', d.value.button_align, alignToFlex)
  // Quasar paints focused fields, checked radios/checkboxes and the default
  // submit button with --q-primary. Overriding it inside this form only lets
  // the admin pick a readable accent even when the site's primary color is a
  // background tone (e.g. #fafafa).
  // Forms saved before this option existed fall back to Secondary.
  const accent = formAccent.value
  if (accent) vars['--qf-focus'] = accent // focused field line + label (app.css)
  // The store's real primary, taken here (this box doesn't override --q-primary; its children do, accentVars), so a
  // colour the owner set to "global:primary" inside the form stays the store's primary (2026-12-01: a submit button
  // with text "global:primary" took the accent and read 1:1 on its own background).
  vars['--qf-store-primary'] = 'var(--q-primary)'
  return vars
})

const formAccent = computed(() => resolveGlobalColor('accent_color' in d.value ? d.value.accent_color : 'global:secondary'))

// The accent as --q-primary inside the form (fields, checks, the default button), on the form and the thank-you box.
const accentVars = computed(() => {
  const accent = formAccent.value
  // "global:primary" resolves to var(--q-primary): setting --q-primary to itself is a cycle, which makes the
  // variable invalid inside the form (labels, field lines and the button lost their colours, 2026-11-30).
  if (!accent || accent.replace(/\s+/g, '') === 'var(--q-primary)') return null
  // The default button's text follows: a light primary's dark text sat on the dark accent (2026-12-29).
  const ink = inkOn('accent_color' in d.value ? d.value.accent_color : 'global:secondary')
  return { '--q-primary': accent, ...(ink ? { '--q-on-primary': ink } : {}) }
})

// An owner colour inside the form: "global:primary" means the store's primary, not the form's accent.
const ownColor = (value) => (value === 'global:primary' ? 'var(--qf-store-primary, var(--q-primary))' : resolveGlobalColor(value))

/**
 * Fields readable on the box they sit in (2026-11-29): a light box inside a dark footer kept the footer's
 * near-white text, so the email field and its placeholder vanished on cream. After mount, when the text colour
 * around the form barely contrasts with the first background behind it, the fields take a readable ink.
 * A field text colour or label colour the owner set stays (the rules below come later in the stylesheet); the rest of
 * the field (label, line, placeholder) is still checked: with only the text colour set, the line and the label stayed
 * cream on cream and the field looked missing (2026-12-31).
 */
const fieldInk = ref('')
function checkInk() {
  const el = rootEl.value
  if (!el || typeof getComputedStyle !== 'function') return
  let bg = ''
  for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
    const c = getComputedStyle(n).backgroundColor
    const alpha = /^rgba\(/.test(c) ? parseFloat(c.split(',')[3]) : 1
    if (c && c !== 'transparent' && alpha > 0.5) { bg = c; break }
  }
  const ink = getComputedStyle(el).color
  if (bg && ink && contrast(ink, bg) < 3) fieldInk.value = onColor(bg)
}
onMounted(() => { setTimeout(checkInk, 0) })
</script>

<style scoped>
.form-block--ink { color: var(--fb-ink); }
.form-block--ink :deep(:is(.q-field__native, .q-field__input, .q-field__label, .q-field__marginal)) { color: var(--fb-ink); }
/* The example text only once the label has moved up (Quasar hides it until then with a transparent colour, which these
   rules win over): else both sat on top of each other in an empty field (2027-01-01). */
.form-block--ink :deep(.q-field--float :is(.q-field__native, .q-field__input)::placeholder) { color: var(--fb-ink); opacity: 0.62; }
.form-block--ink :deep(.q-field--outlined .q-field__control:before) { border-color: var(--fb-ink); opacity: 0.45; }
.form-block { width: 100%; max-width: var(--fb-maxw, none); }
.form-block__fields { display: flex; flex-wrap: wrap; gap: 4px 16px; }
.form-block__field { flex: 1 1 100%; min-width: 0; }
.form-block__actions { display: flex; justify-content: var(--fb-btn-align, flex-start); margin-top: 4px; }
.form-block__error { color: var(--q-negative); margin: 12px 0 0; }

/* Labels: the fields' own labels, checkbox and radio labels. */
.ts-fl-font :deep(:is(.q-field__label, .q-checkbox__label, .q-radio__label)) { font-family: var(--ts-fl-font); }
.ts-fl-weight :deep(:is(.q-field__label, .q-checkbox__label, .q-radio__label)) { font-weight: var(--ts-fl-weight); }
.ts-fl-color :deep(:is(.q-field__label, .q-checkbox__label, .q-radio__label)) { color: var(--ts-fl-color); }
/* Input text: what's typed or picked. */
.ts-fi-font :deep(:is(.q-field__native, .q-field__input)) { font-family: var(--ts-fi-font); }
.ts-fi-color :deep(:is(.q-field__native, .q-field__input)) { color: var(--ts-fi-color); }
.ts-fi-color :deep(.q-field--float :is(.q-field__native, .q-field__input)::placeholder) { color: var(--ts-fi-color); }
@media (min-width: 1024px) {
  .ts-fl-sz-d :deep(:is(.q-field__label, .q-checkbox__label, .q-radio__label)) { font-size: var(--ts-fl-size); }
  .ts-fi-sz-d :deep(:is(.q-field__native, .q-field__input)) { --field-fs: var(--ts-fi-size); font-size: var(--ts-fi-size); }
  .ts-fl-lh-d :deep(:is(.q-field__label, .q-checkbox__label, .q-radio__label)) { line-height: var(--ts-fl-lh); }
  .ts-fi-lh-d :deep(:is(.q-field__native, .q-field__input)) { line-height: var(--ts-fi-lh); }
}
@media (min-width: 768px) and (max-width: 1023px) {
  .ts-fl-sz-t :deep(:is(.q-field__label, .q-checkbox__label, .q-radio__label)) { font-size: var(--ts-fl-size-t, var(--ts-fl-size)); }
  .ts-fi-sz-t :deep(:is(.q-field__native, .q-field__input)) { --field-fs: var(--ts-fi-size-t, var(--ts-fi-size)); font-size: var(--ts-fi-size-t, var(--ts-fi-size)); }
  .ts-fl-lh-t :deep(:is(.q-field__label, .q-checkbox__label, .q-radio__label)) { line-height: var(--ts-fl-lh-t, var(--ts-fl-lh)); }
  .ts-fi-lh-t :deep(:is(.q-field__native, .q-field__input)) { line-height: var(--ts-fi-lh-t, var(--ts-fi-lh)); }
}
@media (max-width: 767px) {
  .ts-fl-sz-m :deep(:is(.q-field__label, .q-checkbox__label, .q-radio__label)) { font-size: var(--ts-fl-size-m, var(--ts-fl-size-t, var(--ts-fl-size))); }
  .ts-fi-sz-m :deep(:is(.q-field__native, .q-field__input)) { --field-fs: var(--ts-fi-size-m, var(--ts-fi-size-t, var(--ts-fi-size))); font-size: var(--ts-fi-size-m, var(--ts-fi-size-t, var(--ts-fi-size))); }
  .ts-fl-lh-m :deep(:is(.q-field__label, .q-checkbox__label, .q-radio__label)) { line-height: var(--ts-fl-lh-m, var(--ts-fl-lh-t, var(--ts-fl-lh))); }
  .ts-fi-lh-m :deep(:is(.q-field__native, .q-field__input)) { line-height: var(--ts-fi-lh-m, var(--ts-fi-lh-t, var(--ts-fi-lh))); }
}
.form-block__success {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px;
  border-radius: 8px;
  background: rgba(33, 186, 69, 0.1);
  color: var(--q-positive);
}

@media (min-width: 768px) {
  .form-block__field--half { flex: 1 1 calc(50% - 8px); }
}

/* Inline layout: fields and button on one row. */
@media (min-width: 1024px) {
  .form-block { max-width: var(--fb-maxw, none); }
  .fb-inline-d .form-block__form { display: flex; align-items: flex-start; gap: 12px; }
  .fb-inline-d .form-block__fields { flex: 1 1 auto; flex-wrap: nowrap; }
  .fb-inline-d .form-block__actions { margin-top: 0; }
  .fb-inline-d .form-block__submit { min-height: 56px; }
  .fb-btn-full-d .form-block__submit { width: 100%; }
}
@media (min-width: 768px) and (max-width: 1023px) {
  .form-block { max-width: var(--fb-maxw-t, var(--fb-maxw, none)); }
  .form-block__actions { justify-content: var(--fb-btn-align-t, var(--fb-btn-align, flex-start)); }
  .fb-inline-t .form-block__form { display: flex; align-items: flex-start; gap: 12px; }
  .fb-inline-t .form-block__fields { flex: 1 1 auto; flex-wrap: nowrap; }
  .fb-inline-t .form-block__actions { margin-top: 0; }
  .fb-inline-t .form-block__submit { min-height: 56px; }
  .fb-btn-full-t .form-block__submit { width: 100%; }
}
@media (max-width: 767px) {
  .form-block { max-width: var(--fb-maxw-m, var(--fb-maxw-t, var(--fb-maxw, none))); }
  .form-block__actions { justify-content: var(--fb-btn-align-m, var(--fb-btn-align-t, var(--fb-btn-align, flex-start))); }
  .fb-inline-m .form-block__form { display: flex; align-items: flex-start; gap: 12px; }
  .fb-inline-m .form-block__fields { flex: 1 1 auto; flex-wrap: nowrap; }
  .fb-inline-m .form-block__actions { margin-top: 0; }
  .fb-inline-m .form-block__submit { min-height: 56px; }
  .fb-btn-full-m .form-block__submit { width: 100%; }
}
</style>
