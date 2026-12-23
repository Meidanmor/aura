<template>
  <div class="bkbar-spot" :class="{ 'bkbar-spot--all': d.where === 'all' }">
    <div class="bkbar" :class="{ 'bkbar--away': away, 'bkbar--all': d.where === 'all' }" :aria-hidden="away ? 'true' : undefined">
      <a class="bkbar__main" href="#book" :tabindex="away ? -1 : undefined" @click.prevent="goBook()">
        <span>{{ d.button_text || t('Book now') }}<small v-if="nextText">{{ nextText }}</small></span>
      </a>
      <a v-if="second" class="bkbar__small" :href="second.href" :target="second.blank ? '_blank' : undefined" :rel="second.blank ? 'noopener noreferrer' : undefined" :aria-label="second.label" :tabindex="away ? -1 : undefined">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path :d="second.icon" /></svg>
      </a>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { dockRefresh } from 'src/utils/floating-dock.js'
import { useI18n, currentLocale } from 'src/i18n/index.js'
import { useBkPage, goBook, waOf, telOf, whenText } from './useBkPage.js'

/**
 * Book Bar (bk_book_bar): a bar at the bottom of the screen (phones, or every screen) that goes to the booking
 * form; it steps aside while the form itself is on the screen.
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const page = useBkPage()
const WA = 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm4.5 12.1c-.25-.12-1.47-.72-1.7-.8-.23-.09-.4-.13-.56.12-.17.25-.64.8-.79.97-.14.17-.29.19-.54.06a6.7 6.7 0 0 1-3.34-2.92c-.25-.43.25-.4.72-1.34.08-.17.04-.31-.02-.43l-.76-1.83c-.2-.48-.4-.41-.56-.42h-.48a.92.92 0 0 0-.66.31 2.8 2.8 0 0 0-.87 2.07 4.86 4.86 0 0 0 1.02 2.58 11.1 11.1 0 0 0 4.25 3.76c1.58.68 2.2.74 3 .62.48-.07 1.47-.6 1.68-1.18.2-.58.2-1.08.14-1.18-.06-.1-.23-.17-.48-.29z'
const PHONE = 'M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z'
const nextText = computed(() => {
  const n = page.info.value?.next
  if (d.value.show_next === false || !n) return ''
  return t('Next free time: {when}', { when: whenText(t, currentLocale(), n.date, n.time, n.in_days) })
})
// WhatsApp only with a number, Call only with a phone (owner decision 6).
const second = computed(() => {
  const c = page.contact.value
  if (d.value.second === 'none') return null
  if ((d.value.second || 'whatsapp') === 'whatsapp') {
    const wa = waOf(c.whatsapp)
    return wa ? { href: `https://wa.me/${wa}`, icon: WA, label: 'WhatsApp', blank: true } : null
  }
  const tel = telOf(c.phone)
  return tel ? { href: tel, icon: PHONE, label: t('Call') } : null
})

// Out of the way while the booking form (#book) is on the screen.
const away = ref(false)
let watcher = null
onMounted(() => {
  const form = document.getElementById('book') || document.querySelector('.qbk')
  if (!form || typeof IntersectionObserver === 'undefined') return
  watcher = new IntersectionObserver((entries) => { away.value = entries.some((e) => e.isIntersecting) }, { threshold: 0.15 })
  watcher.observe(form)
})
onBeforeUnmount(() => watcher?.disconnect())
// The floating buttons sit above the bar: they go down and up with it at once, not when the scrolling stops
// (owner video, 2026-12-22: they hung in mid-air while the bar was away).
watch(away, () => nextTick(dockRefresh))
</script>

<style>
/* A bar along the bottom of the screen (prototype bookings-proto-v2): the Book button with the next free time
   under its words, and WhatsApp (only with a number) or Call beside it. */
.bkbar-spot { height: 0; }
.bkbar { position: fixed; z-index: 40; inset-inline: 0; bottom: 0; display: none; align-items: center; gap: 10px; padding: 10px 14px calc(12px + env(safe-area-inset-bottom, 0px)); background: color-mix(in srgb, var(--q-primary, #fff) 88%, transparent); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); color: var(--q-text, inherit); border-top: 1px solid color-mix(in srgb, currentColor 10%, transparent); transition: transform .25s ease, opacity .25s ease; }
.bkbar--away { transform: translateY(110%); opacity: 0; pointer-events: none; }
.bkbar__main { flex: 1; min-width: 0; min-height: 52px; display: inline-flex; align-items: center; justify-content: center; padding: 4px 18px; border-radius: 999px; background: var(--q-secondary); color: var(--q-on-secondary, #fff); font-weight: 600; font-size: 1rem; text-decoration: none; text-align: center; line-height: 1.2; }
.bkbar__main small { display: block; font-size: .72rem; font-weight: 500; opacity: .88; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bkbar__small { flex: none; width: 52px; height: 52px; border-radius: 999px; display: grid; place-items: center; background: var(--q-accent, color-mix(in srgb, currentColor 8%, transparent)); color: inherit; }
.bkbar__small svg { width: 22px; height: 22px; fill: currentColor; }
.bkbar__main:focus-visible, .bkbar__small:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
@media (max-width: 767px) {
  .bkbar { display: flex; }
  .bkbar-spot { height: 84px; }
}
@media (min-width: 768px) {
  .bkbar--all { display: flex; inset-inline: auto 24px; bottom: 24px; width: min(460px, calc(100vw - 48px)); border-radius: 20px; border: 1px solid color-mix(in srgb, currentColor 10%, transparent); box-shadow: 0 10px 30px rgb(0 0 0 / .18); padding: 8px; }
  .bkbar-spot--all { height: 84px; }
}
@media (prefers-reduced-motion: reduce) { .bkbar { transition: none; } }
</style>
