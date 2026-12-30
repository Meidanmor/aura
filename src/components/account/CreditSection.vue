<template>
  <div class="my-credit">
    <div v-if="!ready || cr.state.loading" class="my-credit__loading"><q-spinner size="24px" /></div>
    <p v-else-if="cr.state.failed" class="text-negative">{{ t('Something went wrong. Please try again.') }}</p>
    <template v-else>
      <div class="my-credit__card">
        <span class="my-credit__label">{{ t('Your credit') }}</span>
        <span class="my-credit__balance">{{ signed(cr.state.balance) }}</span>
        <span v-if="cr.state.next" class="my-credit__meta">{{ t('{amount} of it is valid until {date}', { amount: cr.state.next.amount, date: cr.state.next.date }) }}</span>
        <span v-if="cr.state.on" class="my-credit__meta">{{ t('You get credit back on every order once it\'s completed, and it\'s used at checkout.') }}</span>
      </div>
      <ul v-if="cr.state.history.length" class="my-credit__list">
        <li v-for="(e, i) in cr.state.history" :key="i">
          <span class="my-credit__date">{{ e.date }}</span>
          <span class="my-credit__what">{{ label(e) }}</span>
          <b>{{ signed(e.amount) }}</b>
        </li>
      </ul>
      <p v-else class="my-credit__meta">{{ t('No credit yet.') }}</p>
    </template>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { t } from 'src/i18n/index.js'
import { useMyCredit } from 'src/composables/useMyCredit.js'
import { signed } from 'src/utils/formatters.js'

/** My account → Credit: the balance, when part of it ends, and the history (cashback, used, added by the store). */
const cr = useMyCredit()
// Own mount flag: the list loads in the browser only (no server HTML to match).
const ready = ref(false)
onMounted(() => { ready.value = true })
const KIND = {
  earned: 'From order #{n}', used: 'Used on order #{n}', returned: 'Returned from order #{n}', refund: 'Refund of order #{n}',
  added: 'Added by the store', removed: 'Removed by the store', expired: 'Expired',
}
const label = (e) => t(KIND[e.type] || e.type, { n: e.order || '' })
</script>

<style scoped>
.my-credit { display: grid; gap: 16px; }
.my-credit__loading { display: flex; justify-content: center; padding: 16px; }
.my-credit__card { display: grid; gap: 4px; padding: 16px; border-radius: 12px; border: 1px solid currentColor; border-color: color-mix(in srgb, currentColor 18%, transparent); }
.my-credit__label, .my-credit__meta { opacity: .75; font-size: 14px; }
.my-credit__balance { font-size: 28px; font-weight: 700; justify-self: start; }
.my-credit__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.my-credit__list li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 12px; align-items: baseline; padding-top: 8px; border-top: 1px solid color-mix(in srgb, currentColor 14%, transparent); font-size: 14px; }
.my-credit__date { opacity: .7; white-space: nowrap; }
.my-credit__what { min-width: 0; }
</style>
