<template>
  <p v-if="plan" class="sub-line">
    <span>{{ line }}</span>
    <span v-if="plan.next_text" class="sub-line__next">{{ Number(plan.trial_days) > 0 ? t('First charge on {date}', { date: plan.next_text }) : t('Next charge on {date}', { date: plan.next_text }) }}</span>
  </p>
</template>

<script setup>
import { computed } from 'vue'
import { t } from 'src/i18n/index.js'
import { planLine } from 'src/utils/subscription.js'

/**
 * A cart line sold as a subscription (Qwoo_Subscriptions): "₪99 every month. Cancel any time." and the date of
 * the next (or, after a free trial, the first) charge. The line's own total is what is paid today.
 */
const props = defineProps({ item: { type: Object, required: true } })
const plan = computed(() => props.item.sub || (props.item.extensions?.qwoo_sub?.every ? props.item.extensions.qwoo_sub : null))
const line = computed(() => planLine(plan.value, props.item.prices || {}, plan.value?.price))
</script>

<style scoped>
.sub-line { display: grid; gap: 2px; margin: 4px 0; font-size: 13px; }
.sub-line__next { opacity: .7; }
</style>
