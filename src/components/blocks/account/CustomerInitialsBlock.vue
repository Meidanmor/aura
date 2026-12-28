<template>
  <div v-if="customer || d.show_guest" class="cust-ini sb-text-align" :class="{ 'is-waiting': waiting }" :style="cssVars">
    <component :is="link ? 'router-link' : 'span'" v-bind="link || {}" class="cust-ini__circle" :class="letters.class" :style="letters.style" :aria-label="link ? t('My account') : null" data-clarity-mask="True">
      <span v-if="initials" aria-hidden="true">{{ initials }}</span>
      <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-3.3 0-8 1.7-8 5v1h16v-1c0-3.3-4.7-5-8-5Z" /></svg>
    </component>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { alignToText, setResponsiveVar, toCssLength } from 'src/composables/useSectionStyle.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useAccount, useAccountView } from 'src/composables/useAccount.js'
import { getWasLoggedIn } from 'src/composables/useApiFetch.js'
import { useI18n } from 'src/i18n/index.js'

/** "Customer Initials": the signed-in customer's initials in a circle (stores keep no profile photos). */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const { known } = useAccount()
const { user } = useAccountView()
const mounted = ref(false)
const maybeCustomer = ref(false)
onMounted(() => { maybeCustomer.value = getWasLoggedIn(); mounted.value = true })
const customer = computed(() => (mounted.value ? user.value : null))
const waiting = computed(() => mounted.value && maybeCustomer.value && !known.value && !customer.value)
const letter = (s) => [...String(s || '').trim()][0] || ''
const initials = computed(() => {
  const u = customer.value
  return u ? (`${letter(u.first_name)}${letter(u.last_name)}` || letter(u.email)).toUpperCase() : ''
})
const link = computed(() => {
  const url = String(d.value.link_url || '').trim()
  return /^\/(?!\/)/.test(url) ? { to: url } : null
})
const letters = computed(() => textStyle(d.value, tsKeys('letters')))
const cssVars = computed(() => {
  const vars = {}
  setResponsiveVar(vars, '--sb-align', d.value.alignment, alignToText)
  setResponsiveVar(vars, '--cust-size', d.value.size, toCssLength)
  const bg = resolveGlobalColor(d.value.circle_bg)
  if (bg) vars['--cust-bg'] = bg
  if (d.value.radius) vars['--cust-r'] = toCssLength(d.value.radius)
  return vars
})
</script>

<style>
.cust-ini.is-waiting { visibility: hidden; }
.cust-ini__circle { --cust-now: var(--cust-size, 44px); display: inline-flex; align-items: center; justify-content: center; width: var(--cust-now); height: var(--cust-now); border-radius: var(--cust-r, 50%); background: var(--cust-bg, color-mix(in srgb, currentColor 14%, transparent)); color: inherit; font-size: calc(var(--cust-now) * .4); font-weight: 600; line-height: 1; text-decoration: none; overflow: hidden; }
.cust-ini__circle svg { width: 60%; height: 60%; }
@media (max-width: 1023px) { .cust-ini__circle { --cust-now: var(--cust-size-t, var(--cust-size, 44px)); } }
@media (max-width: 767px) { .cust-ini__circle { --cust-now: var(--cust-size-m, var(--cust-size-t, var(--cust-size, 44px))); } }
</style>
