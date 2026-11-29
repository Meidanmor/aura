<template>
  <!-- Built from the booking page template (Store builder → Shop pages → Booking page): the Booking
       Details and Message For This Service blocks draw the booking this page loads (provide 'bookingPage'). -->
  <div class="booking-page">
    <SectionRenderer :sections="sections" page="booking" />
  </div>
</template>

<script setup>
import { computed, onMounted, provide, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useMeta } from 'quasar'
import { useI18n, t as i18nT } from 'src/i18n/index.js'
import { usePageConfig } from 'src/composables/usePageConfig.js'
import { loadPageConfig, isEditorMode } from 'src/utils/config-loader.js'
import { getApiOrigin } from 'src/utils/server/get-api-origin.js'
import { shopSections } from 'src/utils/shop-templates.js'
import { bookingMatch } from 'src/utils/layouts.js'
import { useBookingPage } from 'src/composables/useBookingPage.js'
import SectionRenderer from 'components/sections/SectionRenderer.vue'

/** A booking from the link in its emails (/booking/<id>?k=<key>): see it, move it, cancel it. */
defineOptions({
  async preFetch ({ ssrContext }) {
    const configData = await loadPageConfig('booking', false, getApiOrigin(ssrContext)).catch(() => null)
    const seo = { title: i18nT('Your booking'), description: '', robots: 'noindex, nofollow' }
    if (ssrContext) {
      ssrContext.seoData = seo
      ssrContext.pageConfig = configData
    } else {
      window.__SEO_DATA__ = seo
      window.__PAGE_CONFIG__ = configData
    }
  },
})

const { t } = useI18n()
const route = useRoute()
useMeta({ title: t('Your booking'), meta: { robots: { name: 'robots', content: 'noindex, nofollow', key: 'robots' } } })

const page = useBookingPage()
provide('bookingPage', page)

// Store builder → Shop pages → Booking page; a layout for the booking's service or staff member.
const config = usePageConfig('booking')
const sections = computed(() => shopSections('booking', config.value, bookingMatch(page.s.b)))

onMounted(() => {
  // The Store builder's preview: a made-up booking (the dashboard picks its service and state).
  if (isEditorMode()) {
    page.showSample(config.value?.preview_booking || {})
    return
  }
  page.load(route.params.id, route.query.k)
})
// The owner picks another service or state in the preview.
watch(() => JSON.stringify(config.value?.preview_booking || null), () => {
  if (page.s.sample) page.showSample(config.value?.preview_booking || {})
})
</script>

<style>
.booking-page { min-height: 40vh; }
</style>
