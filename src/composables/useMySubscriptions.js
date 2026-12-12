/**
 * The signed-in shopper's subscriptions (the store's /qwoo/v1/my-subscriptions, Qwoo_Subscriptions): status,
 * next charge, how it's paid, a pay link while a renewal waits for payment, and cancelling.
 * Loaded once per account, in the browser only; My account shows "Subscriptions" when there are some.
 */
import { computed, reactive, watch } from 'vue'
import { fetchWithToken } from 'src/composables/useApiFetch.js'
import { useAccount } from 'src/composables/useAccount.js'

const state = reactive({ forUser: 0, loading: false, list: [], failed: false })

async function load(userId) {
  if (typeof window === 'undefined' || !userId || state.loading || state.forUser === userId) return
  state.loading = true
  state.failed = false
  try {
    const res = await fetchWithToken('/wp-json/qwoo/v1/my-subscriptions')
    const data = res.ok ? await res.json() : null
    Object.assign(state, { list: Array.isArray(data?.subscriptions) ? data.subscriptions : [], failed: !data, forUser: userId })
  } catch {
    state.failed = true
  } finally {
    state.loading = false
  }
}

/** Cancel one (when its product lets the shopper do it). Returns the updated subscription, or throws with the store's message. */
async function cancel(id) {
  const res = await fetchWithToken('/wp-json/qwoo/v1/my-subscriptions/cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.id) throw new Error(data?.message || 'Something went wrong. Please try again.')
  const i = state.list.findIndex((s) => s.id === data.id)
  if (i >= 0) state.list.splice(i, 1, data)
  return data
}

export function useMySubscriptions() {
  const { user } = useAccount()
  watch(() => user.value?.id, (id) => {
    if (!id) Object.assign(state, { forUser: 0, list: [] })
    else load(id)
  }, { immediate: true })
  return {
    state,
    hasAny: computed(() => state.list.length > 0),
    cancel,
    reload: () => { state.forUser = 0; return load(user.value?.id) },
  }
}
