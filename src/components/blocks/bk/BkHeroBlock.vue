<template>
  <div class="bkh" :class="[`bkh--${d.layout || 'split'}`, `bkh--${d.size || 'tall'}`, { 'bkh--pic': !!pic }]" :style="vars">
    <div class="bkh__words">
      <p v-if="d.eyebrow" class="bkh__eyebrow">{{ d.eyebrow }}</p>
      <h1 class="bkh__title" :class="titleText.class" :style="titleText.style">{{ d.title || page.name.value }}</h1>
      <p v-if="d.text" class="bkh__text" :class="bodyText.class" :style="bodyText.style">{{ d.text }}</p>
      <ul v-if="facts.length" class="bkh__facts">
        <li v-for="f in facts" :key="f.key" :class="`bkh__fact--${f.key}`"><span class="bkh__dot" aria-hidden="true" />{{ f.text }}</li>
      </ul>
      <div class="bkh__btns">
        <a class="bkh__btn bkh__btn--main" href="#book" @click.prevent="goBook()">{{ d.button_text || t('Book now') }}</a>
        <a v-if="second" class="bkh__btn bkh__btn--alt" :href="second.href" :target="second.blank ? '_blank' : undefined" :rel="second.blank ? 'noopener noreferrer' : undefined">{{ second.text }}</a>
      </div>
    </div>
    <div v-if="(d.layout || 'split') !== 'plain'" class="bkh__pic" aria-hidden="true">
      <img v-if="pic" :src="pic" :alt="d.image?.alt || ''" fetchpriority="high">
      <span v-else-if="page.editor.value" class="bkh__hint">{{ t('Your photo here') }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n, currentLocale } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { imageUrl } from 'src/utils/inline-svg.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useBkPage, goBook, waOf, telOf, whenText, dayName } from './useBkPage.js'

/** Booking page opening (bk_hero): name, a few words, open now / the next free time, Book + WhatsApp or Call. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const page = useBkPage()
const pic = computed(() => imageUrl(d.value.image))
const vars = computed(() => ({ '--bkh-tone': resolveGlobalColor(d.value.tone || 'global:accent') || 'var(--q-accent)' }))
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))

const facts = computed(() => {
  const i = page.info.value
  if (!i) return []
  const out = []
  const loc = currentLocale()
  if (d.value.show_open !== false) {
    if (i.open_now) out.push({ key: 'open', text: i.closes ? t('Open now · until {time}', { time: i.closes }) : t('Open now') })
    else if (i.opens) out.push({ key: 'closed', text: i.opens.in_days === 0 ? t('Opens today at {time}', { time: i.opens.time }) : i.opens.in_days === 1 ? t('Opens tomorrow at {time}', { time: i.opens.time }) : t('Opens {day} at {time}', { day: dayName(i.opens.day, loc), time: i.opens.time }) })
  }
  if (d.value.show_next !== false && i.next) out.push({ key: 'next', text: t('Next free time: {when}', { when: whenText(t, loc, i.next.date, i.next.time, i.next.in_days) }) })
  return out
})
// WhatsApp only with a number, Call only with a phone (owner decision 6).
const second = computed(() => {
  const c = page.contact.value
  if (d.value.second === 'none') return null
  if ((d.value.second || 'whatsapp') === 'whatsapp') {
    const wa = waOf(c.whatsapp)
    return wa ? { href: `https://wa.me/${wa}`, text: d.value.second_text || 'WhatsApp', blank: true } : null
  }
  const tel = telOf(c.phone)
  return tel ? { href: tel, text: d.value.second_text || t('Call') } : null
})
</script>

<style>
.bkh { width: 100%; display: grid; gap: clamp(20px, 4vw, 48px); align-items: center; }
.bkh--split { grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); }
.bkh--arch, .bkh--plain { grid-template-columns: minmax(0, 1fr); justify-items: center; text-align: center; }
.bkh--arch .bkh__pic { order: -1; width: min(420px, 80%); aspect-ratio: 4 / 4.6; border-radius: 999px 999px 24px 24px; }
.bkh--cover { position: relative; grid-template-columns: minmax(0, 1fr); min-height: clamp(420px, 70vh, 640px); border-radius: 24px; overflow: hidden; padding: clamp(24px, 5vw, 56px); align-items: end; }
.bkh--cover .bkh__pic { position: absolute; inset: 0; border-radius: 0; z-index: 0; }
.bkh--cover.bkh--pic .bkh__pic::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to top, rgb(0 0 0 / .6), rgb(0 0 0 / .05) 65%); }
.bkh--cover .bkh__words { position: relative; z-index: 1; }
.bkh--cover.bkh--pic .bkh__words { color: #fff; }
.bkh--compact.bkh--cover { min-height: clamp(300px, 44vh, 420px); }
.bkh__words { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.bkh--arch .bkh__words, .bkh--plain .bkh__words { align-items: center; max-width: 680px; }
.bkh__eyebrow { margin: 0; font-size: .82rem; letter-spacing: .08em; text-transform: uppercase; opacity: .75; }
[dir="rtl"] .bkh__eyebrow { letter-spacing: 0; text-transform: none; font-size: .95rem; }
.bkh__title { margin: 0; font-size: clamp(2.1rem, 5.2vw, 4rem); line-height: 1.05; text-wrap: balance; }
.bkh--compact .bkh__title { font-size: clamp(1.8rem, 4vw, 3rem); }
.bkh__text { margin: 0; font-size: 1.08rem; line-height: 1.6; opacity: .85; max-width: 54ch; white-space: pre-line; }
.bkh__facts { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
.bkh--arch .bkh__facts, .bkh--plain .bkh__facts { justify-content: center; }
.bkh__facts li { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; font-size: .9rem; background: color-mix(in srgb, currentColor 7%, transparent); }
.bkh__dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; opacity: .45; }
.bkh__fact--open .bkh__dot { background: #2f9e62; opacity: 1; }
.bkh__fact--next .bkh__dot { background: var(--q-secondary); opacity: 1; }
.bkh__btns { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 6px; }
.bkh--arch .bkh__btns, .bkh--plain .bkh__btns { justify-content: center; }
.bkh__btn { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 26px; border-radius: 999px; font-weight: 600; text-decoration: none; transition: transform .15s ease; }
.bkh__btn:active { transform: scale(.98); }
.bkh__btn--main { background: var(--q-secondary); color: var(--q-on-secondary, #fff); }
.bkh__btn--alt { border: 1.5px solid currentColor; color: inherit; }
.bkh__btn:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.bkh__pic { position: relative; width: 100%; aspect-ratio: 4 / 3.4; border-radius: 24px; overflow: hidden; background: var(--bkh-tone); display: grid; place-items: center; }
.bkh--compact .bkh__pic { aspect-ratio: 16 / 10; }
.bkh--arch:not(.bkh--pic) .bkh__pic { width: min(300px, 60%); }
/* No photo yet: a calm colour area (owner decision 5), never a heavy block of the accent. */
.bkh:not(.bkh--pic) .bkh__pic { background: linear-gradient(160deg, color-mix(in srgb, var(--bkh-tone) 30%, var(--q-primary, #fff)), color-mix(in srgb, var(--bkh-tone) 12%, var(--q-primary, #fff))); }
.bkh__pic img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.bkh__hint { font-size: .9rem; opacity: .6; border: 1.5px dashed currentColor; padding: 8px 14px; border-radius: 999px; }
@media (max-width: 767px) {
  .bkh--split { grid-template-columns: minmax(0, 1fr); }
  /* Words first on phones: the booking comes sooner. */
  .bkh--split .bkh__pic { aspect-ratio: 16 / 10; }
  .bkh__btn { flex: 1 1 auto; }
  .bkh--cover { min-height: 440px; padding: 22px; border-radius: 18px; }
  /* A smaller arch on phones: the name and the Book button stay on the first screen. */
  .bkh--arch .bkh__pic { width: min(230px, 62%); }
  .bkh--arch:not(.bkh--pic) .bkh__pic { width: min(170px, 46%); }
}
</style>
