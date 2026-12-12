/**
 * Openly Courses on the storefront: the store's /qwoo/v1/courses routes (qwoo-core-platform Qwoo_Courses).
 * Browser only: what a person may watch depends on who they are, so nothing here runs on the server.
 *
 *   outline({ slug | id | product })   the course: modules, lessons (titles), this person's access and progress
 *   lesson(slug, lesson)               a lesson's content, or { locked: sign_in | no_access | later | after_previous }
 *   progress(course, lesson, body)     { done?, pos? } → the outline again
 *   mine()                             the signed-in person's courses
 *   quiz(course, lesson, answers)      a quiz try: { score, pass, passed, tries, left, results, outline }
 *   qa(course, lesson) / ask(…, body)  the questions under a lesson (students only)
 */
import { computed, reactive, watch } from 'vue'
import { fetchWithToken } from 'src/composables/useApiFetch.js'
import { askJson } from 'src/utils/api-answer.js'
import { useAccount } from 'src/composables/useAccount.js'

const API = '/wp-json/qwoo/v1'

const call = (path, options) => askJson(() => fetchWithToken(`${API}/${path}`, { cache: 'no-store', ...options }, null, { skipNonceRetry: true }), options?.method)
const get = (path, params = {}) => call(`${path}?${new URLSearchParams(params).toString()}`, { method: 'GET' })
const post = (path, body) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export const courseApi = {
  outline: (by) => get('courses/outline', by),
  lesson: (slug, lesson) => get('courses/lesson', { slug, lesson }),
  progress: (course, lesson, body) => post('courses/progress', { course, lesson, ...body }),
  mine: () => get('my-courses'),
  quiz: (course, lesson, answers) => post('courses/quiz', { course, lesson, answers }),
  qa: (course, lesson) => get('courses/qa', { course, lesson }),
  ask: (course, lesson, body) => post('courses/qa', { course, lesson, body }),
}

const state = reactive({ forUser: 0, loading: false, list: [], failed: false })

async function load(userId) {
  if (typeof window === 'undefined' || !userId || state.loading || state.forUser === userId) return
  state.loading = true
  state.failed = false
  const res = await courseApi.mine()
  // A store without courses answers 404: no courses, not a failure.
  state.list = res.ok && Array.isArray(res.data?.courses) ? res.data.courses : []
  state.failed = !res.ok && res.status !== 404
  state.forUser = userId
  state.loading = false
}

/** My account → My courses: loaded once per account; the menu shows it when there are any. */
export function useMyCourses() {
  const { user } = useAccount()
  watch(() => user.value?.id, (id) => {
    if (!id) Object.assign(state, { forUser: 0, list: [] })
    else load(id)
  }, { immediate: true })
  return {
    state,
    hasAny: computed(() => state.list.length > 0),
    reload: () => { state.forUser = 0; return load(user.value?.id) },
  }
}
