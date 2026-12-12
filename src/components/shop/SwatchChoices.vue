<template>
  <div class="sw-choices" :class="`sw--${look}`" :role="multi ? 'group' : 'radiogroup'" :aria-label="label">
    <button
        v-for="o in options"
        :key="o.value"
        type="button"
        class="sw-choice"
        :class="{ 'is-on': isOn(o.value), 'no-color': !swatchStyle(o.swatch) }"
        :role="multi ? undefined : 'radio'"
        :aria-checked="multi ? undefined : (isOn(o.value) ? 'true' : 'false')"
        :aria-pressed="multi ? (isOn(o.value) ? 'true' : 'false') : undefined"
        :aria-label="o.count != null ? `${o.label} (${o.count})` : o.label"
        :title="o.label"
        :disabled="o.disable"
        @click="$emit('pick', o.value)"
    >
      <span class="sw-dot" :style="swatchStyle(o.swatch)" aria-hidden="true" />
      <span v-if="look !== 'dots' || !swatchStyle(o.swatch)" class="sw-name" aria-hidden="true">{{ o.label }}<template v-if="o.count != null">{{ ' ' }}<bdi>({{ o.count }})</bdi></template></span>
    </button>
  </div>
</template>

<script setup>
// Product options / filter values with colours, drawn as round swatches (src/utils/swatch.js).
// look: dots (circles; the name in the tooltip and the label above) / named (circles with the name
// under) / chips (buttons with a colour dot). A value without a colour shows its name.
import { swatchStyle } from 'src/utils/swatch.js'

const props = defineProps({
  options: { type: Array, default: () => [] },
  selected: { type: [String, Number, Array], default: null },
  look: { type: String, default: 'dots' },
  label: { type: String, default: '' },
  multi: { type: Boolean, default: false },
})
defineEmits(['pick'])
const isOn = (v) => (Array.isArray(props.selected) ? props.selected.includes(v) : props.selected === v)
</script>

<style scoped>
.sw-choices { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.sw-choice { display: inline-flex; align-items: center; gap: 6px; min-width: 44px; min-height: 44px; padding: 3px; border: 0; border-radius: 999px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.sw-dot { flex: none; width: 32px; height: 32px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .18); transition: box-shadow .15s; }
.sw-choice.no-color .sw-dot { display: none; }
.sw-choice.no-color { padding: 6px 14px; border: 1.5px solid rgba(0, 0, 0, .16); border: 1.5px solid color-mix(in srgb, currentColor 16%, transparent); }
.sw-choice.is-on .sw-dot { box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .18), 0 0 0 2px var(--sw-gap, #fff), 0 0 0 4px var(--pb-on, var(--q-secondary)); }
.sw-choice.no-color.is-on { border-color: var(--pb-on, var(--q-secondary)); }
.sw-choice:focus-visible { outline: 2px solid var(--pb-on, var(--q-secondary)); outline-offset: 2px; }
.sw-choice:disabled { cursor: not-allowed; opacity: .45; }
.sw-choice:disabled .sw-dot { background-image: linear-gradient(135deg, transparent calc(50% - 1px), currentColor calc(50% - 1px), currentColor calc(50% + 1px), transparent calc(50% + 1px)) !important; }
.sw-choice:disabled .sw-name { text-decoration: line-through; }
.sw--named .sw-choice:not(.no-color) { flex-direction: column; width: 72px; border-radius: 12px; padding: 4px 2px; font-size: .8em; text-align: center; line-height: 1.2; }
.sw--chips .sw-choice { padding: 6px 14px 6px 10px; border: 1.5px solid rgba(0, 0, 0, .16); border: 1.5px solid color-mix(in srgb, currentColor 16%, transparent); border-radius: var(--pb-radius, 12px); font-weight: 600; }
.sw--chips .sw-dot { width: 18px; height: 18px; }
.sw--chips .sw-choice.is-on { border-color: var(--pb-on, var(--q-secondary)); box-shadow: inset 0 0 0 1px var(--pb-on, var(--q-secondary)); }
.sw--chips .sw-choice.is-on .sw-dot { box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .18); }
</style>
