<template>
  <div class="container newsp">
    <div v-if="!ready" class="newsp__wait" role="status">{{ t('One moment…') }}</div>

    <template v-else-if="!v">
      <h1 class="newsp__h">{{ t('This link doesn\'t work') }}</h1>
      <p>{{ problem || t('Please open it again from the message.') }}</p>
    </template>

    <!-- The sign-up block's email: one press confirms. -->
    <template v-else-if="v.kind === 'join'">
      <h1 class="newsp__h" role="status">{{ v.done ? t('You\'re in.') : t('Get news and offers from {name}?', { name: v.name }) }}</h1>
      <p>{{ v.done ? t('We\'ll tell you when there\'s something new.') : t('By email only. You can stop at any time.') }}</p>
      <p v-if="problem" class="newsp__bad" role="alert">{{ problem }}</p>
      <button v-if="!v.done" type="button" class="newsp__btn" :disabled="busy" @click="act('join')">{{ busy ? t('One moment…') : t('Yes, sign me up') }}</button>
    </template>

    <!-- The stop link in a text message or an email: opening it changes nothing (link scanners open links), one press stops both. -->
    <template v-else>
      <h1 class="newsp__h" role="status">{{ v.done ? t('You\'re off the list.') : t('Stop news and offers from {name}?', { name: v.name }) }}</h1>
      <p>{{ t('Messages about your bookings will still arrive.') }}</p>
      <p v-if="problem" class="newsp__bad" role="alert">{{ problem }}</p>
      <button v-if="!v.done" type="button" class="newsp__btn" :disabled="busy" @click="act('stop')">{{ busy ? t('One moment…') : t('Yes, stop') }}</button>
    </template>
  </div>
</template>

<script setup>
/**
 * News and offers from a business that takes bookings: /n/<token>. The stop link every ad carries (works without
 * signing in), and the link that confirms a sign-up. Asked in the browser only; the page answers nothing by itself.
 */
import { onMounted, ref } from 'vue'
import { useMeta } from 'quasar'
import { useRoute } from 'vue-router'
import { useI18n } from 'src/i18n/index.js'
import { bookingApi, failText } from 'src/composables/useBooking.js'

const { t } = useI18n()
const route = useRoute()
useMeta({ title: t('News and offers'), meta: { robots: { name: 'robots', content: 'noindex, nofollow', key: 'robots' } } })

const ready = ref(false)
const busy = ref(false)
const v = ref(null) // { kind: 'stop' | 'join', name, done }
const problem = ref('')
const token = () => String(route.params.token || '')

onMounted(async () => {
  const res = await bookingApi.newsLink(token())
  if (res.ok && res.data?.kind) v.value = res.data
  else problem.value = res.status === 0 ? t('No connection. Check your internet and try again.') : failText(res, res.status >= 500 ? t('Something went wrong. Please try again.') : '')
  ready.value = true
})

async function act(action) {
  busy.value = true
  problem.value = ''
  const res = await bookingApi.newsAct(token(), action)
  busy.value = false
  if (res.ok && res.data?.kind) v.value = res.data
  else problem.value = failText(res, t('Something went wrong. Please try again.'))
}
</script>

<style scoped>
.newsp { max-width: 560px; margin-inline: auto; padding: 48px 16px 72px; display: grid; gap: 14px; justify-items: start; box-sizing: border-box; width: 100%; line-height: 1.55; }
.newsp p { margin: 0; }
.newsp__h { margin: 0; font-size: clamp(22px, 4vw, 30px); line-height: 1.25; overflow-wrap: anywhere; }
.newsp__wait { opacity: .75; }
.newsp__btn { border: 0; border-radius: 10px; padding: 12px 24px; min-height: 48px; font: inherit; font-weight: 600; cursor: pointer; background: var(--q-secondary, #2f5bd8); color: var(--q-on-secondary, #fff); }
.newsp__btn:disabled { opacity: .7; cursor: default; }
.newsp__bad { padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, #d92d20 12%, transparent); }
</style>
