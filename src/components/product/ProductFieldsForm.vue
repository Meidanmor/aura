<template>
  <!-- Questions for the shopper (src/utils/product-fields.js): plain form controls, drawn the same on the server. -->
  <div v-if="pf.list.value.length" class="pf" :class="{ 'pf--compact': compact }">
    <div v-for="f in pf.list.value" :key="f.id" class="pf__q" :class="{ 'is-bad': pf.s.errors[f.id] }" :data-field-q="f.id">
      <template v-if="f.type === 'qty'">
        <!-- Choose with quantities: compact tiles (a tap adds one), the counter stays in view while scrolling. -->
        <div :id="fid(f.id) + '-l'" class="pf-qty__head" :class="{ 'is-full': pf.picksOf(f) && total(f) >= Number(f.max) }">
          <div class="pf-qty__row">
            <span class="pf__label pf-qty__label">{{ f.label }}<span v-if="f.required" class="pf__req" aria-hidden="true"> *</span><span v-else class="pf__opt">{{ ' ' + t('(optional)') }}</span></span>
            <span class="pf-qty__count" dir="ltr" aria-live="polite">{{ total(f) }} / {{ f.max }}</span>
          </div>
          <div class="pf-qty__bar" aria-hidden="true"><span :style="{ width: Math.min(100, total(f) / Number(f.max) * 100) + '%' }" /></div>
          <div class="pf-qty__row pf-qty__tools">
            <span class="pf-qty__hint">{{ total(f) >= Number(f.max) ? t('The box is full.') : t('{n} left', { n: Number(f.max) - total(f) }) }}<template v-if="Number(f.per)"> · {{ t('Up to {n} of each', { n: f.per }) }}</template></span>
            <span class="pf-qty__btns">
              <button v-if="f.fill !== false && total(f) < Number(f.max)" type="button" class="pf__link" @click="pf.fillRest(f)">{{ t('Fill the rest for me') }}</button>
              <button v-if="total(f)" type="button" class="pf__link" @click="pf.clearPicks(f)">{{ t('Clear') }}</button>
            </span>
          </div>
        </div>
        <div class="pf-qty__grid" role="group" :aria-labelledby="fid(f.id) + '-l'" :aria-describedby="describedBy(f)">
          <div v-for="o in f.options" :key="o.id" class="pf-qty__tile" :class="{ 'is-on': count(f, o), 'is-out': o.out }">
            <button
                type="button"
                class="pf-qty__add"
                :aria-disabled="pf.canAdd(f, o) ? null : 'true'"
                :aria-label="o.out ? t('{name}: sold out', { name: o.label }) : t('Add {name} ({n} chosen)', { name: o.label, n: count(f, o) })"
                @click="pf.canAdd(f, o) && pf.plus(f, o)"
            >
              <span class="pf-qty__pic" :style="picStyle(o)" aria-hidden="true" />
              <span class="pf-qty__name">{{ o.label }}</span>
              <span v-if="o.out" class="pf-qty__out">{{ t('Sold out') }}</span>
            </button>
            <template v-if="count(f, o)">
              <span class="pf-qty__n" aria-hidden="true">{{ count(f, o) }}</span>
              <button type="button" class="pf-qty__minus" :aria-label="t('One less {name}', { name: o.label })" @click="pf.minus(f, o)">−</button>
            </template>
          </div>
        </div>
      </template>
      <template v-else-if="f.type === 'checkbox'">
        <label class="pf__check">
          <input
              :id="fid(f.id)"
              type="checkbox"
              :checked="!!pf.s.answers[f.id]"
              :aria-describedby="describedBy(f)"
              :aria-invalid="pf.s.errors[f.id] ? 'true' : undefined"
              @change="pf.set(f, $event.target.checked)"
          >
          <span>{{ f.label }}<span v-if="f.required" class="pf__req" aria-hidden="true"> *</span><span v-if="Number(f.price) > 0" class="pf__plus"> (+{{ money(f.price) }})</span></span>
        </label>
      </template>
      <template v-else>
        <label v-if="f.type !== 'choice' || f.display !== 'buttons'" class="pf__label" :for="fid(f.id)">
          {{ f.label }}<span v-if="f.required" class="pf__req" aria-hidden="true"> *</span><span v-else class="pf__opt">{{ ' ' + t('(optional)') }}</span>
          <span v-if="f.type !== 'choice' && Number(f.price) > 0" class="pf__plus"> (+{{ money(f.price) }})</span>
        </label>
        <div v-else :id="fid(f.id) + '-l'" class="pf__label">{{ f.label }}<span v-if="f.required" class="pf__req" aria-hidden="true"> *</span><span v-else class="pf__opt">{{ ' ' + t('(optional)') }}</span></div>

        <input
            v-if="f.type === 'text'"
            :id="fid(f.id)"
            class="pf__input"
            type="text"
            :maxlength="f.max || 100"
            :placeholder="f.placeholder || ''"
            :value="pf.s.answers[f.id] || ''"
            :aria-required="f.required ? 'true' : undefined"
            :aria-invalid="pf.s.errors[f.id] ? 'true' : undefined"
            :aria-describedby="describedBy(f)"
            @input="pf.set(f, $event.target.value)"
        >
        <textarea
            v-else-if="f.type === 'textarea'"
            :id="fid(f.id)"
            class="pf__input"
            rows="3"
            :maxlength="f.max || 500"
            :placeholder="f.placeholder || ''"
            :value="pf.s.answers[f.id] || ''"
            :aria-required="f.required ? 'true' : undefined"
            :aria-invalid="pf.s.errors[f.id] ? 'true' : undefined"
            :aria-describedby="describedBy(f)"
            @input="pf.set(f, $event.target.value)"
        />
        <input
            v-else-if="f.type === 'date'"
            :id="fid(f.id)"
            class="pf__input"
            type="date"
            :value="pf.s.answers[f.id] || ''"
            :aria-required="f.required ? 'true' : undefined"
            :aria-invalid="pf.s.errors[f.id] ? 'true' : undefined"
            :aria-describedby="describedBy(f)"
            @input="pf.set(f, $event.target.value)"
        >
        <select
            v-else-if="f.type === 'choice' && f.display !== 'buttons'"
            :id="fid(f.id)"
            class="pf__input"
            :value="pf.s.answers[f.id] || ''"
            :aria-required="f.required ? 'true' : undefined"
            :aria-invalid="pf.s.errors[f.id] ? 'true' : undefined"
            :aria-describedby="describedBy(f)"
            @change="pf.set(f, $event.target.value)"
        >
          <option value="">{{ t('Choose…') }}</option>
          <option v-for="o in f.options" :key="o.id" :value="o.id">{{ o.label }}{{ Number(o.price) > 0 ? ` (+${money(o.price)})` : '' }}</option>
        </select>
        <div
            v-else-if="f.type === 'choice'"
            class="pf__choices"
            role="radiogroup"
            :aria-labelledby="fid(f.id) + '-l'"
            :aria-describedby="describedBy(f)"
        >
          <button
              v-for="o in f.options"
              :key="o.id"
              type="button"
              role="radio"
              class="pf__choice"
              :class="{ 'is-on': pf.s.answers[f.id] === o.id }"
              :aria-checked="pf.s.answers[f.id] === o.id ? 'true' : 'false'"
              @click="chooseOption(f, o)"
          >{{ o.label }}<span v-if="Number(o.price) > 0" class="pf__plus"> +{{ money(o.price) }}</span></button>
        </div>
        <div v-else-if="f.type === 'file'" class="pf__file">
          <template v-if="pf.s.answers[f.id] || pf.s.files[f.id]?.uploading">
            <span class="pf__fname">{{ pf.s.files[f.id]?.uploading ? t('Uploading…') : pf.s.files[f.id]?.name }}</span>
            <button v-if="!pf.s.files[f.id]?.uploading" type="button" class="pf__link" @click="pf.clearFile(f)">{{ t('Remove') }}</button>
          </template>
          <label v-else class="pf__pick">
            <input
                :id="fid(f.id)"
                type="file"
                class="pf__fileinput"
                :accept="acceptOf(f)"
                :aria-describedby="describedBy(f)"
                @change="onFile(f, $event)"
            >
            <span>{{ f.accept === 'pdf' ? t('Choose a PDF') : f.accept === 'image' ? t('Choose a photo') : t('Choose a photo or PDF') }}</span>
          </label>
        </div>
      </template>
      <div v-if="f.help || f.type === 'file'" :id="fid(f.id) + '-h'" class="pf__help">
        {{ f.help }}<template v-if="f.type === 'file'">{{ f.help ? ' · ' : '' }}{{ t('Up to {n} MB', { n: f.max || 3 }) }}</template>
      </div>
      <div v-if="pf.s.errors[f.id] || pf.s.files[f.id]?.error" :id="fid(f.id) + '-e'" class="pf__err" role="alert">{{ pf.s.errors[f.id] || pf.s.files[f.id]?.error }}</div>
    </div>
    <!-- eslint-disable-next-line vue/no-v-html -- built from the store's numbers, escaped -->
    <div v-if="pf.extra.value > 0 && basePrice !== null" class="pf__total" aria-live="polite" v-html="t('Price with your choices: {price}', { price: money(Number(basePrice) + pf.extra.value) })" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { t } from 'src/i18n/index.js'
import { formatStoreAmount } from 'src/utils/formatters.js'
import { useFieldIds } from 'src/utils/field-id.js'
import { picksTotal } from 'src/utils/product-fields.js'

/**
 * The questions a product asks the shopper before Add to cart (useProductFields' state `pf`),
 * on the product page (Add To Cart block) and in the options popup from product cards.
 * `basePrice`: the price the shopper would pay without extras (minor units), for the total line.
 */
const props = defineProps({
  pf: { type: Object, required: true },
  prices: { type: Object, default: null },
  basePrice: { type: [String, Number], default: null },
  compact: { type: Boolean, default: false },
})
const fid = useFieldIds()
const money = (minor) => formatStoreAmount(props.prices || {}, minor)
const describedBy = (f) => [f.help || f.type === 'file' ? fid(f.id) + '-h' : '', props.pf.s.errors[f.id] ? fid(f.id) + '-e' : ''].filter(Boolean).join(' ') || undefined
const acceptOf = (f) => (f.accept === 'pdf' ? 'application/pdf,.pdf' : f.accept === 'image' ? 'image/jpeg,image/png,image/webp' : 'image/jpeg,image/png,image/webp,application/pdf,.pdf')
const basePrice = computed(() => (props.basePrice === '' || props.basePrice === undefined ? null : props.basePrice))

const total = (f) => picksTotal(props.pf.picksOf(f))
const count = (f, o) => Number(props.pf.picksOf(f)[o.id]) || 0
const picStyle = (o) => (o.image ? { backgroundImage: `url("${o.image}")` } : o.color ? { background: o.color } : {})

function chooseOption(f, o) {
  // A second tap takes an optional choice off.
  props.pf.set(f, props.pf.s.answers[f.id] === o.id && !f.required ? '' : o.id)
}
function onFile(f, e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  props.pf.upload(f, file)
}
</script>

<style scoped>
.pf { display: grid; gap: 14px; margin-bottom: 16px; }
.pf--compact { gap: 10px; margin-bottom: 0; }
.pf__label { display: block; font-size: 14px; font-weight: 600; margin-bottom: 6px; }
.pf__req { color: var(--q-negative, #c10015); }
.pf__opt { font-weight: 400; opacity: .65; font-size: 13px; }
.pf__plus { font-weight: 500; opacity: .8; }
.pf__input { display: block; width: 100%; box-sizing: border-box; min-height: 44px; padding: 10px 12px; border: 1.5px solid rgba(0, 0, 0, .2); border: 1.5px solid color-mix(in srgb, currentColor 22%, transparent); border-radius: 10px; background: transparent; color: inherit; font: inherit; font-size: 16px; }
.pf__input:focus { outline: 2px solid var(--q-secondary); outline-offset: 1px; border-color: var(--q-secondary); }
textarea.pf__input { resize: vertical; min-height: 80px; }
select.pf__input option { color: #111; background: #fff; }
.pf__q.is-bad .pf__input, .pf__q.is-bad .pf__pick { border-color: var(--q-negative, #c10015); }
.pf__choices { display: flex; flex-wrap: wrap; gap: 8px; }
.pf__choice { min-height: 40px; border: 1.5px solid rgba(0, 0, 0, .2); border: 1.5px solid color-mix(in srgb, currentColor 22%, transparent); background: transparent; color: inherit; border-radius: 999px; padding: 6px 14px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.pf__choice:hover { border-color: currentColor; }
.pf__choice.is-on { background: var(--q-secondary); border-color: var(--q-secondary); color: var(--q-primary, #fff); }
.pf__check { display: flex; gap: 10px; align-items: flex-start; font-size: 14px; font-weight: 600; cursor: pointer; }
.pf__check input { width: 20px; height: 20px; margin: 1px 0 0; accent-color: var(--q-secondary); flex: none; }
.pf__file { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; min-height: 44px; }
.pf__fname { font-weight: 600; overflow-wrap: anywhere; }
.pf__pick { position: relative; display: inline-flex; align-items: center; min-height: 44px; padding: 8px 16px; border: 1.5px dashed rgba(0, 0, 0, .3); border: 1.5px dashed color-mix(in srgb, currentColor 35%, transparent); border-radius: 10px; cursor: pointer; font-weight: 600; }
.pf__pick:focus-within { outline: 2px solid var(--q-secondary); outline-offset: 1px; }
.pf__fileinput { position: absolute; inset: 0; opacity: 0; width: 100%; cursor: pointer; }
.pf__link { border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; padding: 4px 0; }
.pf__help { margin-top: 4px; font-size: 13px; opacity: .7; }
.pf__err { margin-top: 4px; font-size: 13px; color: var(--q-negative, #c10015); font-weight: 600; }
.pf__total { font-weight: 700; }
/* Choose with quantities */
.pf-qty__head { position: sticky; top: var(--qwoo-header-stuck, 0px); z-index: 3; background: var(--q-primary, #fff); padding: 8px 0 8px; margin-bottom: 6px; box-shadow: 0 6px 8px -8px rgba(0, 0, 0, .25); }
.pf-qty__row { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.pf-qty__label { margin: 0; }
.pf-qty__count { font-weight: 700; font-size: 15px; font-variant-numeric: tabular-nums; white-space: nowrap; }
/* Inside a popup or drawer (product options window) the page header isn't above it: stick to the top of the window. */
.q-dialog .pf-qty__head, .q-drawer .pf-qty__head, .quick-options .pf-qty__head { top: 0; }
.pf-qty__head.is-full .pf-qty__count { color: var(--q-positive, #21ba45); }
.pf-qty__bar { height: 5px; border-radius: 99px; margin: 6px 0 4px; background: color-mix(in srgb, currentColor 12%, transparent); overflow: hidden; }
.pf-qty__bar span { display: block; height: 100%; border-radius: inherit; background: var(--q-secondary); transition: width .2s; }
.pf-qty__hint { font-size: 12px; opacity: .75; }
.pf-qty__btns { display: flex; gap: 12px; font-size: 13px; }
.pf-qty__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 6px; }
.pf-qty__tile { position: relative; min-width: 0; }
.pf-qty__add { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; height: 100%; padding: 6px 2px 5px; border: 1.5px solid color-mix(in srgb, currentColor 14%, transparent); border-radius: 10px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.pf-qty__tile.is-on .pf-qty__add { border-color: var(--q-secondary); background: color-mix(in srgb, var(--q-secondary) 8%, transparent); }
/* aria-disabled, not disabled: Quasar fades every [disabled] with !important, which faded the chosen tiles too. */
.pf-qty__add[aria-disabled] { cursor: default; }
.pf-qty__tile:not(.is-on):not(.is-out) .pf-qty__add[aria-disabled] { opacity: .55; }
.pf-qty__tile.is-out .pf-qty__add { opacity: .45; }
.pf-qty__add:focus-visible { outline: 2px solid var(--q-secondary); outline-offset: 1px; }
.pf-qty__pic { width: 40px; height: 40px; border-radius: 50%; flex: none; background: color-mix(in srgb, currentColor 10%, transparent) center / cover no-repeat; }
.pf-qty__name { font-size: 12px; line-height: 1.2; text-align: center; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.pf-qty__out { font-size: 11px; opacity: .8; }
.pf-qty__n { position: absolute; top: 3px; inset-inline-start: 3px; min-width: 20px; height: 20px; padding: 0 5px; box-sizing: border-box; border-radius: 99px; background: var(--q-secondary); color: var(--q-primary, #fff); font-size: 12px; font-weight: 700; line-height: 20px; text-align: center; pointer-events: none; }
.pf-qty__minus { position: absolute; top: 0; inset-inline-end: 0; width: 28px; height: 28px; border: 0; border-radius: 50%; background: transparent; color: inherit; font: inherit; font-size: 18px; font-weight: 700; line-height: 1; cursor: pointer; }
.pf-qty__minus:focus-visible { outline: 2px solid var(--q-secondary); }
@media (min-width: 600px) { .pf-qty__grid { grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); } .pf-qty__pic { width: 48px; height: 48px; } }
</style>
