<template>
  <!-- A cart line a deal touched (Qwoo_Deals): "Gift" for a line the deal added, and the deals' labels. -->
  <div v-if="info" class="deal-note">
    <span v-if="info.gift" class="deal-note__gift">{{ t('Gift') }}</span>
    <span v-for="label in info.labels" :key="label" class="deal-note__label">{{ t('Deal: {label}', { label }) }}</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { lineDeal } from 'src/utils/deals.js'
import { t } from 'src/i18n/index.js'

const props = defineProps({ item: { type: Object, required: true } })
const info = computed(() => lineDeal(props.item))
</script>

<style scoped>
.deal-note { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin: 2px 0; font-size: 12.5px; line-height: 1.4; }
.deal-note__gift {
  padding: 1px 8px; border-radius: 999px; font-weight: 600;
  background: color-mix(in srgb, var(--q-secondary) 14%, transparent);
}
.deal-note__label { opacity: .8; }
</style>
