<template>
  <Teleport to="body">
    <div v-if="shown" class="bkab" role="region" :aria-label="title">
      <button type="button" class="bkab__x" :aria-label="t('Close')" @click="close">×</button>
      <div class="bkab__title">{{ title }}</div>
      <p class="bkab__body">{{ body }}</p>
      <div class="bkab__actions">
        <button v-if="mode === 'push' && state !== 'on'" type="button" class="bkab__btn" :disabled="busy" @click="alerts">{{ busy ? t('One moment…') : t('Turn on alerts') }}</button>
        <button v-else-if="mode === 'install'" type="button" class="bkab__btn" @click="startInstall">{{ installLabel }}</button>
        <router-link class="bkab__link" to="/my-bookings" @click="close">{{ t('My bookings') }}</router-link>
      </div>
      <p v-if="note" class="bkab__note" role="status">{{ note }}</p>
    </div>
  </Teleport>
</template>

<script setup>
/**
 * Openly Bookings, phase 4: right after a booking (useBooking's openly:booked event), a small card at the
 * bottom offers alerts on this phone (a reminder before the visit, news if it moves) or, on an iPhone
 * that hasn't added the business yet, adding it to the home screen first (iPhone alerts only work there).
 * Subscribing uses the booking's own key, so nobody has to sign in. Closing it hides it for this visit.
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { canInstall, device, install, startInstall } from 'src/services/install.js'
import { customerConfig, pushSupport, turnAlertsOn, alertsOn } from '../services/bk-customer.js'

const { t } = useI18n()
const booking = ref(null)
const mode = ref('') // push | install
const state = ref('')
const busy = ref(false)
const note = ref('')

const shown = computed(() => !!booking.value && !!mode.value && !install.guide)
const title = computed(() => (mode.value === 'install' ? t('Get a reminder on your phone') : state.value === 'on' ? t('Alerts are on') : t('Get a reminder on your phone')))
const body = computed(() => {
  if (state.value === 'on') return t('We\'ll send a reminder before your visit, and let you know if anything changes.')
  if (mode.value === 'install') return t('Add us to your home screen first. Then open My bookings there and turn on alerts.')
  return t('We\'ll send a reminder before your visit, and let you know if anything changes.')
})
const installLabel = computed(() => (device().os === 'android' ? t('Install') : t('Add to home screen')))

async function onBooked(e) {
  const d = e?.detail || {}
  if (!d.id || !d.key) return
  const cfg = await customerConfig()
  if (!cfg.push) return
  const support = pushSupport()
  if (support === 'yes') {
    if (await alertsOn()) return // already gets alerts on this phone (they follow the customer)
    mode.value = 'push'
  } else if (support === 'install' && canInstall()) {
    mode.value = 'install'
  } else {
    return
  }
  state.value = ''
  note.value = ''
  booking.value = { id: d.id, key: d.key }
}

async function alerts() {
  busy.value = true
  const r = await turnAlertsOn(booking.value)
  busy.value = false
  if (r === 'on') state.value = 'on'
  else if (r === 'denied') note.value = t('Alerts are blocked for this site. You can allow them in your browser\'s settings.')
  else note.value = t('Alerts couldn\'t be turned on here. Please try again later.')
}

function close() {
  booking.value = null
}

onMounted(() => window.addEventListener('openly:booked', onBooked))
onUnmounted(() => window.removeEventListener('openly:booked', onBooked))
</script>

<style scoped>
.bkab {
  position: fixed; z-index: 2600; inset-inline: 10px; bottom: calc(env(safe-area-inset-bottom, 0px) + 10px);
  max-width: 480px; margin-inline: auto; padding: 14px 16px; border-radius: 16px; display: grid; gap: 6px;
  background: var(--q-primary, #fff); color: var(--q-secondary, #16181d);
  border: 1px solid color-mix(in srgb, currentColor 10%, transparent); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
}
.bkab__x { position: absolute; top: 6px; inset-inline-end: 6px; width: 32px; height: 32px; border: 0; border-radius: 50%; background: none; color: inherit; font-size: 22px; line-height: 1; cursor: pointer; }
.bkab__title { font-weight: 700; padding-inline-end: 34px; }
.bkab__body { margin: 0; font-size: 0.93em; opacity: 0.85; line-height: 1.5; }
.bkab__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-top: 4px; }
.bkab__btn { border: 0; border-radius: 10px; padding: 9px 16px; font: inherit; font-weight: 600; cursor: pointer; background: var(--q-secondary, #2f5bd8); color: var(--q-on-secondary, #fff); }
.bkab__btn:disabled { opacity: 0.7; cursor: default; }
.bkab__link { color: inherit; font-weight: 600; }
.bkab__note { margin: 0; font-size: 0.88em; }
</style>
