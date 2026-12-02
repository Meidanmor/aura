<template>
  <dl v-if="lines.length" class="pf-line">
    <div v-for="l in lines" :key="l.id || l.label">
      <dt>{{ l.label }}</dt>
      <dd>{{ l.value }}<span v-if="Number(l.price) > 0" class="pf-line__plus"> (+{{ money(l.price) }})</span></dd>
    </div>
  </dl>
</template>

<script setup>
import { computed } from 'vue'
import { formatStoreAmount } from 'src/utils/formatters.js'

/**
 * A cart line's answers to the product's questions (Qwoo_Product_Fields): the local line's
 * fields.lines, or the store's extensions.qwoo_fields. To change them: remove the line and add again.
 */
const props = defineProps({ item: { type: Object, required: true } })
const lines = computed(() => props.item.fields?.lines || props.item.extensions?.qwoo_fields?.answers || [])
const money = (minor) => formatStoreAmount(props.item.prices || {}, minor)
</script>

<style scoped>
.pf-line { display: grid; gap: 2px; margin: 4px 0; font-size: 13px; }
.pf-line > div { display: flex; gap: 6px; min-width: 0; }
.pf-line dt { opacity: .65; flex: none; max-width: 45%; overflow-wrap: anywhere; }
.pf-line dt::after { content: ':'; }
.pf-line dd { margin: 0; min-width: 0; overflow-wrap: anywhere; white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.pf-line__plus { opacity: .75; }
</style>
