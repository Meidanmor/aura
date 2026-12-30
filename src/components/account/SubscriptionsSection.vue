<template>
  <div class="my-subs">
    <div v-if="!ready || subs.state.loading" class="my-subs__loading"><q-spinner size="24px" /></div>
    <p v-else-if="subs.state.failed" class="text-negative">{{ t('Something went wrong. Please try again.') }}</p>
    <p v-else-if="!subs.state.list.length" class="my-subs__meta">{{ t('No subscriptions yet.') }}</p>
    <ul v-else class="my-subs__list">
      <li v-for="s in subs.state.list" :key="s.id" class="my-subs__card">
        <div class="my-subs__head">
          <img v-if="s.image" :src="s.image" alt="" class="my-subs__img" loading="lazy" width="48" height="48">
          <b class="my-subs__name">{{ s.name }}</b>
          <span class="my-subs__status" :class="`is-${s.status}`">{{ t(STATUS[s.status] || s.status) }}</span>
        </div>
        <span>
          <span>{{ s.amount_text }}</span> {{ s.period_text }}
          <template v-if="s.next_text"> · {{ s.status === 'trial' ? t('First charge on {date}', { date: s.next_text }) : t('Next charge on {date}', { date: s.next_text }) }}</template>
        </span>
        <span v-if="s.payments_total" class="my-subs__meta">{{ t('{made} of {total} payments', { made: s.payments_made, total: s.payments_total }) }}</span>
        <span v-if="s.status === 'cancelled' && s.access && s.ends_text" class="my-subs__meta">{{ t('Open until {date}', { date: s.ends_text }) }}</span>
        <span v-if="s.due_amount" class="my-subs__due">{{ t('Waiting for a payment of {amount}', { amount: s.due_amount }) }}</span>
        <span v-if="s.card || s.method" class="my-subs__meta">{{ s.card || s.method }}</span>
        <div class="my-subs__actions">
          <a v-if="s.pay_url" :href="s.pay_url" class="my-subs__btn">{{ t('Pay now') }}</a>
          <template v-if="s.can_cancel && !['cancelled', 'ended'].includes(s.status)">
            <button v-if="asking !== s.id" type="button" class="my-subs__link" @click="asking = s.id">{{ t('Cancel subscription') }}</button>
            <span v-else class="my-subs__ask" role="group" :aria-label="t('Cancel subscription')">
              <span>{{ s.cancel_refund ? t('No more charges. The unused part is refunded and it closes now.') : s.next_text ? t('No more charges. It stays open until {date}.', { date: s.next_text }) : t('No more charges.') }}</span>
              <button type="button" class="my-subs__link" :disabled="busy" @click="doCancel(s)">{{ t('Yes, cancel') }}</button>
              <button type="button" class="my-subs__link" :disabled="busy" @click="asking = 0">{{ t('Keep it') }}</button>
            </span>
          </template>
          <span v-else-if="s.contact && !['cancelled', 'ended'].includes(s.status)" class="my-subs__meta" :title="t('Cancel subscription')">{{ t('To cancel, contact us at {email}.', { email: s.contact }) }}</span>
        </div>
        <p v-if="errors[s.id]" class="text-negative my-subs__meta" role="alert">{{ errors[s.id] }}</p>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { t } from 'src/i18n/index.js'
import { useMySubscriptions } from 'src/composables/useMySubscriptions.js'

/**
 * My account → Subscriptions: each subscription with its next charge, a Pay now button while a renewal waits for
 * payment (the /pay page, with the same card or another one), and Cancel (one press and a yes) when the product
 * lets shoppers cancel. Cancelling keeps what was paid for open until its end.
 */
const subs = useMySubscriptions()
// Own mount flag: the list loads in the browser only (no server HTML to match).
const ready = ref(false)
onMounted(() => { ready.value = true })
const STATUS = { trial: 'Free trial', active: 'Active', due: 'Waiting for payment', paused: 'Paused', cancelled: 'Cancelled', ended: 'Ended' }
const asking = ref(0)
const busy = ref(false)
const errors = reactive({})
async function doCancel(s) {
  busy.value = true
  errors[s.id] = ''
  try {
    await subs.cancel(s.id)
    asking.value = 0
  } catch (e) {
    errors[s.id] = e.message
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.my-subs { display: grid; gap: 16px; }
.my-subs__loading { display: flex; justify-content: center; padding: 16px; }
.my-subs__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.my-subs__card { display: grid; gap: 6px; padding: 16px; border-radius: 12px; border: 1px solid currentColor; border-color: color-mix(in srgb, currentColor 18%, transparent); }
.my-subs__head { display: flex; align-items: center; gap: 10px; min-width: 0; }
.my-subs__img { width: 48px; height: 48px; object-fit: cover; border-radius: 8px; flex: none; }
.my-subs__name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.my-subs__status { flex: none; font-size: 13px; padding: 2px 10px; border-radius: 99px; background: color-mix(in srgb, currentColor 10%, transparent); }
.my-subs__status.is-due, .my-subs__status.is-paused { background: color-mix(in srgb, var(--q-warning, #f2c037) 30%, transparent); }
.my-subs__meta { opacity: .75; font-size: 14px; }
.my-subs__due { font-weight: 600; }
.my-subs__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 4px; }
.my-subs__btn { display: inline-flex; align-items: center; min-height: 44px; padding: 0 18px; border-radius: 10px; background: var(--q-secondary); color: var(--q-on-secondary, #fff); text-decoration: none; font-weight: 600; }
.my-subs__link { background: none; border: 0; padding: 0; min-height: 44px; color: inherit; text-decoration: underline; cursor: pointer; font: inherit; }
.my-subs__ask { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; font-size: 14px; }
</style>
