<template>
  <dl v-if="lines.length" ref="root" class="pf-line">
    <div v-for="(l, i) in lines" :key="l.id || l.label">
      <dt>{{ l.label }}</dt>
      <dd :id="ddId(i)" :class="{ 'is-open': open[i] }">{{ l.value }}<span v-if="Number(l.price) > 0" class="pf-line__plus"> (+{{ money(l.price) }})</span></dd>
      <button
        v-if="long[i]"
        type="button"
        class="pf-line__more"
        :aria-expanded="open[i] ? 'true' : 'false'"
        :aria-controls="ddId(i)"
        @click.stop.prevent="open[i] = !open[i]"
      >{{ open[i] ? t('Less') : t('More') }}</button>
    </div>
  </dl>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { t } from 'src/i18n/index.js'
import { formatStoreAmount } from 'src/utils/formatters.js'

/**
 * A cart line's answers to the product's questions (Qwoo_Product_Fields): the local line's
 * fields.lines, or the store's extensions.qwoo_fields. To change them: remove the line and add again.
 * A long answer (a box of many flavours, a long greeting) shows 3 lines and a More / Less button
 * (owner, 2026-12-18: the shopper couldn't see every flavour in the cart).
 */
const props = defineProps({ item: { type: Object, required: true } })
const lines = computed(() => props.item.fields?.lines || props.item.extensions?.qwoo_fields?.answers || [])
const money = (minor) => formatStoreAmount(props.item.prices || {}, minor)

const root = ref(null)
const open = reactive({})
const long = reactive({})
const uid = Math.random().toString(36).slice(2, 8)
const ddId = (i) => `pf-${uid}-${i}`

// Measured in the browser only (the server can't), so the button never takes part in hydration.
function measure() {
  const dds = root.value?.querySelectorAll('dd') || []
  dds.forEach((dd, i) => {
    if (open[i]) return
    long[i] = dd.scrollHeight > dd.clientHeight + 1
  })
}
let ro = null
onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    ro = new ResizeObserver(() => measure())
    ro.observe(root.value)
  }
})
onBeforeUnmount(() => ro?.disconnect())
watch(lines, () => nextTick(measure))
</script>

<style scoped>
.pf-line { display: grid; gap: 2px; margin: 4px 0; font-size: 13px; }
.pf-line > div { display: flex; flex-direction: column; align-items: flex-start; gap: 0; min-width: 0; }
.pf-line dt { opacity: .65; overflow-wrap: anywhere; }
.pf-line dt::after { content: ':'; }
.pf-line dd { margin: 0; min-width: 0; max-width: 100%; overflow-wrap: anywhere; white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.pf-line dd.is-open { display: block; -webkit-line-clamp: unset; overflow: visible; }
.pf-line__plus { opacity: .75; }
.pf-line__more { margin: 2px 0 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; font-weight: 600; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
</style>
