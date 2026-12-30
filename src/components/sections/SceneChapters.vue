<template>
  <!-- Progress "Chapters with names" of a scroll story (scroll-scene.js drawChapters moves it). -->
  <nav class="sb-chapters" :aria-label="title || t('Chapters')">
    <p v-if="title" class="sb-chapters__title" aria-hidden="true">{{ title }}</p>
    <span class="sb-chapters__count" aria-hidden="true"><b class="sb-chapters__no">00</b> / {{ two(named) }}</span>
    <div class="sb-chapters__rail">
      <i class="sb-chapters__fill" aria-hidden="true" />
      <template v-for="c in list" :key="c.step">
        <span v-if="c.group" class="sb-chapters__group" :style="{ '--at': c.step / (steps - 1 || 1) }" aria-hidden="true">{{ c.group }}</span>
        <button v-if="c.name" type="button" :data-step="c.step" :data-no="two(c.no)" :style="{ '--at': c.step / (steps - 1 || 1) }" @click="go(c.step, $event)">
          <i aria-hidden="true" /><small aria-hidden="true">{{ two(c.no) }}</small><span>{{ c.name }}</span>
        </button>
        <b v-else :data-step="c.step" :style="{ '--at': c.step / (steps - 1 || 1) }" aria-hidden="true" />
      </template>
    </div>
    <span class="sb-chapters__clock" aria-hidden="true">00:00:00:00</span>
    <button v-if="skip" type="button" class="sb-chapters__skip" @click="skipScene">
      <span>{{ skip }}</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 4 6 6 6-6M6 13l6 6 6-6" /></svg>
    </button>
  </nav>
</template>

<script setup>
/**
 * One line per step of the story: a name, "-" (a step with no name), and "# Group" before the first name of a group.
 */
import { computed } from 'vue'
import { t } from 'src/i18n/index.js'
import { skipScene } from 'src/utils/scroll-scene.js'

const props = defineProps({
  names: { type: String, default: '' },
  title: { type: String, default: '' },
  skip: { type: String, default: '' },
  steps: { type: Number, default: 4 },
})
const two = (n) => String(n).padStart(2, '0')
const list = computed(() => {
  const out = []
  let group = ''
  let no = 0
  for (const line of String(props.names || '').split(/\r?\n/)) {
    const text = line.trim()
    if (!text) continue
    if (text.startsWith('#')) { group = text.replace(/^#+\s*/, ''); continue }
    if (out.length >= props.steps) break
    const name = text === '-' ? '' : text
    if (name) no++
    out.push({ step: out.length, name, no, group: name ? group : '' })
    if (name) group = ''
  }
  return out
})
const named = computed(() => list.value.filter((c) => c.name).length)

const sceneOf = (e) => e.currentTarget.closest('.sb-scene')?.__scScene
function go(step, e) { sceneOf(e)?.goTo(step / props.steps) }
</script>
