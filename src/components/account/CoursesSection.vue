<template>
  <div class="my-cs">
    <div v-if="!mounted || (cs.state.loading && !cs.hasAny.value)" class="my-cs__wait"><q-spinner size="26px" /></div>
    <p v-else-if="cs.state.failed" class="text-negative">{{ t('Your courses couldn\'t be loaded. Try again in a moment.') }}</p>
    <p v-else-if="!cs.hasAny.value" class="my-cs__empty">{{ t('No courses yet.') }}</p>
    <ul v-else class="my-cs__list">
      <li v-for="c in cs.state.list" :key="c.id" class="my-cs__card">
        <router-link :to="`/learn/${c.slug}`" class="my-cs__link">
          <span class="my-cs__img" :style="c.image ? { backgroundImage: `url(${c.image})` } : null" aria-hidden="true" />
          <span class="my-cs__body">
            <b>{{ c.title }}</b>
            <small>{{ t('{done} of {total} lessons done', { done: c.progress.done, total: c.progress.total }) }}</small>
            <span class="my-cs__bar"><i :style="{ width: pct(c) + '%' }" /></span>
            <small v-if="c.expires" class="my-cs__muted">{{ t('Access until {date}', { date: c.expires }) }}</small>
            <span class="my-cs__go">{{ c.progress.done ? t('Continue learning') : t('Start learning') }}</span>
          </span>
        </router-link>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { t } from 'src/i18n/index.js'
import { useMyCourses } from 'src/composables/useCourses.js'

/** My account → My courses (Openly Courses): each course with its progress, opening where the student stopped. */
const cs = useMyCourses()
const mounted = ref(false)
onMounted(() => { mounted.value = true; cs.reload() })
const pct = (c) => (c.progress.total ? Math.round((c.progress.done / c.progress.total) * 100) : 0)
</script>

<style scoped>
.my-cs__wait { display: grid; place-items: center; min-height: 120px; }
.my-cs__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
.my-cs__card { border: 1px solid color-mix(in srgb, currentColor 14%, transparent); border-radius: 14px; overflow: hidden; }
.my-cs__link { display: grid; color: inherit; text-decoration: none; }
.my-cs__img { aspect-ratio: 16 / 9; background: color-mix(in srgb, currentColor 8%, transparent) center / cover no-repeat; }
.my-cs__body { display: grid; gap: 6px; padding: 12px 14px 14px; }
.my-cs__bar { display: block; height: 6px; border-radius: 99px; background: color-mix(in srgb, currentColor 14%, transparent); overflow: hidden; }
.my-cs__bar i { display: block; height: 100%; background: var(--q-secondary, #2f5bd8); }
.my-cs__muted { opacity: .7; }
.my-cs__go { font-weight: 700; color: var(--q-secondary, #2f5bd8); }
</style>
