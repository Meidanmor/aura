<template>
  <div class="bkx" :class="{ 'bkx--card': d.card !== false }" :style="vars">
    <h2 class="bkx__title" :class="titleText.class" :style="titleText.style">{{ d.title || t('Opening hours') }}</h2>
    <table v-if="rows.length" class="bkhr" :class="bodyText.class" :style="bodyText.style">
      <tbody>
        <tr v-for="r in rows" :key="r.day" :class="{ 'is-today': r.today && d.show_today !== false }">
          <th scope="row">{{ r.name }}<span v-if="r.today && d.show_today !== false" class="bkhr__today">{{ t('Today') }}</span></th>
          <td><bdi dir="ltr">{{ r.text }}</bdi></td>
        </tr>
      </tbody>
    </table>
    <div v-else class="bkx__wait" aria-hidden="true"><span v-for="n in 5" :key="n" /></div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n, currentLocale } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useBkPage, dayName, hm } from './useBkPage.js'

/** Opening Hours (bk_hours): the week from Calendar → Hours, today marked. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const d = computed(() => props.data.data || {})
const page = useBkPage()
const rows = computed(() => {
  const i = page.info.value
  if (!i || !i.week) return []
  const loc = currentLocale()
  const start = Number(i.week_start) || 0
  return Array.from({ length: 7 }, (_, k) => {
    const day = (start + k) % 7
    const ranges = i.week[day] || []
    return { day, name: dayName(day, loc), today: day === i.today, text: ranges.length ? ranges.map((r) => `${hm(r[0])}–${hm(r[1])}`).join(', ') : t('Closed') }
  })
})
const vars = computed(() => {
  const bg = d.value.card !== false ? resolveGlobalColor(d.value.card_bg || '') : ''
  return bg ? { '--bkx-bg': bg } : {}
})
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))
</script>

<style>
/* Shared by the hours, location and policy blocks. */
.bkx { width: 100%; display: flex; flex-direction: column; gap: 12px; }
.bkx--card { padding: 16px; border-radius: 20px; background: var(--bkx-bg, color-mix(in srgb, currentColor 4%, transparent)); border: 1px solid color-mix(in srgb, currentColor 10%, transparent); }
.bkx__title { margin: 0; font-size: calc(1.15rem * var(--bk-hs, 1)); line-height: 1.25; }
.bkx__wait { display: grid; gap: 10px; }
.bkx__wait span { height: 14px; border-radius: 7px; background: color-mix(in srgb, currentColor 8%, transparent); }
.bkhr { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.bkhr { font-size: .92rem; }
.bkhr th, .bkhr td { padding: 5px 0; text-align: start; font-weight: 400; border-bottom: 1px solid color-mix(in srgb, currentColor 8%, transparent); }
.bkhr td { text-align: end; }
.bkhr tr:last-child th, .bkhr tr:last-child td { border-bottom: 0; }
.bkhr tr.is-today th, .bkhr tr.is-today td { font-weight: 700; }
.bkhr__today { margin-inline-start: 6px; font-size: .8rem; font-weight: 600; color: color-mix(in srgb, #2f9e62 78%, currentColor); }
.bkhr__today::before { content: "· "; }
.bkhr td { opacity: .72; }
.bkhr tr.is-today td { opacity: 1; }
</style>
