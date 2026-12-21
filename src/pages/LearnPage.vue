<template>
  <div class="container learn">
    <div v-if="!ready" class="learn__wait" role="status">{{ t('One moment…') }}</div>

    <div v-else-if="!course" class="learn__gone">
      <h1 class="learn__h">{{ t('This course isn\'t available') }}</h1>
      <p>{{ problem }}</p>
      <router-link class="learn__btn" to="/my-account/courses">{{ t('My courses') }}</router-link>
    </div>

    <template v-else>
      <main class="learn__main">
        <p class="learn__course"><router-link to="/my-account/courses">{{ t('My courses') }}</router-link> · {{ course.title }}</p>

        <div v-if="loadingLesson" class="learn__player learn__player--wait" role="status"><q-spinner size="32px" /></div>

        <div v-else-if="lesson && lesson.locked" class="learn__locked">
          <h1 class="learn__h">{{ lesson.title }}</h1>
          <template v-if="lesson.locked === 'sign_in'">
            <p>{{ t('Sign in to watch this lesson.') }}</p>
            <router-link class="learn__btn" to="/my-account">{{ t('Sign in') }}</router-link>
          </template>
          <template v-else-if="lesson.locked === 'no_access'">
            <p>{{ t('This lesson is for the course\'s students.') }}</p>
            <div v-if="course.products.length" class="learn__buy">
              <router-link v-for="p in course.products" :key="p.id" class="learn__btn" :to="`/product/${p.slug}`">{{ t('Join: {name}', { name: p.name }) }} · <span dir="ltr">{{ p.price }}</span></router-link>
            </div>
          </template>
          <p v-else-if="lesson.locked === 'later'">{{ t('This lesson opens on {date}.', { date: fmtDay(lesson.opens) }) }}</p>
          <p v-else>{{ t('Finish the lesson before this one first.') }}</p>
        </div>

        <template v-else-if="lesson">
          <div v-if="lesson.video" class="learn__player">
            <iframe
              v-if="lesson.video.type === 'embed'"
              :src="lesson.video.src"
              :title="lesson.title"
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
              allowfullscreen
              referrerpolicy="strict-origin-when-cross-origin"
            />
            <video
              v-else
              ref="videoEl"
              :src="lesson.video.src"
              controls
              playsinline
              controlslist="nodownload"
              preload="metadata"
              @loadedmetadata="resume"
              @timeupdate="tick"
              @pause="savePos"
              @ended="markDone(true)"
            />
          </div>
          <div class="learn__head">
            <h1 class="learn__h">{{ lesson.title }}</h1>
            <div class="learn__actions">
              <button v-if="course.access.has && !lesson.quiz" type="button" class="learn__btn learn__btn--ghost" :aria-pressed="lesson.done" :disabled="saving" @click="markDone(!lesson.done)">
                {{ lesson.done ? t('Done ✓') : t('Mark as done') }}
              </button>
              <button v-if="lesson.next" type="button" class="learn__btn" @click="go(lesson.next)">{{ t('Next lesson') }}</button>
            </div>
          </div>
          <div v-if="lesson.body" class="learn__body" v-html="lesson.body" />
          <LessonQuiz v-if="lesson.quiz?.questions?.length" :key="lesson.id" :quiz="lesson.quiz" :course-id="course.id" :lesson-id="lesson.id" :has-access="!!course.access.has" :done="!!lesson.done" @outline="quizOutline" />
          <div v-if="lesson.files?.length" class="learn__files">
            <h2 class="learn__h2">{{ t('Files') }}</h2>
            <a v-for="f in lesson.files" :key="f.url" :href="f.url" target="_blank" rel="noopener" download>{{ f.name }}<small v-if="f.size"> · {{ size(f.size) }}</small></a>
          </div>
          <p v-if="problem" class="learn__bad" role="alert">{{ problem }}</p>
          <LessonQuestions v-if="lesson.qa" :course-id="course.id" :lesson-id="lesson.id" />
        </template>
      </main>

      <aside class="learn__side" :aria-label="t('Course content')">
        <b class="learn__side-title">{{ course.title }}</b>
        <div v-if="course.access.has" class="learn__progress">
          <small>{{ t('{done} of {total} lessons done', { done: course.progress.done, total: course.progress.total }) }}</small>
          <span class="learn__bar"><i :style="{ width: pct + '%' }" /></span>
          <small v-if="course.access.expires" class="learn__muted">{{ t('Access until {date}', { date: fmtDay(course.access.expires) }) }}</small>
        </div>
        <nav>
          <div v-for="m in course.modules" :key="m.id" class="learn__mod">
            <div class="learn__mod-title">{{ m.title }}</div>
            <button
              v-for="l in m.lessons"
              :key="l.id"
              type="button"
              class="learn__item"
              :class="{ 'is-on': l.id === current, 'is-done': l.done, 'is-shut': !l.open }"
              :aria-current="l.id === current ? 'true' : null"
              @click="go(l.id)"
            >
              <span class="learn__mark" aria-hidden="true">{{ l.done ? '✓' : l.open ? (l.kind === 'video' ? '▶' : '•') : '🔒' }}</span>
              <span class="learn__item-name">{{ l.title }}</span>
              <small v-if="l.free && !course.access.has" class="learn__free">{{ t('Free') }}</small>
              <small v-else-if="l.minutes" class="learn__muted">{{ t('{n} min', { n: l.minutes }) }}</small>
            </button>
          </div>
        </nav>
      </aside>
    </template>
  </div>
</template>

<script setup>
/**
 * Openly Courses: /learn/<course>/<lesson>. The course's outline with this person's progress, and the lesson
 * (video, text, files) once the store says it's open to them (qwoo-core Qwoo_Courses: free preview lessons to
 * anyone, the rest to students, after the days set or the lesson before). Nothing is drawn on the server: the
 * lesson depends on who is signed in. The course is sold on its product page (Store builder: Course Outline block).
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useMeta } from 'quasar'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'src/i18n/index.js'
import { courseApi } from 'src/composables/useCourses.js'
import LessonQuiz from 'src/components/account/LessonQuiz.vue'
import LessonQuestions from 'src/components/account/LessonQuestions.vue'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()

const ready = ref(false)
const course = ref(null)
const lesson = ref(null)
const loadingLesson = ref(false)
const saving = ref(false)
const problem = ref('')
const videoEl = ref(null)

useMeta(() => ({ title: course.value ? (lesson.value?.title ? `${lesson.value.title} · ${course.value.title}` : course.value.title) : t('Course'), meta: { robots: { name: 'robots', content: 'noindex, nofollow', key: 'robots' } } }))

const slug = () => String(route.params.slug || '')
const firstLesson = () => course.value?.modules?.[0]?.lessons?.[0]?.id || ''
const current = computed(() => String(route.params.lesson || '') || course.value?.progress?.next || firstLesson())
const pct = computed(() => (course.value?.progress?.total ? Math.round((course.value.progress.done / course.value.progress.total) * 100) : 0))

const fmtDay = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(locale || undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '')
const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)
const failText = (res) => (res.status === 0 ? t('No connection. Check your internet and try again.') : res.data?.message || t('Something went wrong. Please try again.'))

async function loadCourse() {
  const res = await courseApi.outline({ slug: slug() })
  if (res.ok && res.data?.id) course.value = res.data
  else problem.value = res.status === 404 ? t('It may have moved or been taken down.') : failText(res)
}

async function loadLesson() {
  if (!course.value || !current.value) return
  loadingLesson.value = true
  problem.value = ''
  const res = await courseApi.lesson(slug(), current.value)
  lesson.value = res.ok ? res.data : null
  if (!res.ok) problem.value = failText(res)
  loadingLesson.value = false
}

function go(id) {
  if (id === current.value) return
  savePos()
  router.push(`/learn/${encodeURIComponent(slug())}/${id}`)
  if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
}

// The video goes on where it stopped; its place is kept every 15 seconds and when paused.
let lastSaved = 0
function resume() {
  const v = videoEl.value
  if (v && lesson.value?.pos > 5 && lesson.value.pos < (v.duration || Infinity) - 5) v.currentTime = lesson.value.pos
}
function tick() {
  const v = videoEl.value
  if (v && Math.abs(v.currentTime - lastSaved) >= 15) savePos()
}
function savePos() {
  const v = videoEl.value
  if (!v || !course.value?.access?.has || !lesson.value || lesson.value.locked) return
  lastSaved = v.currentTime
  courseApi.progress(course.value.id, lesson.value.id, { pos: Math.floor(v.currentTime) }).catch(() => {})
}

async function markDone(done) {
  if (!course.value?.access?.has || !lesson.value) return
  saving.value = true
  const res = await courseApi.progress(course.value.id, lesson.value.id, { done })
  saving.value = false
  if (res.ok && res.data?.id) {
    course.value = res.data
    lesson.value = { ...lesson.value, done }
  } else {
    problem.value = failText(res)
  }
}

// A quiz try came back: the outline (progress, what opened) and, when passed, the lesson is done.
function quizOutline(outline, passed) {
  course.value = outline
  if (passed && lesson.value) lesson.value = { ...lesson.value, done: true }
}

watch(() => route.params.lesson, () => { if (ready.value) loadLesson() })
watch(() => route.params.slug, async () => {
  if (!ready.value) return
  course.value = null
  ready.value = false
  await loadCourse()
  ready.value = true
  await loadLesson()
})
onMounted(async () => {
  await loadCourse()
  ready.value = true
  await loadLesson()
})
onBeforeUnmount(savePos)
</script>

<style scoped>
.learn { display: flex; flex-wrap: wrap; gap: 28px; align-items: flex-start; padding: 28px 16px 64px; box-sizing: border-box; width: 100%; }
.learn__wait, .learn__gone { width: 100%; padding: 48px 0; display: grid; gap: 14px; justify-items: start; }
.learn__main { flex: 999 1 560px; min-width: 0; display: grid; gap: 16px; }
.learn__side { flex: 1 1 260px; max-width: 360px; border: 1px solid color-mix(in srgb, currentColor 14%, transparent); border-radius: 16px; padding: 16px; display: grid; gap: 12px; box-sizing: border-box; position: sticky; top: 90px; max-height: calc(100vh - 110px); overflow: auto; }
.learn__course { margin: 0; font-size: 14px; opacity: .8; }
.learn__course a { color: inherit; }
.learn__player { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 14px; overflow: hidden; background: #000; }
.learn__player iframe, .learn__player video { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.learn__player--wait { display: grid; place-items: center; color: #fff; }
.learn__locked { border: 1px dashed color-mix(in srgb, currentColor 30%, transparent); border-radius: 14px; padding: 28px; display: grid; gap: 12px; justify-items: start; }
.learn__buy { display: flex; flex-wrap: wrap; gap: 8px; }
.learn__head { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; }
.learn__h { margin: 0; font-size: clamp(22px, 3.4vw, 30px); font-weight: 700; line-height: 1.25; overflow-wrap: anywhere; }
.learn__h2 { margin: 0 0 8px; font-size: 17px; }
.learn__actions { display: flex; gap: 8px; flex-wrap: wrap; }
.learn__btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; border: 0; border-radius: 10px; padding: 10px 18px; min-height: 44px; font: inherit; font-weight: 600; cursor: pointer; text-decoration: none; background: var(--q-secondary, #2f5bd8); color: var(--q-on-secondary, #fff); }
.learn__btn--ghost { background: transparent; color: inherit; border: 1px solid color-mix(in srgb, currentColor 35%, transparent); }
.learn__btn:disabled { opacity: .7; cursor: default; }
.learn__body { line-height: 1.7; overflow-wrap: anywhere; }
.learn__body :deep(img) { max-width: 100%; height: auto; }
/* Headings the owner writes in a lesson sit under the lesson title (.learn__h): smaller, same weight, not the store's page-heading sizes. */
.learn__body :deep(:is(h1, h2, h3, h4, h5, h6)) { font-weight: 700; line-height: 1.3; margin: 1.4em 0 .5em; overflow-wrap: anywhere; }
.learn__body :deep(:is(h1, h2)) { font-size: clamp(20px, 2.6vw, 24px); }
.learn__body :deep(h3) { font-size: 19px; }
.learn__body :deep(:is(h4, h5, h6)) { font-size: 17px; }
.learn__body > :deep(:first-child) { margin-top: 0; }
.learn__files { display: grid; gap: 6px; justify-items: start; }
.learn__bad { padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, #d92d20 12%, transparent); margin: 0; }
.learn__side-title { font-size: 16px; }
.learn__progress { display: grid; gap: 6px; }
.learn__bar { display: block; height: 8px; border-radius: 99px; background: color-mix(in srgb, currentColor 14%, transparent); overflow: hidden; }
.learn__bar i { display: block; height: 100%; background: var(--q-secondary, #2f5bd8); }
.learn__muted { opacity: .7; }
.learn__mod { display: grid; gap: 2px; margin-top: 6px; }
.learn__mod-title { font-weight: 700; font-size: 14px; padding: 6px 0; }
.learn__item { display: flex; gap: 8px; align-items: center; width: 100%; border: 0; background: none; color: inherit; font: inherit; font-size: 14px; text-align: start; padding: 8px; border-radius: 8px; cursor: pointer; min-height: 40px; }
.learn__item:hover { background: color-mix(in srgb, currentColor 7%, transparent); }
.learn__item.is-on { background: color-mix(in srgb, currentColor 11%, transparent); font-weight: 700; }
.learn__item.is-shut { opacity: .6; }
.learn__item-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.learn__mark { width: 18px; flex: 0 0 18px; text-align: center; font-size: 12px; }
.learn__free { font-weight: 700; color: var(--q-secondary, #2f5bd8); }
@media (max-width: 900px) {
  .learn__side { position: static; max-height: none; max-width: none; }
}
</style>
