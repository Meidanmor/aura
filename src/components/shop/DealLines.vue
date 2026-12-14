<template>
  <!-- A row per applied deal (Qwoo_Deals): its label and what it took off, never a code. -->
  <div v-for="row in rows" :key="row.key" class="deal-row">
    <span class="deal-row__label">{{ row.label }}</span>
    <span class="deal-row__amount" :dir="row.shipping ? undefined : 'ltr'">{{ row.amount }}</span>
  </div>
</template>

<script setup>
/** rows: useCartSummary's dealRows ({ key, label, amount, shipping }). */
defineProps({ rows: { type: Array, default: () => [] } })
</script>

<style scoped>
.deal-row { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.deal-row__amount { flex: none; font-variant-numeric: tabular-nums; }
</style>
