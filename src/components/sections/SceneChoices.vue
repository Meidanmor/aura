<template>
  <!-- Progress "Names to choose from" of a scroll story: a question that stays, and one name per step to tap (scroll-scene.js drawChapters marks the one that's on). -->
  <div class="sb-choices" :style="vars">
    <h2 v-if="title" class="sb-choices__title" dir="auto">{{ title }}</h2>
    <div class="sb-choices__names" role="group" :aria-label="title || t('Choose')">
      <button v-for="c in list" :key="c.step" type="button" :data-step="c.step" :data-ink="c.ink || undefined" :class="{ on: c.step === 0 }" :aria-current="c.step === 0 ? 'step' : undefined" @click="go(c.step, $event)">{{ c.name }}</button>
    </div>
    <span class="sb-choices__shade" aria-hidden="true" />
  </div>
</template>

<script setup>
/** One line per step: a name, and after "|" the colour of these words at that step ("Filter | #1c130c"). */
import { computed } from 'vue'
import { t } from 'src/i18n/index.js'
import { setResponsiveVar, toCssLength } from 'src/composables/useSectionStyle.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'

const props = defineProps({
  names: { type: String, default: '' },
  title: { type: String, default: '' },
  size: { type: [String, Object], default: '' },
  steps: { type: Number, default: 4 },
})
const list = computed(() => String(props.names || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(0, props.steps).map((line, step) => {
  const [name, ink = ''] = line.split('|').map((x) => x.trim())
  return { step, name: name === '-' ? '' : name, ink: /^(#[0-9a-f]{3,8}|global:[a-z_]+)$/i.test(ink) ? resolveGlobalColor(ink) : '' }
}).filter((c) => c.name))
const vars = computed(() => {
  const v = {}
  if (list.value[0]?.ink) v['--ch-ink'] = list.value[0].ink
  setResponsiveVar(v, '--ch-size', props.size, toCssLength)
  return v
})

function go(step, e) {
  const nav = e.currentTarget.closest('.sb-choices')
  const s = nav.closest('.sb-scene')?.__scScene
  if (!s) return
  const to = step / props.steps
  // The one next to it: the story travels there. Farther: lights out, and on again there (the film would race past the ones between).
  if (Math.abs(to - s.progress()) * props.steps <= 1.5) return s.goTo(to)
  const shade = nav.querySelector('.sb-choices__shade')
  shade.classList.add('on')
  setTimeout(() => { s.goTo(to); setTimeout(() => shade.classList.remove('on'), 160) }, 300)
}
</script>
