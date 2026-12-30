<template>
  <!-- "Skip Button Text" of a scroll story: past the story, to the next section. scroll-scene.js shows it (is-on). -->
  <button type="button" class="sb-scene-skip" @click="skipScene">
    <span>{{ text }}</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 4 6 6 6-6M6 13l6 6 6-6" /></svg>
  </button>
</template>

<script setup>
import { skipScene } from 'src/utils/scroll-scene.js'

defineProps({ text: { type: String, required: true } })
</script>
