<template>
  <!-- Built from the thank-you page template (Store builder → Shop pages → Thank-you page): the Order
       Details block draws the order this page loads (provide 'thankYouPage'). -->
  <q-page class="thankyou-page">
    <SectionRenderer :sections="sections" page="thank_you" />
  </q-page>
</template>

<script setup>
import { computed, onMounted, provide } from 'vue'
import { useRoute } from 'vue-router'
import { useSeoMeta } from 'src/composables/useSeo.js'
import { usePageConfig } from 'src/composables/usePageConfig.js'
import { loadPageConfig, isEditorMode } from 'src/utils/config-loader.js'
import { getApiOrigin } from 'src/utils/server/get-api-origin.js'
import { shopSections } from 'src/utils/shop-templates.js'
import { useThankYouPage } from 'src/composables/useThankYouPage.js'
import SectionRenderer from 'components/sections/SectionRenderer.vue'
import { t as i18nT } from 'src/i18n/index.js'

defineOptions({
  async preFetch ({ ssrContext }) {
    const configData = await loadPageConfig('thank_you', false, getApiOrigin(ssrContext)).catch(() => null)
    const seo = { title: i18nT('Thank you!'), description: '', robots: 'noindex, nofollow' }
    if (ssrContext) {
      ssrContext.seoData = seo
      ssrContext.pageConfig = configData
    } else {
      window.__SEO_DATA__ = seo
      window.__PAGE_CONFIG__ = configData
    }
  },
})

const route = useRoute()
useSeoMeta({ noindex: true })

const page = useThankYouPage()
provide('thankYouPage', page)

const config = usePageConfig('thank_you')
const sections = computed(() => shopSections('thank_you', config.value))

onMounted(() => {
  // The Store builder's preview: a made-up order (nothing is loaded or counted).
  if (isEditorMode()) page.showSample()
  else page.load(route.query)
})
</script>
