<template>
  <section class="lqa" :aria-label="t('Questions about this lesson')">
    <h2 class="learn__h2">{{ t('Questions about this lesson') }}</h2>
    <form class="lqa__ask" @submit.prevent="ask">
      <label :for="`lqa-${lessonId}`" class="lqa__label">{{ t('Ask a question') }}</label>
      <textarea :id="`lqa-${lessonId}`" v-model="draft" class="lqa__field" rows="3" maxlength="3000" :placeholder="t('What would you like to ask?')" />
      <div class="lqa__row">
        <small class="lqa__muted">{{ t('Other students see your first name and your question.') }}</small>
        <button type="submit" class="learn__btn" :disabled="sending || draft.trim().length < 3">{{ t('Send the question') }}</button>
      </div>
      <p v-if="problem" class="lqa__bad" role="alert">{{ problem }}</p>
      <p v-if="sent" class="lqa__ok" role="status">{{ t('Sent. You\'ll get the answer by email too.') }}</p>
    </form>

    <p v-if="loading && !items.length" class="lqa__muted">{{ t('Loading…') }}</p>
    <p v-else-if="!items.length" class="lqa__muted">{{ t('No questions yet. Be the first to ask.') }}</p>
    <article v-for="q in items" :key="q.id" class="lqa__item">
      <p class="lqa__who">{{ q.name }} · {{ when(q.created) }}<span v-if="q.status === 'hidden'" class="lqa__tag">{{ t('Only you see this') }}</span></p>
      <p class="lqa__body">{{ q.body }}</p>
      <div v-for="a in q.answers" :key="a.id" class="lqa__answer">
        <p class="lqa__who">{{ a.name }} · {{ when(a.created) }}</p>
        <p class="lqa__body">{{ a.body }}</p>
      </div>
    </article>
  </section>
</template>

<script setup>
/**
 * Openly Courses: questions under a lesson (only for the course's students, when the course has them on). The owner
 * answers from the dashboard; the student also gets the answer by email.
 */
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { courseApi } from 'src/composables/useCourses.js'

const props = defineProps({
  courseId: { type: Number, required: true },
  lessonId: { type: String, required: true },
})
const { t, locale } = useI18n()

const items = ref([])
const loading = ref(false)
const draft = ref('')
const sending = ref(false)
const sent = ref(false)
const problem = ref('')

const when = (iso) => (iso ? new Date(`${iso.replace(' ', 'T')}Z`).toLocaleDateString(locale || undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const failText = (res) => (res.status === 0 ? t('No connection. Check your internet and try again.') : res.data?.message || t('Something went wrong. Please try again.'))

async function load() {
  loading.value = true
  const res = await courseApi.qa(props.courseId, props.lessonId)
  loading.value = false
  items.value = res.ok && Array.isArray(res.data?.items) ? res.data.items : []
}
async function ask() {
  if (sending.value || draft.value.trim().length < 3) return
  sending.value = true
  problem.value = ''
  sent.value = false
  const res = await courseApi.ask(props.courseId, props.lessonId, draft.value.trim())
  sending.value = false
  if (!res.ok) {
    problem.value = failText(res)
    return
  }
  draft.value = ''
  sent.value = true
  items.value = Array.isArray(res.data?.items) ? res.data.items : items.value
}

watch(() => props.lessonId, () => { draft.value = ''; sent.value = false; problem.value = ''; load() })
onMounted(load)
</script>

<style scoped>
.lqa { display: grid; gap: 12px; margin-top: 12px; padding-top: 18px; border-top: 1px solid color-mix(in srgb, currentColor 14%, transparent); }
.lqa__ask { display: grid; gap: 8px; }
.lqa__label { font-weight: 600; font-size: 14px; }
.lqa__field { width: 100%; box-sizing: border-box; font: inherit; color: inherit; background: transparent; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); border-radius: 10px; padding: 10px 12px; resize: vertical; }
.lqa__field:focus { outline: 2px solid var(--q-secondary, #2f5bd8); outline-offset: 1px; }
.lqa__row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }
.lqa__muted { opacity: .7; margin: 0; font-size: 13px; }
.lqa__bad { padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, #d92d20 12%, transparent); margin: 0; }
.lqa__ok { margin: 0; font-size: 14px; }
.lqa__item { border: 1px solid color-mix(in srgb, currentColor 12%, transparent); border-radius: 12px; padding: 12px 14px; display: grid; gap: 6px; }
.lqa__who { margin: 0; font-size: 13px; opacity: .75; }
.lqa__tag { margin-inline-start: 8px; font-weight: 600; }
.lqa__body { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.6; }
.lqa__answer { border-inline-start: 3px solid var(--q-secondary, #2f5bd8); padding: 4px 12px; display: grid; gap: 4px; }
</style>
