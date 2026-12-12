<template>
  <div class="lq">
    <p class="lq__meta">
      {{ t('Pass with {n}% or more.', { n: quiz.pass }) }}
      <template v-if="hasAccess && quiz.retries"> {{ t('Tries left: {n}', { n: left }) }}</template>
      <template v-if="best !== null"> · {{ t('Your best score: {n}%', { n: best }) }}</template>
    </p>

    <form class="lq__form" @submit.prevent="send">
      <fieldset v-for="(q, i) in quiz.questions" :key="q.id" class="lq__q" :class="mark(q.id)">
        <legend class="lq__qt">
          <span class="lq__num">{{ i + 1 }}.</span> {{ q.q }}
          <small v-if="q.type === 'many'" class="lq__hint">{{ t('Choose every right answer') }}</small>
        </legend>
        <label v-for="o in q.options" :key="o.id" class="lq__opt" :class="{ 'is-right': shown(q.id, o.id) }">
          <input
            :type="q.type === 'many' ? 'checkbox' : 'radio'"
            :name="`lq-${lessonId}-${q.id}`"
            :value="o.id"
            :checked="(picked[q.id] || []).includes(o.id)"
            :disabled="sending || locked"
            @change="pick(q, o.id, $event.target.checked)"
          >
          <span>{{ o.text }}</span>
        </label>
        <p v-if="result(q.id)" class="lq__res" role="status">
          <b>{{ result(q.id).right ? t('Right') : t('Not quite') }}</b>
          <template v-if="result(q.id).explain"> · {{ result(q.id).explain }}</template>
        </p>
      </fieldset>

      <div v-if="outcome" class="lq__outcome" :class="outcome.passed ? 'is-pass' : 'is-fail'" role="status">
        <b>{{ outcome.passed ? t('You passed with {n}%', { n: outcome.score }) : t('You got {n}%. You need {p}% to pass.', { n: outcome.score, p: outcome.pass }) }}</b>
      </div>
      <p v-if="problem" class="lq__bad" role="alert">{{ problem }}</p>

      <div class="lq__actions">
        <button v-if="!outcome || (!outcome.passed && !noneLeft)" type="submit" class="learn__btn" :disabled="sending || !allAnswered || locked">
          {{ outcome ? t('Try again') : t('Check my answers') }}
        </button>
        <button v-if="outcome && !outcome.passed && !noneLeft" type="button" class="learn__btn learn__btn--ghost" @click="clear">{{ t('Clear my answers') }}</button>
        <p v-if="noneLeft && !(outcome && outcome.passed)" class="lq__meta">{{ t('No tries left for this quiz.') }}</p>
      </div>
      <p v-if="!hasAccess" class="lq__meta">{{ t('This is a free preview: your answers aren\'t saved.') }}</p>
    </form>
  </div>
</template>

<script setup>
/**
 * Openly Courses: a quiz lesson. Answers go to the store (POST courses/quiz), which scores them; the right answers
 * come back only once the student passed or has no tries left. Passing marks the lesson done.
 */
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { courseApi } from 'src/composables/useCourses.js'

const props = defineProps({
  quiz: { type: Object, required: true },
  courseId: { type: Number, required: true },
  lessonId: { type: String, required: true },
  hasAccess: { type: Boolean, default: false },
  done: { type: Boolean, default: false },
})
const emit = defineEmits(['outline'])
const { t } = useI18n()

const picked = reactive({})
const outcome = ref(null)
const sending = ref(false)
const problem = ref('')
const tries = ref(props.quiz.tries || 0)
const best = ref(props.quiz.best ?? null)

const left = computed(() => (props.quiz.retries ? Math.max(0, props.quiz.retries - tries.value) : null))
const noneLeft = computed(() => props.hasAccess && left.value === 0 && !props.done)
const locked = computed(() => !!outcome.value?.passed || (noneLeft.value && !outcome.value))
const allAnswered = computed(() => props.quiz.questions.every((q) => (picked[q.id] || []).length))
const results = computed(() => Object.fromEntries((outcome.value?.results || []).map((r) => [r.id, r])))
const result = (id) => results.value[id] || null
const mark = (id) => (result(id) ? (result(id).right ? 'is-ok' : 'is-wrong') : '')
const shown = (qid, oid) => !!result(qid)?.answer?.includes(oid)

function pick(q, id, on) {
  if (q.type === 'many') {
    const now = new Set(picked[q.id] || [])
    if (on) now.add(id)
    else now.delete(id)
    picked[q.id] = [...now]
  } else {
    picked[q.id] = [id]
  }
}
function clear() {
  Object.keys(picked).forEach((k) => delete picked[k])
  outcome.value = null
  problem.value = ''
}

async function send() {
  if (!allAnswered.value || sending.value) return
  sending.value = true
  problem.value = ''
  const res = await courseApi.quiz(props.courseId, props.lessonId, { ...picked })
  sending.value = false
  if (!res.ok) {
    problem.value = res.status === 0 ? t('No connection. Check your internet and try again.') : res.data?.message || t('Something went wrong. Please try again.')
    return
  }
  outcome.value = res.data
  if (props.hasAccess) {
    tries.value = res.data.tries
    best.value = Math.max(best.value ?? 0, res.data.score)
    if (res.data.outline?.id) emit('outline', res.data.outline, res.data.passed)
  }
}
</script>

<style scoped>
.lq { display: grid; gap: 14px; }
.lq__meta { margin: 0; opacity: .8; font-size: 14px; }
.lq__form { display: grid; gap: 14px; }
.lq__q { border: 1px solid color-mix(in srgb, currentColor 16%, transparent); border-radius: 14px; padding: 14px 16px; margin: 0; display: grid; gap: 6px; min-width: 0; }
.lq__q.is-ok { border-color: color-mix(in srgb, #12b76a 70%, transparent); }
.lq__q.is-wrong { border-color: color-mix(in srgb, #d92d20 70%, transparent); }
.lq__qt { font-weight: 700; padding: 0 4px; overflow-wrap: anywhere; }
.lq__num { opacity: .6; }
.lq__hint { display: block; font-weight: 400; opacity: .7; font-size: 13px; }
.lq__opt { display: flex; gap: 10px; align-items: flex-start; padding: 8px; border-radius: 10px; cursor: pointer; min-height: 40px; overflow-wrap: anywhere; }
.lq__opt:hover { background: color-mix(in srgb, currentColor 6%, transparent); }
.lq__opt input { margin-top: 4px; flex: 0 0 auto; accent-color: var(--q-secondary, #2f5bd8); width: 18px; height: 18px; }
.lq__opt.is-right { background: color-mix(in srgb, #12b76a 14%, transparent); }
.lq__res { margin: 4px 0 0; font-size: 14px; }
.lq__outcome { padding: 12px 14px; border-radius: 12px; }
.lq__outcome.is-pass { background: color-mix(in srgb, #12b76a 16%, transparent); }
.lq__outcome.is-fail { background: color-mix(in srgb, #f79009 16%, transparent); }
.lq__bad { padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, #d92d20 12%, transparent); margin: 0; }
.lq__actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
</style>
