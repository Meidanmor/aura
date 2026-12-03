<template>
  <div class="bks" :style="vars">
    <h2 v-if="d.title" class="bks__title" :class="titleText.class" :style="titleText.style">{{ d.title }}</h2>
    <div v-if="groups.length > 1 && d.show_groups !== false" class="bks__groups" role="group" :aria-label="t('Groups')">
      <button type="button" class="bks__chip" :aria-pressed="!group" @click="group = ''">{{ t('All') }}</button>
      <button v-for="g in groups" :key="g" type="button" class="bks__chip" :aria-pressed="group === g" @click="group = g">{{ g }}</button>
    </div>
    <div class="bks__list" :class="{ 'bks__list--one': String(d.columns) === '1' }">
      <template v-if="list">
        <article v-for="s in shown" :key="s.id" class="bks__card">
          <div v-if="d.show_pictures !== false" class="bks__pic" aria-hidden="true" />
          <div class="bks__body">
            <h3 class="bks__name">{{ s.name }}</h3>
            <p v-if="s.description && d.show_description !== false" class="bks__desc" :class="bodyText.class" :style="bodyText.style">{{ s.description }}</p>
            <div class="bks__meta">
              <span v-if="s.price > 0" class="bks__price">{{ money(s.price) }}</span>
              <span v-if="s.duration && d.show_length !== false" class="bks__len">{{ t('{n} min', { n: s.duration }) }}</span>
              <span v-if="s.pay === 'deposit' && s.due_now > 0 && d.show_deposit !== false" class="bks__badge">{{ t('Deposit {amount}', { amount: money(s.due_now) }) }}</span>
              <button type="button" class="bks__pick" @click="goBook(s.id)">{{ d.button_text || t('Book') }}<span class="sr-only"> {{ s.name }}</span></button>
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
import { computed, ref } from 'vue'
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
.bks__title { margin: 0; font-size: clamp(1.5rem, 3vw, 2.2rem); line-height: 1.15; }
.bks__groups { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 2px; }
.bks__chip { flex: none; min-height: 40px; padding: 0 16px; border-radius: 999px; border: 1px solid color-mix(in srgb, currentColor 22%, transparent); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.bks__chip[aria-pressed="true"] { background: var(--q-secondary); color: var(--q-on-secondary, #fff); border-color: transparent; }
.bks__list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.bks__list--one { grid-template-columns: minmax(0, 1fr); }
.bks__card { display: flex; gap: 14px; padding: 14px; border-radius: 18px; background: var(--bks-card, color-mix(in srgb, currentColor 4%, transparent)); border: 1px solid color-mix(in srgb, currentColor 10%, transparent); min-width: 0; }
.bks__pic { flex: none; width: 84px; border-radius: 12px; background: var(--bks-tone); }
.bks__body { display: flex; flex-direction: column; gap: 6px; min-width: 0; flex: 1; }
.bks__name { margin: 0; font-size: 1.08rem; line-height: 1.3; }
.bks__desc { margin: 0; font-size: .93rem; line-height: 1.5; opacity: .78; }
.bks__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: auto; padding-top: 4px; }
.bks__price { font-weight: 700; }
.bks__len { font-size: .9rem; opacity: .7; }
.bks__badge { font-size: .8rem; padding: 2px 9px; border-radius: 999px; background: color-mix(in srgb, var(--q-secondary) 14%, transparent); }
.bks__pick { margin-inline-start: auto; min-height: 40px; padding: 0 18px; border-radius: 999px; border: 0; background: var(--q-secondary); color: var(--q-on-secondary, #fff); font: inherit; font-weight: 600; cursor: pointer; }
.bks__pick:focus-visible, .bks__chip:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.bks__card--wait { min-height: 112px; }
.bks__line { display: block; height: 14px; width: 70%; border-radius: 7px; background: color-mix(in srgb, currentColor 8%, transparent); }
.bks__line--short { width: 40%; }
.bks .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 767px) {
  .bks__list { grid-template-columns: minmax(0, 1fr); }
  .bks__pic { width: 64px; }
}
</style>
