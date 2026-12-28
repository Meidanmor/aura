<template>
  <component
    :is="tag" v-if="line" class="cust-data sb-text-align" :class="[lineText.class, { 'is-waiting': waiting }]"
    :style="[cssVars, lineText.style]" :data-ts="lineText['data-ts']" data-clarity-mask="True"
  >
    <component :is="link ? (link.to ? 'router-link' : 'a') : 'span'" v-bind="link || {}" class="cust-data__in">
      <template v-if="line.text !== undefined">{{ line.text }}</template>
      <template v-else>{{ line.before }}<bdi class="cust-data__value" :class="valueText.class" :style="valueText.style" :dir="ltr ? 'ltr' : null">{{ line.value }}</bdi>{{ line.after }}</template>
    </component>
  </component>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { alignToText, setResponsiveVar } from 'src/composables/useSectionStyle.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useAccount, useAccountView } from 'src/composables/useAccount.js'
import { getWasLoggedIn } from 'src/composables/useApiFetch.js'
import { customerDetails, forgetCustomerDetails, loadCustomerDetails } from 'src/composables/useCustomerDetails.js'
import { currentLocale } from 'src/i18n/index.js'
import { useMyCredit } from 'src/composables/useMyCredit.js'
import { formatCurrency } from 'src/utils/formatters.js'

/**
 * One detail of the signed-in customer, each its own block (Store builder → Customer): first / last / full name, email,
 * phone, city, number of orders, store credit, customer since. The owner writes the words around it.
 * The server never knows who this is: it draws the visitor's text (or nothing), and the browser puts the detail in.
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })

const TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'p'])
const SAMPLE = { phone: '050-000-0000', city: 'Tel Aviv', orders: 3, since: '2025-03-14' }
const d = computed(() => props.data.data || {})
const kind = computed(() => String(props.data.type || '').replace('customer_', ''))
const tag = computed(() => (TAGS.has(d.value.tag) ? d.value.tag : 'div'))
const ltr = computed(() => ['email', 'phone', 'credit'].includes(kind.value))

const { known } = useAccount()
const { user } = useAccountView()
const mounted = ref(false) // this block's own flag: the first draw matches the server's page
const maybeCustomer = ref(false)
onMounted(() => { maybeCustomer.value = getWasLoggedIn(); mounted.value = true })
const customer = computed(() => (mounted.value ? user.value : null))
// Someone who was signed in before: the visitor's text stays unseen until the store answers.
const waiting = computed(() => mounted.value && maybeCustomer.value && !known.value && !customer.value)

const MORE = ['phone', 'city', 'orders', 'since']
watch(() => customer.value?.id, (id, was) => {
  if (was && !id) forgetCustomerDetails()
  if (id && MORE.includes(kind.value)) loadCustomerDetails(id)
})
const more = computed(() => (customer.value?.sample ? SAMPLE : customerDetails(customer.value?.id)))
// Asks the store only when someone is signed in; a block's kind never changes.
const credit = kind.value === 'credit' ? useMyCredit().state : null

const DATES = { year: { year: 'numeric' }, month: { month: 'long', year: 'numeric' }, full: { day: 'numeric', month: 'long', year: 'numeric' } }
function dateText(ymd) {
  const [y, m, day] = String(ymd || '').split('-').map(Number)
  return y && m && day ? new Date(y, m - 1, day).toLocaleDateString(currentLocale() || 'en-US', DATES[d.value.date_format] || DATES.month) : ''
}

const value = computed(() => {
  const u = customer.value
  if (!u) return ''
  const first = String(u.first_name || '').trim()
  const last = String(u.last_name || '').trim()
  switch (kind.value) {
    case 'first_name': return first
    case 'last_name': return last
    case 'full_name': return [first, last].filter(Boolean).join(' ')
    case 'email': return u.email || ''
    case 'phone': return more.value?.phone || ''
    case 'city': return more.value?.city || ''
    case 'orders': return more.value?.orders ? String(more.value.orders) : ''
    case 'since': return dateText(more.value?.since)
    case 'credit': return u.sample ? formatCurrency('50', { minorUnit: 0 }) : credit?.amount > 0 ? credit.balance : ''
    default: return ''
  }
})

// "Hello," + Dana + "!": a space before the detail, and after it unless the text goes on with a mark.
const before = computed(() => (d.value.before ? `${d.value.before} ` : ''))
const after = computed(() => (d.value.after ? (/^[\s,.!?:;)\]…׃'’"״-]/.test(d.value.after) ? d.value.after : ` ${d.value.after}`) : ''))
const line = computed(() => {
  if (!customer.value) return d.value.guest_text ? { text: d.value.guest_text } : null
  if (value.value) return { before: before.value, value: value.value, after: after.value }
  return d.value.empty_text ? { text: d.value.empty_text } : null
})

const link = computed(() => {
  const url = String(d.value.link_url || '').trim()
  if (!url) return null
  if (url.startsWith('#')) return { href: url }
  if (/^\/(?!\/)/.test(url)) return { to: url }
  return /^(https?:|mailto:|tel:)/i.test(url) ? { href: url } : null
})
const lineText = computed(() => textStyle(d.value, tsKeys('text'), /^h[1-4]$/.test(tag.value) ? 'headings' : 'text'))
const valueText = computed(() => textStyle(d.value, tsKeys('value')))
const cssVars = computed(() => {
  const vars = {}
  setResponsiveVar(vars, '--sb-align', d.value.alignment, alignToText)
  return vars
})
</script>

<style>
.cust-data { margin: 0; overflow-wrap: anywhere; }
.cust-data.is-waiting { visibility: hidden; }
.cust-data__in { color: inherit; text-decoration: none; }
a.cust-data__in:hover { text-decoration: underline; text-underline-offset: 3px; }
</style>
