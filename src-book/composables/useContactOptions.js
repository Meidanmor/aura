/**
 * Openly Bookings: the floating contact button's ways to reach the business, from its own details
 * (tenant contact, in window.__QWOO_SITE__.contact) instead of the store's qwoo/v1/contact-options.
 * Replaces src/composables/useContactOptions.js in the bookings build.
 */
import { ref } from 'vue'

export const contactMethods = ref([])
// The message next to the button is a store setting: bookings pages have none (the button's file imports it).
export const contactBubble = ref(null)

let loaded = false

const digits = (value) => String(value || '').replace(/[^\d+]/g, '')

export async function loadContactOptions() {
  if (loaded || typeof window === 'undefined') return
  loaded = true
  const c = window.__QWOO_SITE__?.contact || {}
  const list = []
  const wa = digits(c.whatsapp).replace(/^\+/, '')
  if (wa.length >= 8) list.push({ type: 'whatsapp', href: `https://wa.me/${wa}` })
  const phone = digits(c.phone)
  if (phone.length >= 6) list.push({ type: 'phone', href: `tel:${phone}` })
  contactMethods.value = list
}
