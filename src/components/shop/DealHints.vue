<template>
  <!-- Always here (empty when another box draws): it tells whether this place is on screen. -->
  <div ref="spot" class="deal-hints-spot">
    <div v-if="owner && (hints.length || notes.length)" class="deal-hints" role="status">
      <p v-for="(note, i) in notes" :key="`n${i}`" class="deal-hints__note">{{ note }}</p>
      <p v-for="hint in hints" :key="`h${hint.id}`" class="deal-hints__hint">{{ hint.text }}</p>
    </div>
  </div>
</template>

<script>
import { reactive } from 'vue'
// Shared by every DealHints on the page (a cart page can have Cart Totals and Cart Summary, a
// phone-only and a desktop one): the first that is on this screen draws, like CreditBox.
const claims = reactive([])
let next = 0
</script>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * Deals (Qwoo_Deals) by the totals: the store's near-miss hints ("Add 1 more to get: 1+1") and
 * its notes (a typed code taken off because a deal doesn't go with codes), shown as the store
 * wrote them. Drawn in the browser only, once per page. `hints` / `notes`: useCartSummary's.
 */
defineProps({ hints: { type: Array, default: () => [] }, notes: { type: Array, default: () => [] } })
const me = ++next
const spot = ref(null)
const shown = () => !!spot.value && spot.value.getClientRects().length > 0
let frame = 0
// Safari had no requestAnimationFrame problem, but the check costs nothing on old browsers.
const raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16))
const caf = (id) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id))
function look() {
  caf(frame)
  frame = raf(() => {
    const c = claims.find((x) => x.me === me)
    if (c && c.vis !== shown()) c.vis = shown()
  })
}
onMounted(() => {
  claims.push({ me, vis: shown() })
  window.addEventListener('resize', look, { passive: true })
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', look)
  caf(frame)
  const i = claims.findIndex((c) => c.me === me)
  if (i >= 0) claims.splice(i, 1)
})
const owner = computed(() => {
  const best = claims.find((c) => c.vis) || claims[0]
  return best?.me === me
})
</script>

<style scoped>
.deal-hints { display: grid; gap: 6px; margin: 8px 0; }
.deal-hints__hint, .deal-hints__note { margin: 0; padding: 8px 12px; border-radius: 10px; font-size: 13.5px; line-height: 1.45; }
.deal-hints__hint { background: color-mix(in srgb, var(--q-secondary) 10%, transparent); }
.deal-hints__note { background: color-mix(in srgb, currentColor 7%, transparent); }
</style>
