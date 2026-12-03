<template>
  <div class="bks" :style="vars">
    <h2 v-if="d.title" class="bks__title" :class="titleText.class" :style="titleText.style">{{ d.title }}</h2>
    <div v-if="groups.length > 1 && d.show_groups !== false" class="bks__groups" role="group" :aria-label="t('Groups')">
      <button type="button" class="bks__chip" :aria-pressed="!group" @click="group = ''">{{ t('All') }}</button>
      <button v-for="g in groups" :key="g" type="button" class="bks__chip" :aria-pressed="group === g" @click="group = g">{{ g }}</button>
    </div>
    <div class="bks__list" :class="{ 'bks__list--one': String(d.columns) === '1' }">
      <template v-if="list">
        <article v-for="(s, i) in shown" :key="s.id" class="bks__card" :class="{ 'bks__card--on': picked === s.id }">
          <div v-if="d.show_pictures !== false" class="bks__pic" :style="{ '--bks-mix': 30 + ((i * 17) % 34) + '%', '--bks-at': 20 + ((i * 29) % 60) + '%' }" aria-hidden="true" />
          <div class="bks__body">
            <h3 class="bks__name">{{ s.name }}</h3>
            <p v-if="s.description && d.show_description !== false" class="bks__desc" :class="bodyText.class" :style="bodyText.style">{{ s.description }}</p>
            <div class="bks__meta">
              <span v-if="s.price > 0" class="bks__price">{{ money(s.price) }}</span>
              <span v-else-if="s.price === 0" class="bks__price">{{ t('Free') }}</span>
              <span v-if="s.duration && d.show_length !== false" class="bks__len"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 7.5V12l3 2" /></svg>{{ t('{n} min', { n: s.duration }) }}</span>
              <span v-if="s.pay === 'deposit' && s.due_now > 0 && d.show_deposit !== false" class="bks__badge">{{ t('Deposit {amount}', { amount: money(s.due_now) }) }}</span>
              <button type="button" class="bks__pick" :aria-pressed="picked === s.id" :aria-label="(d.button_text || t('Book')) + ': ' + s.name" @click="pick(s.id)">
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path :d="picked === s.id ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 5v14M5 12h14'" /></svg>
              </button>
            </div>
          </div>
        </article>
      </template>
      <!-- Before the list comes (and on the server): quiet placeholders of the same height. -->
      <template v-else>
        <div v-for="n in 2" :key="n" class="bks__card bks__card--wait" aria-hidden="true"><div class="bks__body"><span class="bks__line" /><span class="bks__line bks__line--short" /></div></div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n, currentLocale } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { moneyText } from 'src/composables/useBooking.js'
import { useBkPage, goBook } from './useBkPage.js'

/** Services And Prices (bk_services): the business's services as cards; Book picks one in the booking form. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const page = useBkPage()
const group = ref('')
// The service chosen in the booking form (it tells the page: openly:service-chosen), marked on its card.
const picked = ref(0)
const pick = (id) => { picked.value = id; goBook(id) }
const onChosen = (e) => { picked.value = Number(e?.detail?.id) || 0 }
onMounted(() => window.addEventListener('openly:service-chosen', onChosen))
onBeforeUnmount(() => { if (typeof window !== 'undefined') window.removeEventListener('openly:service-chosen', onChosen) })
const list = computed(() => (page.services.value ? page.services.value.services.filter((s) => !s.hidden) : null))
const groups = computed(() => [...new Set((list.value || []).map((s) => s.category).filter(Boolean))])
const shown = computed(() => (list.value || []).filter((s) => !group.value || s.category === group.value))
const money = (n) => moneyText(n, page.services.value?.currency, currentLocale())
const vars = computed(() => {
  const v = { '--bks-tone': resolveGlobalColor(d.value.tone || 'global:accent') || 'var(--q-accent)' }
  const bg = resolveGlobalColor(d.value.card_bg || '')
  if (bg) v['--bks-card'] = bg
  return v
})
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))
</script>

<style>
.bks { width: 100%; display: flex; flex-direction: column; gap: 16px; }
.bks__title { margin: 0; font-size: calc(clamp(1.75rem, 3.4vw, 2.35rem) * var(--bk-hs, 1)); line-height: 1.05; }
.bks__groups { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
.bks__chip { flex: none; min-height: 38px; padding: 0 15px; border-radius: 999px; border: 1px solid color-mix(in srgb, currentColor 14%, transparent); background: var(--bks-card, transparent); color: inherit; font: inherit; font-size: .9rem; opacity: .85; cursor: pointer; }
.bks__chip[aria-pressed="true"] { background: var(--q-text, currentColor); color: var(--q-primary, #fff); border-color: transparent; opacity: 1; }
.bks__list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.bks__list--one { grid-template-columns: minmax(0, 1fr); }
.bks__card { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 14px; padding: 10px; border-radius: 20px; background: var(--bks-card, color-mix(in srgb, currentColor 4%, transparent)); border: 1px solid color-mix(in srgb, currentColor 11%, transparent); min-width: 0; transition: border-color .15s ease, box-shadow .15s ease; }
.bks__card:not(:has(.bks__pic)) { grid-template-columns: minmax(0, 1fr); padding: 14px 16px; }
.bks__card--on { border-color: var(--q-secondary); box-shadow: 0 0 0 1px var(--q-secondary); }
.bks__pic { min-height: 100px; border-radius: 14px; background:
  radial-gradient(80% 70% at var(--bks-at, 30%) 30%, color-mix(in srgb, var(--q-primary, #fff) 60%, transparent), transparent 62%),
  linear-gradient(200deg, color-mix(in srgb, var(--bks-tone) var(--bks-mix, 40%), var(--q-primary, #fff)), color-mix(in srgb, var(--q-secondary) 34%, var(--bks-tone))); }
.bks__body { display: flex; flex-direction: column; gap: 3px; min-width: 0; padding: 2px 0; }
.bks__name { margin: 0; font-family: var(--qf-headings, inherit); font-size: calc(1.2rem * var(--bk-hs, 1)); line-height: 1.1; }
.bks__desc { margin: 0; font-size: .88rem; line-height: 1.45; opacity: .75; }
.bks__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-top: auto; padding-top: 8px; font-size: .88rem; }
.bks__price { font-weight: 700; font-size: 1rem; }
.bks__len { display: inline-flex; align-items: center; gap: 4px; opacity: .72; }
.bks__len svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.8; }
.bks__badge { font-size: .76rem; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: var(--q-accent, color-mix(in srgb, currentColor 8%, transparent)); }
.bks__pick { margin-inline-start: auto; flex: none; width: 38px; height: 38px; border-radius: 50%; border: 1.5px solid color-mix(in srgb, currentColor 30%, transparent); background: transparent; color: inherit; display: grid; place-items: center; cursor: pointer; padding: 0; }
.bks__pick svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.bks__pick[aria-pressed="true"] { background: var(--q-secondary); border-color: var(--q-secondary); color: var(--q-on-secondary, #fff); }
.bks__pick:hover { border-color: var(--q-secondary); }
.bks__pick:focus-visible, .bks__chip:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.bks__card--wait { min-height: 112px; display: flex; }
.bks__line { display: block; height: 14px; width: 70%; border-radius: 7px; background: color-mix(in srgb, currentColor 8%, transparent); }
.bks__line--short { width: 40%; }
.bks .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 767px) {
  .bks__list { grid-template-columns: minmax(0, 1fr); }
}
</style>
