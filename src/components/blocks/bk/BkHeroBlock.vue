<template>
  <div class="bkh" :class="[`bkh--${layout}`, `bkh--${d.size || 'tall'}`, { 'bkh--pic': !!pic }]" :style="vars">
    <div v-if="layout !== 'plain'" class="bkh__pic" aria-hidden="true">
      <img v-if="pic" :src="pic" :alt="d.image?.alt || ''" fetchpriority="high">
      <span v-else-if="page.editor.value" class="bkh__hint">{{ t('Your photo here') }}</span>
    </div>
    <div class="bkh__words">
      <p v-if="d.eyebrow" class="bkh__eyebrow">
        <svg v-if="layout === 'split'" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" /></svg>{{ d.eyebrow }}
      </p>
      <h1 class="bkh__title" :class="titleText.class" :style="titleText.style">{{ d.title || page.name.value }}</h1>
      <p v-if="d.text" class="bkh__text" :class="bodyText.class" :style="bodyText.style">{{ d.text }}</p>
      <p v-if="next && layout !== 'split'" class="bkh__next"><span class="bkh__dot" aria-hidden="true" />{{ next }}</p>
      <ul v-if="facts.length" class="bkh__facts">
        <li v-for="f in facts" :key="f.key" :class="`bkh__fact--${f.key}`"><span class="bkh__dot" aria-hidden="true" />{{ f.text }}</li>
      </ul>
      <div class="bkh__btns">
        <a class="bkh__btn bkh__btn--main" href="#book" @click.prevent="goBook()">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" /></svg>{{ d.button_text || t('Book now') }}
        </a>
        <a v-if="second" class="bkh__btn bkh__btn--alt" :href="second.href" :target="second.blank ? '_blank' : undefined" :rel="second.blank ? 'noopener noreferrer' : undefined">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path :d="second.icon" /></svg>{{ second.text }}
        </a>
      </div>
    </div>
    <!-- Words beside the picture: the next free time sits on the picture's corner (prototype bookings-proto-v2). -->
    <p v-if="next && layout === 'split'" class="bkh__float">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 7.5V12l3 2" /></svg>
      <span><small>{{ t('The next free time') }}</small><b>{{ nextWhen }}</b></span>
    </p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n, currentLocale } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { imageUrl } from 'src/utils/inline-svg.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useBkPage, goBook, waOf, telOf, whenText, dayName } from './useBkPage.js'

/**
 * Booking page opening (bk_hero): name, a few words, open now / the next free time, Book + WhatsApp or Call.
 * Looks (prototype bookings-proto-v2): arch (warm: an arch picture, words centred on phones, beside it on
 * computers), split (calm: words, then the picture with the next free time on its corner), cover (bold: the
 * whole width, a dark picture area with the name very large over it), plain (words only).
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const layout = computed(() => (['split', 'arch', 'cover', 'plain'].includes(d.value.layout) ? d.value.layout : 'split'))
const page = useBkPage()
const pic = computed(() => imageUrl(d.value.image))
const vars = computed(() => ({ '--bkh-tone': resolveGlobalColor(d.value.tone || 'global:accent') || 'var(--q-accent)' }))
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))

const nextWhen = computed(() => {
  const n = page.info.value?.next
  if (d.value.show_next === false || !n) return ''
  return whenText(t, currentLocale(), n.date, n.time, n.in_days)
})
const next = computed(() => (nextWhen.value ? t('Next free time: {when}', { when: nextWhen.value }) : ''))
const facts = computed(() => {
  const i = page.info.value
  if (!i || d.value.show_open === false) return []
  const loc = currentLocale()
  if (i.open_now) return [{ key: 'open', text: i.closes ? t('Open now · until {time}', { time: i.closes }) : t('Open now') }]
  if (i.opens) return [{ key: 'closed', text: i.opens.in_days === 0 ? t('Opens today at {time}', { time: i.opens.time }) : i.opens.in_days === 1 ? t('Opens tomorrow at {time}', { time: i.opens.time }) : t('Opens {day} at {time}', { day: dayName(i.opens.day, loc), time: i.opens.time }) }]
  return []
})
const WA = 'M4 20l1.3-4A8 8 0 1 1 8.4 19L4 20zM9 9.5c.3 2 2.2 4.2 4.6 4.8l1-1.2 1.8.8c-.3 1.1-1.2 1.6-2.2 1.5-3.3-.4-6-3.2-6.3-6.4 0-1 .5-1.8 1.5-2.1l.8 1.8z'
const PHONE = 'M5 4h3.5l2 5-2.4 1.5a11 11 0 0 0 5.4 5.4L15 13.5l5 2V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z'
// WhatsApp only with a number, Call only with a phone (owner decision 6).
const second = computed(() => {
  const c = page.contact.value
  if (d.value.second === 'none') return null
  if ((d.value.second || 'whatsapp') === 'whatsapp') {
    const wa = waOf(c.whatsapp)
    return wa ? { href: `https://wa.me/${wa}`, text: d.value.second_text || 'WhatsApp', blank: true, icon: WA } : null
  }
  const tel = telOf(c.phone)
  return tel ? { href: tel, text: d.value.second_text || t('Call'), icon: PHONE } : null
})
</script>

<style>
.bkh { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; align-items: center; position: relative; }
.bkh__words { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; min-width: 0; }
.bkh__eyebrow { margin: 0; display: inline-flex; align-items: center; gap: 6px; font-size: .9rem; font-weight: 600; letter-spacing: .02em; opacity: .8; }
.bkh__eyebrow svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.8; }
.bkh__title { margin: 0; font-size: clamp(2.4rem, 6vw, 3.6rem); line-height: 1.02; text-wrap: balance; }
.bkh__text { margin: 0; font-size: 1.05rem; line-height: 1.6; opacity: .82; max-width: 40ch; white-space: pre-line; }
.bkh__next { margin: 0; display: inline-flex; align-items: center; gap: 8px; padding: 6px 13px; border-radius: 999px; font-size: .88rem; font-weight: 600; background: var(--q-accent, color-mix(in srgb, currentColor 8%, transparent)); }
.bkh__facts { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: .9rem; }
.bkh__facts li { display: inline-flex; align-items: center; gap: 7px; }
.bkh__dot { width: 8px; height: 8px; border-radius: 50%; background: #2f9e62; flex: none; }
.bkh__fact--open { color: color-mix(in srgb, #2f9e62 78%, currentColor); font-weight: 600; }
.bkh__fact--closed { opacity: .8; }
.bkh__fact--closed .bkh__dot { background: currentColor; opacity: .5; }
.bkh__btns { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 6px; width: 100%; }
.bkh__btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 52px; padding: 0 24px; border-radius: 999px; font-weight: 600; font-size: 1rem; text-decoration: none; transition: transform .15s ease; }
.bkh__btn svg { width: 19px; height: 19px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.bkh__btn:active { transform: scale(.98); }
.bkh__btn--main { background: var(--q-secondary); color: var(--q-on-secondary, #fff); }
.bkh__btn--alt { box-shadow: inset 0 0 0 1.5px color-mix(in srgb, currentColor 35%, transparent); color: inherit; }
.bkh__btn:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.bkh__pic { position: relative; width: 100%; height: 250px; border-radius: 22px; overflow: hidden; background: var(--bkh-tone); display: grid; place-items: center; isolation: isolate; }
/* No photo yet: a calm colour area (owner decision 11), a soft light of the page's tone, never "your photo" for visitors. */
.bkh:not(.bkh--pic) .bkh__pic { background:
  radial-gradient(110% 80% at 72% 18%, color-mix(in srgb, var(--q-primary, #fff) 55%, transparent) 0%, transparent 55%),
  radial-gradient(90% 80% at 18% 92%, color-mix(in srgb, var(--q-secondary) 28%, transparent) 0%, transparent 62%),
  linear-gradient(160deg, color-mix(in srgb, var(--bkh-tone) 30%, var(--q-primary, #fff)), color-mix(in srgb, var(--bkh-tone) 58%, var(--q-primary, #fff))); }
.bkh__pic img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.bkh__hint { font-size: .9rem; opacity: .7; border: 1.5px dashed currentColor; padding: 8px 14px; border-radius: 999px; }

/* arch (warm) */
.bkh--arch { justify-items: center; text-align: center; padding-top: 34px; }
.bkh--arch .bkh__pic { height: 270px; border-radius: 190px 190px 26px 26px; }
.bkh--arch.bkh--compact .bkh__pic { height: 210px; }
.bkh--arch .bkh__words { align-items: center; max-width: 680px; }
.bkh--arch .bkh__eyebrow { order: 1; letter-spacing: .14em; font-weight: 500; opacity: .7; }
[dir="rtl"] .bkh--arch .bkh__eyebrow { letter-spacing: .06em; }
.bkh--arch .bkh__title { order: 0; font-size: clamp(3rem, 8vw, 5.25rem); line-height: 1; }
.bkh--arch .bkh__text, .bkh--arch .bkh__next, .bkh--arch .bkh__facts, .bkh--arch .bkh__btns { order: 2; }
.bkh--arch .bkh__facts, .bkh--arch .bkh__btns { justify-content: center; }
.bkh--arch .bkh__btns { flex-direction: column; max-width: 360px; }
.bkh--arch .bkh__btn { width: 100%; }

/* split (calm) */
.bkh--split { padding-top: 34px; }
.bkh--split .bkh__eyebrow { padding: 4px 11px; border-radius: 999px; background: var(--q-accent, color-mix(in srgb, currentColor 8%, transparent)); color: var(--q-secondary); opacity: 1; }
.bkh--split .bkh__title { font-size: clamp(2.5rem, 6vw, 3.65rem); }
.bkh--split .bkh__btn { flex: 1 1 0; padding: 0 16px; border-radius: 14px; }
.bkh--split .bkh__pic { order: 2; }
.bkh--split .bkh__words { order: 1; }
.bkh__float { order: 3; position: absolute; z-index: 3; bottom: -18px; inset-inline-end: 14px; margin: 0; display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 14px; background: var(--q-primary, #fff); color: var(--q-text, inherit); box-shadow: 0 14px 30px -14px rgb(0 0 0 / .45); font-size: .82rem; }
.bkh__float svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; }
.bkh__float small { display: block; opacity: .7; }
.bkh__float b { display: block; font-size: .95rem; }

/* cover (bold): the whole width, the name very large */
.bkh--cover { min-height: 600px; align-items: end; padding: 0 20px 26px; border-radius: 0; overflow: hidden; }
.bkh--cover.bkh--compact { min-height: 480px; }
.bkh--cover .bkh__pic { position: absolute; inset: 0; height: auto; border-radius: 0; z-index: 0; }
.bkh--cover .bkh__pic::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to top, var(--q-primary, #000) 8%, color-mix(in srgb, var(--q-primary, #000) 20%, transparent) 60%, color-mix(in srgb, var(--q-primary, #000) 50%, transparent)); }
.bkh--cover:not(.bkh--pic) .bkh__pic { background:
  radial-gradient(60% 50% at 70% 30%, color-mix(in srgb, var(--q-secondary) 22%, transparent), transparent 60%),
  radial-gradient(70% 70% at 25% 75%, color-mix(in srgb, var(--q-primary, #0b0b0d) 80%, #fff 14%), transparent 70%),
  linear-gradient(180deg, color-mix(in srgb, var(--q-primary, #0b0b0d) 88%, #fff 12%), var(--q-primary, #0b0b0d)); }
.bkh--cover .bkh__words { position: relative; z-index: 2; width: 100%; max-width: 1200px; margin: 0 auto; }
.bkh--cover .bkh__eyebrow { color: var(--q-secondary); opacity: 1; letter-spacing: .12em; font-size: .82rem; }
[dir="rtl"] .bkh--cover .bkh__eyebrow { letter-spacing: .04em; }
.bkh--cover .bkh__title { font-size: clamp(5.5rem, 26vw, 11.9rem); line-height: .82; margin: 4px 0 6px; }
.bkh--cover .bkh__btn { flex: 1 1 0; border-radius: 8px; }
.bkh--cover .bkh__next { background: color-mix(in srgb, currentColor 12%, transparent); }

/* plain */
.bkh--plain { justify-items: center; text-align: center; }
.bkh--plain .bkh__words { align-items: center; max-width: 680px; }
.bkh--plain .bkh__facts, .bkh--plain .bkh__btns { justify-content: center; }

@media (min-width: 1000px) {
  .bkh { gap: 56px; }
  .bkh--arch { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); justify-items: stretch; text-align: start; padding-top: 30px; }
  .bkh--arch .bkh__pic { grid-column: 2; grid-row: 1; height: 520px; }
  .bkh--arch.bkh--compact .bkh__pic { height: 400px; }
  .bkh--arch .bkh__words { grid-column: 1; grid-row: 1; align-items: flex-start; }
  .bkh--arch .bkh__facts, .bkh--arch .bkh__btns { justify-content: flex-start; }
  .bkh--arch .bkh__btns { flex-direction: row; max-width: none; }
  .bkh--arch .bkh__btn { width: auto; }
  .bkh--split { grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); padding-top: 24px; }
  .bkh--split .bkh__words { grid-column: 1; grid-row: 1; }
  .bkh--split .bkh__pic { grid-column: 2; grid-row: 1; height: 440px; }
  .bkh--split.bkh--compact .bkh__pic { height: 340px; }
  .bkh--split .bkh__btn { flex: none; padding: 0 24px; }
  .bkh__float { inset-inline-end: 24px; bottom: -14px; }
  .bkh--cover { min-height: 620px; padding: 0 40px 40px; }
  .bkh--cover.bkh--compact { min-height: 520px; }
  .bkh--cover .bkh__btn { flex: none; min-width: 200px; }
}
</style>
