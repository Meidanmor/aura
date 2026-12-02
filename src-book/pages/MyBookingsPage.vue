<template>
  <div class="container bk-mine">
    <h1 class="bk-mine__title">{{ t('My bookings') }}</h1>
    <p class="bk-mine__text">{{ t('Soon you can see all your bookings here. For now, open a booking from the link in its email or text message.') }}</p>
    <router-link class="bk-mine__link" to="/">{{ t('Book an appointment') }}</router-link>
  </div>
</template>

<script setup>
/**
 * Openly Bookings: "My bookings" (/my-bookings). Phase 4 signs the customer in with an email link or an
 * SMS code and lists their bookings here (plans/bookings-plan.md); until then, a short note.
 */
import { useMeta } from 'quasar'
import { useI18n } from 'src/i18n/index.js'

const { t } = useI18n()
useMeta({ title: t('My bookings'), meta: { robots: { name: 'robots', content: 'noindex, nofollow', key: 'robots' } } })
</script>

<style scoped>
.bk-mine { max-width: 560px; margin-block: 48px; display: grid; gap: 14px; }
.bk-mine__title { margin: 0; font-size: clamp(26px, 4vw, 36px); line-height: 1.2; }
.bk-mine__text { margin: 0; opacity: .8; line-height: 1.6; }
.bk-mine__link { color: var(--q-secondary); font-weight: 600; }
</style>
