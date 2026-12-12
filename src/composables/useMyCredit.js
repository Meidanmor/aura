/**
 * The signed-in shopper's store credit (the store's /qwoo/v1/my-credit, Qwoo_Cashback):
 * balance, the next amount to expire, history. Loaded once per account, in the browser only;
 * My account shows "Credit" when the store gives cashback or the shopper has some.
 */
import { computed, reactive, watch } from 'vue'
import { fetchWithToken } from 'src/composables/useApiFetch.js'
import { useAccount } from 'src/composables/useAccount.js'

const state = reactive({ forUser: 0, loading: false, on: false, balance: '', amount: 0, next: null, history: [], failed: false })

async function load(userId) {
  if (typeof window === 'undefined' || !userId || state.loading || state.forUser === userId) return
  state.loading = true
  state.failed = false
  try {
    const res = await fetchWithToken('/wp-json/qwoo/v1/my-credit')
    const data = res.ok ? await res.json() : null
    Object.assign(state, {
      on: !!data?.on, balance: data?.balance || '', amount: Number(data?.amount) || 0,
      next: data?.next || null, history: data?.history || [], failed: !data, forUser: userId,
    })
  } catch {
    state.failed = true
  } finally {
    state.loading = false
  }
}

export function useMyCredit() {
  const { user } = useAccount()
  watch(() => user.value?.id, (id) => {
    if (!id) Object.assign(state, { forUser: 0, on: false, amount: 0, balance: '', next: null, history: [] })
    else load(id)
  }, { immediate: true })
  return {
    state,
    hasAny: computed(() => state.on || state.amount > 0 || state.history.length > 0),
    reload: () => { state.forUser = 0; return load(user.value?.id) },
  }
}
