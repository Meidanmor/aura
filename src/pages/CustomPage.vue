<template>
  <ErrorNotFound v-if="notFound" />
  <div v-else-if="page" class="custom-page" :class="{ 'custom-page--legal': legal }">
    <div v-if="page.crumbs?.length || (page.show_title !== false && page.title)" class="container">
      <!-- A page inside other pages: the trail back up (Home › About › Team). -->
      <q-breadcrumbs v-if="page.crumbs?.length" class="custom-page-crumbs">
        <q-breadcrumbs-el :label="t('Home')" to="/" />
        <q-breadcrumbs-el v-for="c in page.crumbs" :key="c.path" :label="c.title" :to="`/${c.path}`" />
        <q-breadcrumbs-el :label="page.title" />
      </q-breadcrumbs>
      <h1 v-if="page.show_title !== false && page.title" class="custom-page-title">{{ page.title }}</h1>
    </div>
    <SectionRenderer :sections="page.sections" page="custom" />
  </div>
  <div v-else class="q-pa-xl flex flex-center">
    <q-spinner color="secondary" size="3em" />
  </div>
</template>

<script>
/**
 * The store owner's own pages (/about, /about/team…), built in the dashboard
 * (Design → Pages) and published as /config/pages.json (the list) and
 * /config/page-{id}.json (each page). Routes the app itself has (/cart,
 * /products, /product/…) always win: they're static routes, this is the
 * dynamic one.
 */
import { loadPageConfig } from 'src/utils/config-loader.js'
import { deferSeo, fetchSeoForPath } from 'src/composables/useSeo.js'

// Addresses come encoded ("%d7%90…") from the store and decoded from the
// router: compare them decoded, without slashes at either end.
export const plain = (s) => {
  let text = String(s || '')
  try {
    text = decodeURIComponent(text)
  } catch { /* keep it as it is */ }
  return text.toLowerCase().replace(/^\/+|\/+$/g, '')
}
// Pages published before pages had parents have a slug and no path.
const pathOf = (p) => p.path || p.slug || ''

/** The owner's homepage (the page with role "home", at "/"), or null. */
export async function homePageOf(origin = '') {
  const list = await loadPageConfig('pages', false, origin)
  const entry = (list?.pages || []).find((p) => p.role === 'home')
  if (!entry) return null
  const page = await loadPageConfig(`page-${entry.id}`, false, origin)
  return page?.sections ? page : null
}

/**
 * /shop is where shoppers (and AI answers) guess the shop is; ours is /products. With no owner page at /shop,
 * send it there (same language, query kept) instead of a 404 (2026-11-30).
 */
export function shopAlias(route) {
  if (plain(route.params.pagePath || '') !== 'shop') return null
  return { name: String(route.name || 'custom-page').replace('custom-page', 'products'), query: route.query }
}

/** The published page at an address, or null. */
export async function pageAt(path, origin = '') {
  const list = await loadPageConfig('pages', false, origin)
  const entry = (list?.pages || []).find((p) => plain(pathOf(p)) === plain(path))
  if (!entry) return null
  const page = await loadPageConfig(`page-${entry.id}`, false, origin)
  // The page's file has no role; the list does (privacy, terms, returns).
  return page?.sections ? { ...page, role: entry.role || '' } : null
}
</script>

<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, useSSRContext, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SectionRenderer from 'components/sections/SectionRenderer.vue'
import ErrorNotFound from 'pages/ErrorNotFound.vue'
import { isEditorMode, onPublishedConfigUpdate, subscribeToLiveConfig } from 'src/utils/config-loader.js'
import { getApiOrigin } from 'src/utils/server/get-api-origin.js'
import { useSeoMeta } from 'src/composables/useSeo.js'

defineOptions({
  async preFetch({ ssrContext, currentRoute, redirect }) {
    const origin = getApiOrigin(ssrContext)
    const path = currentRoute.params.pagePath
    const seoPromise = fetchSeoForPath(path, origin)
    const page = await pageAt(path, origin)
    // A page that's here: its sections load while the SEO answer is on its way (useSeo.js).
    if (ssrContext && page) {
      ssrContext.pageConfig = page
      deferSeo(ssrContext, seoPromise)
      return
    }
    const seo = await seoPromise
    // The owner moved the page: send visitors and search engines to its new address.
    if (!page && seo.redirect) {
      redirect(seo.redirect, 301)
      return
    }
    const shop = !page && shopAlias(currentRoute)
    if (shop) {
      redirect(shop, 301)
      return
    }
    if (ssrContext) {
      ssrContext.pageConfig = {}
      ssrContext.seoData = { ...seo, robots: 'noindex, nofollow', not_found: true }
    } else {
      window.__PAGE_CONFIG__ = page || {}
      window.__SEO_DATA__ = seo
    }
  },
})

const route = useRoute()
const router = useRouter()
const here = computed(() => route.params.pagePath)
const page = shallowRef(null) // replaced whole, never changed inside (IndexPage.vue)
const notFound = ref(false)
// Privacy, terms, shipping & returns: long texts whose titles stay under the page's own title in size.
const legal = computed(() => ['privacy', 'terms', 'returns'].includes(page.value?.role))
const { seoData } = useSeoMeta()

if (process.env.SERVER) {
  const ssr = useSSRContext()
  page.value = ssr?.pageConfig?.sections ? ssr.pageConfig : null
  // (The live preview shows draft pages the storefront doesn't have yet: the client takes over there.)
  notFound.value = !page.value
}
if (process.env.CLIENT) {
  const data = window.__PAGE_CONFIG__
  if (data?.sections && plain(pathOf(data)) === plain(here.value)) page.value = data
  else if (!isEditorMode() && window.__SEO_DATA__?.not_found) notFound.value = true
}

// In the app: show the page as soon as its file is here; the SEO tags follow.
async function load(path) {
  const seo = fetchSeoForPath(path)
  const found = await pageAt(path)
  if (plain(here.value) !== plain(path)) return // the visitor moved on
  if (found) {
    page.value = found
    seo.then((s) => plain(here.value) === plain(path) && (seoData.value = s))
    return
  }
  const answer = await seo
  if (answer.redirect) return router.replace(answer.redirect)
  const shop = shopAlias(route)
  if (shop) return router.replace(shop)
  page.value = null
  notFound.value = !isEditorMode()
  seoData.value = answer
}

let unsubscribe = () => {}
let unsubscribePublished = () => {}
onMounted(() => {
  if (!page.value && !notFound.value && !isEditorMode()) load(here.value)
  // Live preview: the dashboard sends every page's draft; show this one.
  unsubscribe = subscribeToLiveConfig('custom_pages', (pages) => {
    const draft = (Array.isArray(pages) ? pages : []).find((p) => plain(pathOf(p)) === plain(here.value))
    if (draft) {
      page.value = draft
      notFound.value = false
    }
  })
  if (page.value?.id) {
    unsubscribePublished = onPublishedConfigUpdate(`page-${page.value.id}`, (data) => (page.value = { ...data, role: page.value?.role || '' }))
  }
})
onUnmounted(() => {
  unsubscribe()
  unsubscribePublished()
})

// From one page to another: the component stays, so load the new one.
watch(here, (path, before) => {
  if (path && path !== before) {
    page.value = null
    notFound.value = false
    load(path)
  }
})
</script>

<style scoped>
.custom-page-crumbs {
  margin: 24px 0 0;
  font-size: 14px;
}
.custom-page-title {
  margin: 32px 0 8px;
  font-size: clamp(28px, 4vw, 40px);
  line-height: 1.2;
}
.custom-page-crumbs + .custom-page-title {
  margin-top: 12px;
}
/* Under 1232px the title lines up with the text below it, instead of touching the screen's edge. */
@media (max-width: 1231px) {
  .custom-page > .container { padding-inline: 16px; }
}
.custom-page--legal :deep(.text-block h2) {
  margin: 1.2em 0 0.4em;
  font-size: clamp(20px, 2.4vw, 26px);
  line-height: 1.3;
}
.custom-page--legal :deep(.text-block h3) {
  margin: 1em 0 0.4em;
  font-size: 18px;
  line-height: 1.3;
}
</style>
