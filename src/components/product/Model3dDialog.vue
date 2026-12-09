<template>
  <!-- Only in the browser: a Teleport in the server HTML broke the product page's hydration (blank page). -->
  <Teleport v-if="mounted" to="body">
    <div v-if="open" class="m3dlg" @click.self="close" @pointerdown.stop>
      <div ref="boxEl" class="m3dlg-box">
        <div class="m3dlg-head">
          <b class="m3dlg-name">{{ name }}</b>
          <button type="button" class="m3dlg-x" :aria-label="t('Close')" @click="close">×</button>
        </div>
        <div ref="hostEl" class="m3dlg-view">
          <img v-if="poster" class="m3dlg-poster" :class="{ gone: ready }" :src="poster" alt="" aria-hidden="true" />
          <span v-if="failed" class="m3dlg-fail">{{ t('The 3D model couldn\'t load.') }}</span>
        </div>
        <p class="m3dlg-hint">{{ t('Drag to turn it, pinch or scroll to zoom.') }}</p>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { t } from 'src/i18n/index.js'
import { trapFocus } from 'src/utils/focus-trap.js'
import { loadModelViewer, createModelViewer } from 'src/utils/model-viewer.js'

/**
 * Product Photos → "View in 3D" (2026-12-07): the product's model (product.model_3d { url, poster }) in a window over
 * the page; shoppers turn and zoom it. "See it in your room" (AR) only with the block's switch (off by default).
 */
const props = defineProps({
  src: { type: String, default: '' },
  poster: { type: String, default: '' },
  name: { type: String, default: '' },
  ar: { type: Boolean, default: false },
})
const mounted = ref(false)
onMounted(() => { mounted.value = true })
const open = ref(false)
const ready = ref(false)
const failed = ref(false)
const boxEl = ref(null)
const hostEl = ref(null)
let mv = null
let release = null

async function show() {
  if (open.value || !props.src) return
  open.value = true
  ready.value = false
  failed.value = false
  await nextTick()
  release = trapFocus(boxEl.value, { label: props.name ? t('{name} in 3D', { name: props.name }) : t('3D model'), onEscape: close })
  const ok = await loadModelViewer()
  if (!open.value) return
  if (!ok || !hostEl.value) { failed.value = true; return }
  mv = createModelViewer(hostEl.value, {
    src: props.src,
    alt: props.name ? t('{name} in 3D', { name: props.name }) : t('3D model'),
    controls: true,
    autoRotate: !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    ar: props.ar,
    arLabel: t('See it in your room'),
  })
  mv.addEventListener('load', () => { ready.value = true })
  mv.addEventListener('error', () => { failed.value = true })
}
function close() {
  if (!open.value) return
  mv?.remove()
  mv = null
  open.value = false
  release?.()
  release = null
}
onBeforeUnmount(close)
defineExpose({ show, close })
</script>

<style>
.m3dlg { position: fixed; inset: 0; z-index: 6000; display: grid; place-items: center; padding: 16px; background: rgba(0, 0, 0, .55); }
.m3dlg-box {
  width: min(920px, 100%); height: min(720px, 100%); display: flex; flex-direction: column; border-radius: 18px; overflow: hidden;
  background: var(--q-light-page, #fff); color: var(--q-dark-page, #1d1d1d);
}
.m3dlg-head { display: flex; align-items: center; gap: 12px; padding: 10px 12px 10px 18px; }
.m3dlg-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.m3dlg-x { border: 0; background: none; color: inherit; font-size: 28px; line-height: 1; cursor: pointer; padding: 4px 10px; border-radius: 8px; }
.m3dlg-x:focus-visible { outline: 2px solid var(--q-secondary); }
.m3dlg-view { position: relative; flex: 1; min-height: 0; }
.m3dlg-view model-viewer { display: block; width: 100%; height: 100%; --poster-color: transparent; }
.m3dlg-poster { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; transition: opacity .4s; pointer-events: none; }
.m3dlg-poster.gone { opacity: 0; }
.m3dlg-fail { position: absolute; inset: 0; display: grid; place-items: center; opacity: .7; }
.m3dlg .m3d-ar {
  position: absolute; inset-block-end: 14px; inset-inline-end: 14px; border: 0; border-radius: 99px; padding: 9px 16px;
  background: #fff; color: #1d1d1d; font: inherit; font-weight: 600; font-size: 14px; cursor: pointer; box-shadow: 0 6px 18px -8px rgba(0, 0, 0, .4);
}
.m3dlg-hint { margin: 0; padding: 8px 18px 12px; font-size: 13px; opacity: .65; text-align: center; }
@media (max-width: 767px) {
  .m3dlg { padding: 0; }
  .m3dlg-box { width: 100%; height: 100%; border-radius: 0; }
}
</style>
