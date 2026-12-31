<template>
  <!-- Tab Style "Pictures that open" (2026-12-30): tall pictures side by side, the open one is wide; phones: cards to swipe. -->
  <div
      v-if="items.length && strips"
      ref="root"
      class="tabs-strips"
      :style="cssVars"
      :data-n="items.length"
      @pointerenter="hold(true)"
      @pointerleave="hold(false)"
      @focusin="hold(true)"
      @focusout="hold(false)"
  >
    <div ref="row" class="tabs-strips__row" @scroll.passive="onRow">
      <div v-for="(item, idx) in items" :key="idx" class="tabs-strips__item" :class="{ 'is-active': idx === active }">
        <div class="tabs-strips__in"><SectionTemplate v-if="item.section" :data="item.section" :page="page" nested /><div v-else class="tabs-strips__text" v-html="sanitizeBuilderHtml(item.content)" /></div>
        <button type="button" class="tabs-strips__open" :aria-expanded="idx === active ? 'true' : 'false'" :aria-label="item.title" :tabindex="idx === active ? -1 : 0" @click="pick(idx)">
          <img v-if="info(item).image" :src="info(item).image" alt="" class="tabs-strips__icon" loading="lazy">
          <span class="tabs-strips__name" aria-hidden="true">{{ item.title }}</span>
          <span v-if="d.numbers" class="tabs-strips__no" aria-hidden="true">{{ two(idx + 1) }}</span>
        </button>
        <span class="tabs-strips__top" aria-hidden="true"><small v-if="d.numbers" dir="ltr">{{ two(idx + 1) }} / {{ two(items.length) }}</small><img v-if="info(item).image" :src="info(item).image" alt="" loading="lazy"></span>
        <span v-if="autoOn && idx === active" :key="'bar' + active" class="tabs-strips__bar" :class="{ held }" aria-hidden="true"><i /></span>
      </div>
    </div>
    <div class="tabs-strips__dots" role="group" :aria-label="t('Slides')">
      <button v-for="(item, idx) in items" :key="idx" type="button" :class="{ on: idx === active }" :aria-label="item.title" :aria-current="idx === active ? 'true' : undefined" @click="toCard(idx)" />
    </div>
  </div>
  <div
      v-else-if="items.length"
      ref="root"
      :data-no-drawer-swipe="moves && d.arrows ? '' : null"
      class="tabs-block"
      :class="[looks, `tabs-block--${d.style || 'underline'}`, { 'tabs-block--accordion-m': d.mobile_display !== 'tabs' && !single, 'tabs-block--single': single, 'tabs-block--plus': d.phone_mark === 'plus', 'tabs-block--few': few, 'tabs-block--sections': fromBlocks }, alignClasses]"
      :style="cssVars"
  >
    <div v-if="groups.length > 1" class="tabs-block__filters" role="group" :aria-label="t('Filter')">
      <button v-for="g in ['', ...groups]" :key="g" type="button" :class="{ on: g === group }" :aria-pressed="g === group ? 'true' : 'false'" @click="setGroup(g)">{{ g || d.all_label || t('All') }}<small>{{ g ? items.filter((i) => info(i).group === g).length : items.length }}</small></button>
    </div>
    <div v-if="!single" class="tabs-block__bar">
    <div ref="list" class="tabs-block__list" role="tablist" :aria-orientation="d.tabs_place === 'side' ? 'vertical' : undefined" @keydown="onKeydown">
      <button
          v-for="(item, idx) in items"
          :id="`${uid}-tab-${idx}`"
          :key="idx"
          ref="tabRefs"
          type="button"
          role="tab"
          class="tabs-block__tab"
          v-bind="tabText"
          :class="{ 'is-active': idx === active }"
          :aria-selected="idx === active ? 'true' : 'false'"
          :aria-controls="`${uid}-panel-${idx}`"
          :tabindex="idx === active ? 0 : -1"
          v-show="shown.includes(idx)"
          @click="pick(idx)"
      >
        <img v-if="info(item).image && d.style === 'pictures'" :src="info(item).image" alt="" loading="lazy">
        <small v-if="d.numbers" aria-hidden="true">{{ two(idx + 1) }}</small>
        <span>{{ item.title }}</span>
      </button>
    </div>
    <div v-if="d.arrows && shown.length > 1" class="tabs-block__arrows">
      <button type="button" :aria-label="t('Previous')" @click="go(-1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" /></svg></button>
      <button type="button" :aria-label="t('Next')" @click="go(1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5" /></svg></button>
    </div>
    </div>
    <div class="tabs-block__stage" @touchstart.passive="onTouch" @touchend.passive="onTouch">

    <div
        v-for="(item, idx) in items"
        :key="idx"
        class="tabs-block__item"
        :class="{ 'is-active': idx === active, 'is-open': openItems.has(idx), 'was-active': idx === before, 'is-later': few && idx >= first }"
        :inert="moves && idx !== active && (d.mobile_display === 'tabs' || single) ? true : undefined"
    >
      <!-- Accordion header: only visible on mobile in accordion mode. -->
      <button
          v-if="!single"
          type="button"
          class="tabs-block__acc-header"
          v-bind="tabText"
          :aria-expanded="openItems.has(idx) ? 'true' : 'false'"
          :aria-controls="`${uid}-panel-${idx}`"
          @click="toggle(idx)"
      >
        <small v-if="d.numbers" aria-hidden="true">{{ two(idx + 1) }}</small>
        <span class="tabs-block__acc-title">{{ item.title }}</span>
        <span class="tabs-block__chevron" aria-hidden="true" />
      </button>
      <!-- "Blocks" content: the tab's own section (its name is the tab's title). -->
      <div
          v-if="item.section"
          :id="`${uid}-panel-${idx}`"
          class="tabs-block__panel"
          :role="single ? undefined : 'tabpanel'"
          :aria-labelledby="single ? undefined : `${uid}-tab-${idx}`"
      >
        <SectionTemplate :data="item.section" :page="page" nested />
      </div>
      <div
          v-else
          :id="`${uid}-panel-${idx}`"
          class="tabs-block__panel"
          v-bind="contentText"
          role="tabpanel"
          :aria-labelledby="`${uid}-tab-${idx}`"
          tabindex="0"
          v-html="sanitizeBuilderHtml(item.content)"
      />
    </div>
    </div>
    <button v-if="few" type="button" class="tabs-block__more" @click="showAll">{{ d.phone_more || t('Show more') }}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { sanitizeBuilderHtml } from 'src/utils/sanitizeHtml.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { inkOn } from 'src/utils/on-color.js'
import { asResponsive, alignToFlex } from 'src/composables/useSectionStyle.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
// Tabs built from blocks draw their sections like any section (it renders this block too:
// used only while rendering, so the two files importing each other is fine).
import SectionTemplate from 'components/sections/SectionTemplate.vue'

const props = defineProps({
  data: { type: Object, required: true },
  blockId: { type: String, default: '' },
  page: { type: String, default: 'home' },
})

const d = computed(() => props.data.data || {})
// "Tab Content: Blocks": each tab is an inner section in the block's `blocks`, titled by its name.
const fromBlocks = computed(() => d.value.content_type === 'blocks')
const items = computed(() => (fromBlocks.value
  ? (props.data.blocks || []).filter((s) => s && s.enabled !== false && String(s.label || '').trim()).map((s) => ({ title: s.label, section: s }))
  : (d.value.items || []).filter((i) => i.title)))
// One tab built from blocks: just its content, no tab bar.
const single = computed(() => fromBlocks.value && items.value.length === 1)
const uid = computed(() => `tabs-${props.blockId}`)

// Tab titles keep their active / pill colors: their color stays the block's --tb-text.
const tabText = computed(() => textStyle(d.value, tsKeys('tab', { color: null })))
const contentText = computed(() => textStyle(d.value, tsKeys('content', { color: null })))

const active = ref(0)
const openItems = reactive(new Set(props.data.data?.phone_closed ? [] : [0]))
// Phones, as an accordion: only the first few, and a button for the rest.
const first = computed(() => Math.max(0, Number(d.value.phone_first) || 0))
const all = ref(false)
const few = computed(() => first.value > 0 && !all.value && d.value.mobile_display !== 'tabs' && items.value.length > first.value)
function showAll() {
  all.value = true
  nextTick(() => root.value?.querySelectorAll('.tabs-block__acc-header')[first.value]?.focus({ preventScroll: true }))
}
const tabRefs = ref([])

watch(() => items.value.length, (n) => { if (active.value >= n) active.value = 0 })

function select(idx) {
  if (idx === active.value) return
  before.value = active.value
  way.value = isRtl() ? -1 : 1 // chosen by a tap: the picture always rides to the left (a vehicle seen from its left side goes forward); a swipe follows the finger
  active.value = idx
}

/* ---------- Pictures as tabs, groups, arrows, pictures that open (2026-12-30) ---------- */
const { t } = useI18n()
const root = ref(null)
const list = ref(null)
const row = ref(null)
const before = ref(-1)
const way = ref(1)
const isRtl = () => !!root.value && getComputedStyle(root.value).direction === 'rtl'
const two = (n) => String(n).padStart(2, '0')
const strips = computed(() => d.value.style === 'strips')
// Each tab's picture and group are found by the tab's name, so moving tabs around keeps them right.
const infos = computed(() => Object.fromEntries((d.value.tab_info || []).filter((i) => i?.tab).map((i) => [String(i.tab).trim(), { image: i.image?.url || (typeof i.image === 'string' ? i.image : ''), group: String(i.group || '').trim() }])))
const info = (item) => infos.value[String(item.title).trim()] || {}
const groups = computed(() => [...new Set(items.value.map((i) => info(i).group).filter(Boolean))])
const group = ref('')
const shown = computed(() => items.value.map((i, n) => n).filter((n) => !group.value || info(items.value[n]).group === group.value))
const moves = computed(() => ['fade', 'slide'].includes(d.value.change) && !strips.value)
const looks = computed(() => [
  `tabs-block--at-${['below', 'side'].includes(d.value.tabs_place) ? d.value.tabs_place : 'above'}`,
  moves.value ? `tabs-block--moves tabs-block--${d.value.change}` : null,
  way.value < 0 ? 'is-back' : null,
  before.value < 0 ? 'is-first' : null,
])
function setGroup(g) {
  group.value = g
  if (!shown.value.includes(active.value) && shown.value.length) select(shown.value[0])
}
function pick(idx) {
  select(idx)
  // The chosen tab comes into view inside its own row (never moves the page).
  nextTick(() => {
    const l = list.value
    const b = l?.children[idx]
    if (!l || !b || l.scrollWidth <= l.clientWidth) return
    const r = b.getBoundingClientRect()
    const box = l.getBoundingClientRect()
    l.scrollBy({ left: r.left + r.width / 2 - box.left - box.width / 2, behavior: 'smooth' })
  })
}
function go(step, swiped) {
  const at = shown.value.indexOf(active.value)
  const n = shown.value.length
  pick(shown.value[(at + step + n) % n])
  if (swiped) way.value = step
}
// A sideways swipe on the open tab.
let touch = null
function onTouch(e) {
  if (!moves.value || !d.value.arrows) return
  const p = e.changedTouches[0]
  if (e.type === 'touchstart') { touch = e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null; return }
  if (!touch) return
  const dx = p.clientX - touch.x
  const dy = p.clientY - touch.y
  touch = null
  if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy) * 1.6) return
  go((dx < 0) !== isRtl() ? 1 : -1, true)
}
// Phones: the pictures are a row of cards; the one in the middle is the open one.
let rowRaf = 0
function onRow() {
  if (rowRaf) return
  rowRaf = requestAnimationFrame(() => {
    rowRaf = 0
    const el = row.value
    if (!el || el.scrollWidth <= el.clientWidth + 4) return
    const mid = el.getBoundingClientRect().left + el.clientWidth / 2
    let best = 0
    let near = Infinity
    ;[...el.children].forEach((c, i) => { const b = c.getBoundingClientRect(); const x = Math.abs(b.left + b.width / 2 - mid); if (x < near) { near = x; best = i } })
    active.value = best
  })
}
function toCard(idx) {
  const el = row.value
  const c = el?.children[idx]
  if (!c) return
  const b = c.getBoundingClientRect()
  el.scrollBy({ left: b.left + b.width / 2 - el.getBoundingClientRect().left - el.clientWidth / 2, behavior: 'smooth' })
}
// "Next by itself": only while the block is on screen, and it waits while the mouse or the keyboard is on it.
const held = ref(false)
const hold = (on) => { held.value = on }
const autoOn = ref(false)
let io = null
let timer = 0
let spent = 0
onMounted(() => {
  const secs = Math.min(30, Math.max(0, Number(d.value.seconds) || 0))
  if (!secs || !strips.value || typeof IntersectionObserver === 'undefined') return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || window.innerWidth < 768) return
  io = new IntersectionObserver(([e]) => {
    autoOn.value = e.isIntersecting
    clearInterval(timer)
    if (!e.isIntersecting) return
    timer = setInterval(() => {
      if (held.value) return
      spent += 200
      if (spent >= secs * 1000) select((active.value + 1) % items.value.length)
    }, 200)
  }, { threshold: 0.45 })
  io.observe(root.value)
})
watch(active, () => { spent = 0 })
// A name in Latin letters is written from the left, also in a Hebrew store.
onMounted(() => root.value?.querySelectorAll('.tabs-block--slide h3, :scope.tabs-block--slide h3').forEach((h) => { if (!/[\u0590-\u08FF]/.test(h.textContent)) h.dataset.latin = '' }))
onBeforeUnmount(() => { io?.disconnect(); clearInterval(timer); cancelAnimationFrame(rowRaf) })

function toggle(idx) {
  if (openItems.has(idx)) openItems.delete(idx)
  else openItems.add(idx)
  active.value = idx
}

// Arrow keys / Home / End move between tabs (WAI-ARIA tabs pattern).
function onKeydown(e) {
  const n = shown.value.length
  const rtl = getComputedStyle(e.currentTarget).direction === 'rtl' ? -1 : 1
  const keys = { ArrowRight: rtl, ArrowLeft: -rtl, ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }
  if (!(e.key in keys)) return
  e.preventDefault()
  const step = keys[e.key]
  const at = shown.value.indexOf(active.value)
  const next = shown.value[step === -Infinity ? 0 : step === Infinity ? n - 1 : (at + step + n) % n]
  select(next)
  tabRefs.value[next]?.focus()
}

const alignClasses = computed(() => {
  const a = asResponsive(d.value.alignment || 'left')
  return { 'tb-stretch-d': a.desktop === 'stretch', 'tb-stretch-t': a.tablet === 'stretch', 'tb-stretch-m': a.mobile === 'stretch' }
})

const cssVars = computed(() => {
  const vars = {}
  const a = asResponsive(d.value.alignment || 'left')
  vars['--tb-justify'] = alignToFlex(a.desktop) || 'flex-start'
  vars['--tb-justify-t'] = alignToFlex(a.tablet) || 'flex-start'
  vars['--tb-justify-m'] = alignToFlex(a.mobile) || 'flex-start'
  const activeColor = resolveGlobalColor(d.value.active_color)
  if (activeColor) vars['--tb-active'] = activeColor
  // Text on the active pill / box: readable on the owner's colour (was always white).
  const onActive = inkOn(d.value.active_color)
  if (onActive) vars['--tb-on'] = onActive
  const inv = inkOn(d.value.text_color)
  if (inv) vars['--tb-inv'] = inv
  const h = asResponsive(d.value.strip_height)
  const len = (v) => (typeof v === 'string' && /^\d+(\.\d+)?(px|vh|vw|rem|em)$/.test(v.trim()) ? v.trim() : '')
  if (len(h?.desktop)) vars['--tb-h'] = len(h.desktop)
  if (len(h?.tablet)) vars['--tb-h-t'] = len(h.tablet)
  if (len(h?.mobile)) vars['--tb-h-m'] = len(h.mobile)
  if (Number(d.value.seconds)) vars['--tb-secs'] = `${Number(d.value.seconds)}s`
  const text = resolveGlobalColor(d.value.text_color)
  if (text) vars['--tb-text'] = text
  const content = resolveGlobalColor(d.value.content_color)
  if (content) vars['--tb-content'] = content
  return vars
})
</script>

<style scoped>
.tabs-block__list {
  display: flex;
  gap: 4px;
  justify-content: var(--tb-justify, flex-start);
  overflow-x: auto;
  scrollbar-width: none;
}
.tabs-block__list::-webkit-scrollbar { display: none; }
.tabs-block__tab {
  flex: 0 0 auto;
  border: 0;
  background: none;
  padding: 12px 18px;
  cursor: pointer;
  font: inherit;
  font-weight: 600;
  color: var(--tb-text, inherit);
  opacity: 0.7;
  white-space: nowrap;
  transition: opacity 0.2s, color 0.2s, background 0.2s;
}
.tabs-block__tab:hover,
.tabs-block__tab.is-active { opacity: 1; }
.tabs-block__tab:focus-visible { outline: 2px solid var(--tb-active, currentColor); outline-offset: -2px; }

/* Styles */
.tabs-block--underline .tabs-block__list { border-bottom: 1px solid rgba(0, 0, 0, 0.12); border-bottom: 1px solid color-mix(in srgb, currentColor 12%, transparent); }
.tabs-block--underline .tabs-block__tab { border-bottom: 2px solid transparent; margin-bottom: -1px; }
.tabs-block--underline .tabs-block__tab.is-active { border-bottom-color: var(--tb-active, currentColor); color: var(--tb-active, inherit); }
.tabs-block--pills .tabs-block__tab { border-radius: 999px; }
.tabs-block--pills .tabs-block__tab.is-active { background: var(--tb-active, #333); color: var(--tb-on, #fff); }
.tabs-block--boxed .tabs-block__list { gap: 0; }
.tabs-block--boxed .tabs-block__tab { border: 1px solid rgba(0, 0, 0, 0.12); border: 1px solid color-mix(in srgb, currentColor 12%, transparent); margin-right: -1px; }
.tabs-block--boxed .tabs-block__tab.is-active { background: var(--tb-active, #333); border-color: var(--tb-active, #333); color: var(--tb-on, #fff); }

.tabs-block__panel {
  display: none;
  padding: 20px 0;
  color: var(--tb-content, inherit);
  line-height: 1.6;
}
.tabs-block__panel:focus-visible { outline: 2px solid var(--tb-active, currentColor); outline-offset: 2px; }
.tabs-block__panel :deep(p) { margin: 0 0 0.75em; }
.tabs-block__panel :deep(p:last-child) { margin-bottom: 0; }
.tabs-block__item.is-active .tabs-block__panel { display: block; }
.tabs-block__acc-header { display: none; }
/* Tabs built from blocks: the tab's section brings its own spacing; one tab shows just its content. */
.tabs-block--sections .tabs-block__panel { padding: 12px 0 0; line-height: inherit; }
.tabs-block--single .tabs-block__panel { display: block; padding: 0; }

@media (min-width: 1024px) {
  .tb-stretch-d .tabs-block__tab { flex: 1 1 0; }
}
@media (max-width: 1023px) {
  .tabs-block__list { justify-content: var(--tb-justify-t, var(--tb-justify, flex-start)); }
}
@media (min-width: 768px) and (max-width: 1023px) {
  .tb-stretch-t .tabs-block__tab { flex: 1 1 0; }
}
@media (max-width: 767px) {
  .tabs-block__list { justify-content: var(--tb-justify-m, var(--tb-justify-t, var(--tb-justify, flex-start))); }
  .tb-stretch-m .tabs-block__tab { flex: 1 1 0; }

  /* Accordion mode on mobile */
  .tabs-block--accordion-m .tabs-block__list { display: none; }
  .tabs-block--accordion-m .tabs-block__acc-header {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 0;
    border: 0;
    border-bottom: 1px solid rgba(0, 0, 0, 0.12); border-bottom: 1px solid color-mix(in srgb, currentColor 12%, transparent);
    background: none;
    font: inherit;
    font-weight: 600;
    text-align: left;
    color: var(--tb-text, inherit);
    cursor: pointer;
  }
  .tabs-block--accordion-m .tabs-block__item .tabs-block__panel { display: none; }
  .tabs-block--accordion-m .tabs-block__item.is-open .tabs-block__panel { display: block; padding: 12px 0 16px; }
  .tabs-block__chevron {
    width: 10px;
    height: 10px;
    border-right: 2px solid var(--tb-active, currentColor);
    border-bottom: 2px solid var(--tb-active, currentColor);
    transform: rotate(45deg);
    transition: transform 0.2s;
  }
  .tabs-block__item.is-open .tabs-block__chevron { transform: rotate(-135deg); }
}

/* ---------- Looks of 2026-12-30: pictures as tabs, tabs under / beside their content, moving change, pictures that open ---------- */
.tabs-block__stage { display: contents; }
.tabs-block { --tb-go: cubic-bezier(.16, 1, .3, 1); }
.tabs-block__bar { position: relative; min-width: 0; }
.tabs-block--at-below { display: flex; flex-direction: column; }
.tabs-block--at-below > .tabs-block__bar { order: 2; }
.tabs-block--at-side { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 0 clamp(32px, 6vw, 110px); align-items: start; }
.tabs-block--at-side > .tabs-block__stage { grid-column: 2; }
.tabs-block--at-side .tabs-block__list { flex-direction: column; gap: 0; overflow: visible; border: 0; }
.tabs-block--at-side .tabs-block__tab { display: flex; align-items: center; gap: 18px; width: 100%; margin: 0; padding: 19px 4px; text-align: start; white-space: normal; border: 0; border-bottom: 1px solid color-mix(in srgb, currentColor 16%, transparent); font-weight: 500; opacity: .62; }
.tabs-block--at-side .tabs-block__tab::after { content: ''; width: 9px; height: 9px; margin-inline: auto 8px; flex: none; border-inline-end: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; rotate: -45deg; opacity: 0; translate: -8px 0; transition: opacity .3s, translate .4s var(--tb-go); }
[dir=rtl] .tabs-block--at-side .tabs-block__tab::after { rotate: 45deg; translate: 8px 0; }
.tabs-block--at-side .tabs-block__tab.is-active { opacity: 1; border-bottom-color: var(--tb-active, currentColor); color: inherit; }
.tabs-block--at-side .tabs-block__tab.is-active::after { opacity: 1; translate: 0 0; }
.tabs-block__tab small { font-size: 11px; font-weight: 600; letter-spacing: .14em; opacity: .55; font-variant-numeric: tabular-nums; }
.tabs-block__tab.is-active small { opacity: 1; color: var(--tb-active, currentColor); }

.tabs-block__filters { display: inline-flex; gap: 2px; align-self: flex-start; padding: 4px; border-radius: 99px; background: color-mix(in srgb, currentColor 7%, transparent); }
.tabs-block__filters button { display: inline-flex; align-items: center; gap: 7px; min-height: 38px; padding: 0 17px; border: 0; border-radius: 99px; background: none; color: inherit; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; transition: background .3s, color .3s; }
.tabs-block__filters button small { font-size: 11px; font-weight: 500; opacity: .55; }
.tabs-block__filters button.on { background: var(--tb-active, #111); color: var(--tb-on, #fff); }
.tabs-block__filters button:focus-visible { outline: 2px solid var(--tb-active, currentColor); outline-offset: 2px; }

.tabs-block--pictures > .tabs-block__bar { display: flex; align-items: center; gap: 24px; }
.tabs-block--pictures .tabs-block__list { flex: 1; min-width: 0; gap: 6px; }
.tabs-block--pictures .tabs-block__tab { position: relative; flex: 1 1 0; min-width: 104px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 8px; padding: 14px 10px 12px; border-radius: 12px; font-size: 11.5px; letter-spacing: .08em; opacity: .5; }
.tabs-block--pictures .tabs-block__tab img { width: min(96px, 100%); height: 48px; object-fit: contain; filter: grayscale(1); transition: filter .4s, transform .6s var(--tb-go); }
.tabs-block--pictures .tabs-block__tab::after { content: ''; position: absolute; inset: auto 14% 0; height: 2px; border-radius: 2px; background: var(--tb-active, currentColor); transform: scaleX(0); transition: transform .6s var(--tb-go); }
.tabs-block--pictures .tabs-block__tab:hover { opacity: .85; }
.tabs-block--pictures .tabs-block__tab.is-active { opacity: 1; background: color-mix(in srgb, currentColor 5%, transparent); }
.tabs-block--pictures .tabs-block__tab.is-active img { filter: none; transform: translateY(-3px) scale(1.06); }
.tabs-block--pictures .tabs-block__tab.is-active::after { transform: none; }
.tabs-block__arrows { display: flex; gap: 8px; direction: ltr; }
[dir=rtl] .tabs-block__arrows { flex-direction: row-reverse; }
.tabs-block__arrows button { width: 46px; height: 46px; display: grid; place-items: center; border-radius: 50%; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); background: none; color: inherit; cursor: pointer; transition: background .3s, color .3s; }
.tabs-block__arrows svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
[dir=rtl] .tabs-block__arrows svg { transform: scaleX(-1); }
@media (hover: hover) { .tabs-block__arrows button:hover { background: var(--tb-active, #111); color: var(--tb-on, #fff); } }
.tabs-block__arrows button:focus-visible { outline: 2px solid var(--tb-active, currentColor); outline-offset: 3px; }

/* The change: every tab sits in the same place, the new one's blocks come in one after another. */
.tabs-block--moves > .tabs-block__stage { display: grid; min-width: 0; touch-action: pan-y pinch-zoom; }
.tabs-block--moves .tabs-block__item { grid-area: 1 / 1; min-width: 0; }
.tabs-block--moves .tabs-block__item > .tabs-block__panel { display: block; height: 100%; padding: 0; }
.tabs-block--moves .tabs-block__item:not(.is-active) { visibility: hidden; opacity: 0; transition: opacity .28s ease, visibility 0s .28s; pointer-events: none; }
.tabs-block--moves .tabs-block__item.is-active { opacity: 1; visibility: visible; }
@media (prefers-reduced-motion: no-preference) {
  .tabs-block--moves:not(.is-first) .tabs-block__item.is-active :deep(.sb-nested > .sb-inner > .sb-block:not(.sb-block--section)) { animation: tb-rise .8s var(--tb-go) backwards; }
  .tabs-block--moves:not(.is-first) .tabs-block__item.is-active :deep(.sb-block:nth-child(2)) { animation-delay: .06s !important; }
  .tabs-block--moves:not(.is-first) .tabs-block__item.is-active :deep(.sb-block:nth-child(3)) { animation-delay: .12s !important; }
  .tabs-block--moves:not(.is-first) .tabs-block__item.is-active :deep(.sb-block:nth-child(n+4)) { animation-delay: .18s !important; }
  .tabs-block--slide:not(.is-first) .tabs-block__item :deep(.image-block) { --tb-x: -1; }
  .tabs-block--slide.is-back .tabs-block__item :deep(.image-block) { --tb-x: 1; }
  [dir=rtl] .tabs-block--slide:not(.is-first) .tabs-block__item :deep(.image-block) { --tb-x: 1; }
  [dir=rtl] .tabs-block--slide.is-back .tabs-block__item :deep(.image-block) { --tb-x: -1; }
  .tabs-block--slide:not(.is-first) .tabs-block__item.is-active :deep(.image-block) { animation: tb-ride 1s cubic-bezier(.18, .72, .2, 1) .28s backwards; }
  /* (Keyframes, not a transform here: the right-to-left copy of the styles turns a transform around, and --tb-x already did.) */
  /* First the old one leaves (its words at once, its picture riding off), then the new one comes: never two on top of each other. */
  .tabs-block--slide .tabs-block__item.was-active:not(.is-active) { opacity: 1; visibility: hidden; transition: visibility 0s .36s; }
  .tabs-block--slide .tabs-block__item.was-active:not(.is-active) > .tabs-block__panel { opacity: 0; transition: opacity .18s ease .18s; }
  .tabs-block--slide .tabs-block__item.was-active:not(.is-active) :deep(:is(h2, h3, h4, p, a, button, .text-block, .button-block)) { opacity: 0; transition: opacity .1s; }
  .tabs-block--slide .tabs-block__item.was-active:not(.is-active) :deep(.image-block) { animation: tb-leave .36s cubic-bezier(.45, .05, .85, .6) forwards; }
  .tabs-block--slide:not(.is-first) .tabs-block__item.is-active > .tabs-block__panel { animation: tb-show .26s ease .28s backwards; }
  .tabs-block--slide:not(.is-first) .tabs-block__item.is-active :deep(.sb-nested > .sb-inner > .sb-block:not(.sb-block--section)) { animation-delay: .3s; }
  .tabs-block--slide:not(.is-first) .tabs-block__item.is-active :deep(.sb-block:nth-child(2)) { animation-delay: .34s !important; }
  .tabs-block--slide:not(.is-first) .tabs-block__item.is-active :deep(.sb-block:nth-child(3)) { animation-delay: .4s !important; }
  .tabs-block--slide:not(.is-first) .tabs-block__item.is-active :deep(.sb-block:nth-child(n+4)) { animation-delay: .46s !important; }
}
@media (prefers-reduced-motion: no-preference) {
  /* The name is written from its first letter. */
  .tabs-block--slide:not(.is-first) .tabs-block__item.is-active :deep(h3) { animation: tb-write .55s steps(10) .3s backwards; }
  .tabs-block--slide:not(.is-first) .tabs-block__item.is-active :deep(h3[data-latin]) { animation-name: tb-write-latin; }
}
@keyframes tb-write-latin { from { clip-path: inset(-10% 100% -10% 0); } to { clip-path: inset(-10% 0 -10% 0); } }
@keyframes tb-write { from { clip-path: inset(-10% 0 -10% 100%); } to { clip-path: inset(-10% 0 -10% 0); } }
@keyframes tb-rise { from { opacity: 0; transform: translate3d(0, 26px, 0); } }
@keyframes tb-show { from { opacity: 0; } }
@keyframes tb-leave { to { transform: translate3d(calc(var(--tb-x) * 52%), 0, 0) rotate(calc(var(--tb-x) * 3deg)); } }
@keyframes tb-ride { from { transform: translate3d(calc(var(--tb-x) * -64%), 0, 0) rotate(calc(var(--tb-x) * -4deg)); } }

/* Pictures that open */
.tabs-strips { --tb-go: cubic-bezier(.22, 1, .36, 1); container-type: inline-size; }
.tabs-strips__row { display: flex; gap: 12px; height: var(--tb-h, 600px); }
.tabs-strips__item { position: relative; flex: 0 0 92px; min-width: 0; overflow: hidden; border-radius: var(--tb-r, 20px); transition: flex-grow .9s var(--tb-go); flex-grow: 0; }
.tabs-strips__item.is-active { flex-grow: 1; }
/* What's in a picture keeps the open width, so nothing is squeezed while it opens. */
.tabs-strips__in { position: absolute; inset-block: 0; inset-inline-start: 50%; width: calc(100cqw - (var(--n, 6) - 1) * 104px); transform: translateX(-50%); }
[dir=rtl] .tabs-strips__in { transform: translateX(50%); }
.tabs-strips[data-n="2"] { --n: 2; } .tabs-strips[data-n="3"] { --n: 3; } .tabs-strips[data-n="4"] { --n: 4; } .tabs-strips[data-n="5"] { --n: 5; } .tabs-strips[data-n="6"] { --n: 6; } .tabs-strips[data-n="7"] { --n: 7; } .tabs-strips[data-n="8"] { --n: 8; }
.tabs-strips__in > :deep(.sb-container) { height: 100%; }
.tabs-strips__in :deep(.sb-inner > .sb-block) { opacity: 0; transform: translate3d(0, 22px, 0); transition: opacity .25s ease, transform .3s ease; }
.tabs-strips__item.is-active .tabs-strips__in :deep(.sb-inner > .sb-block) { opacity: 1; transform: none; transition: opacity .7s ease .38s, transform .9s var(--tb-go) .38s; }
.tabs-strips__open { position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; align-items: center; justify-content: space-between; gap: 14px; padding: 22px 0 24px; border: 0; background: linear-gradient(rgba(10, 10, 16, .28), rgba(10, 10, 16, .16) 40%, rgba(10, 10, 16, .82)); color: #fff; font: inherit; cursor: pointer; transition: opacity .35s ease, visibility 0s; }
.tabs-strips__item.is-active .tabs-strips__open { opacity: 0; visibility: hidden; transition: opacity .3s ease, visibility 0s .3s; }
.tabs-strips__icon { width: 40px; height: 40px; }
.tabs-strips__name { flex: 1; writing-mode: vertical-rl; rotate: 180deg; display: flex; align-items: center; justify-content: flex-start; font-size: 17px; font-weight: 600; white-space: nowrap; text-align: start; }
.tabs-strips__no { font-size: 12px; font-weight: 600; letter-spacing: .12em; opacity: .7; }
.tabs-strips__open:focus-visible { outline: 2px solid var(--tb-active, #fff); outline-offset: -5px; border-radius: inherit; }
@media (hover: hover) { .tabs-strips__item:not(.is-active):hover { flex-basis: 112px; } .tabs-strips__item { transition: flex-grow .9s var(--tb-go), flex-basis .6s var(--tb-go); } }
.tabs-strips__bar { position: absolute; z-index: 4; inset: auto 28px 0; height: 2px; background: rgba(255, 255, 255, .22); overflow: hidden; }
.tabs-strips__bar i { display: block; height: 100%; background: #fff; transform-origin: 0 50%; animation: tb-bar var(--tb-secs, 6s) linear both; }
[dir=rtl] .tabs-strips__bar i { transform-origin: 100% 50%; }
.tabs-strips__bar.held i { animation-play-state: paused; }
@keyframes tb-bar { from { transform: scaleX(0); } }
.tabs-strips__dots { display: none; }
@media (max-width: 1023px) and (min-width: 768px) { .tabs-strips__row { height: var(--tb-h-t, var(--tb-h, 520px)); } }
@media (max-width: 767px) {
  .tabs-strips__row { height: var(--tb-h-m, var(--tb-h-t, 460px)); gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; margin-inline: calc(var(--tb-bleed, 20px) * -1); padding-inline: var(--tb-bleed, 20px); overscroll-behavior-x: contain; }
  .tabs-strips__row::-webkit-scrollbar { display: none; }
  .tabs-strips__item, .tabs-strips__item.is-active { flex: 0 0 84%; scroll-snap-align: center; transition: none; }
  .tabs-strips__in { width: 100%; inset-inline-start: 0; transform: none; }
  [dir=rtl] .tabs-strips__in { transform: none; }
  .tabs-strips__in :deep(.sb-inner > .sb-block) { opacity: .0; }
  .tabs-strips__open, .tabs-strips__bar { display: none; }
  .tabs-strips__dots { display: flex; justify-content: center; gap: 2px; margin-top: 14px; }
  .tabs-strips__dots button { width: 26px; height: 26px; padding: 0; border: 0; background: none; color: inherit; cursor: pointer; }
  .tabs-strips__dots button::before { content: ''; display: block; width: 6px; height: 6px; margin: auto; border-radius: 9px; background: currentColor; opacity: .3; transition: width .35s var(--tb-go), opacity .3s, background .3s; }
  .tabs-strips__dots button.on::before { width: 22px; opacity: 1; background: var(--tb-active, currentColor); }
  .tabs-strips__dots button:focus-visible { outline: 2px solid currentColor; border-radius: 6px; }

  .tabs-block--at-side { display: block; }
  .tabs-block--pictures > .tabs-block__bar { display: block; }
  .tabs-block--pictures .tabs-block__list { justify-content: flex-start; margin-inline: calc(var(--tb-bleed, 20px) * -1); padding-inline: var(--tb-bleed, 20px); overscroll-behavior-x: contain; }
  .tabs-block--pictures .tabs-block__tab { flex: 0 0 104px; font-size: 11px; padding-inline: 6px; }
  .tabs-block--pictures .tabs-block__arrows { display: none; } /* a swipe and the pictures do it */
  .tabs-block__filters button { padding: 0 14px; }
}
/* Phones: the accordion's numbers, the round button with +, and "more". */
.tabs-strips__top, .tabs-block__more { display: none; }
@media (max-width: 767px) {
  .tabs-strips__top { position: absolute; z-index: 2; inset: 0 0 auto; height: 45%; padding: 20px; display: flex; align-items: flex-start; justify-content: space-between; flex-direction: row-reverse; color: #fff; background: linear-gradient(rgba(8, 8, 14, .5), transparent); pointer-events: none; }
  .tabs-strips__top small { margin-block: 12px; font-size: 12px; font-weight: 600; letter-spacing: .1em; opacity: .8; }
  .tabs-strips__top img { width: 44px; height: 44px; padding: 11px; border-radius: 50%; background: rgba(255, 255, 255, .14); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .2); }
  .tabs-block--accordion-m .tabs-block__acc-header small { flex: none; font-size: 12px; font-weight: 600; letter-spacing: .1em; opacity: .5; transition: color .3s, opacity .3s; }
  .tabs-block--accordion-m .is-open .tabs-block__acc-header small { opacity: 1; color: var(--tb-active, currentColor); }
  .tabs-block__acc-title { flex: 1; }
  .tabs-block--plus .tabs-block__acc-header { padding: 15px 0; text-align: start; }
  .tabs-block--plus .tabs-block__item.is-open .tabs-block__acc-header { border-bottom-color: transparent; }
  .tabs-block--plus .tabs-block__chevron { position: relative; flex: none; width: 38px; height: 38px; border: 0; border-radius: 50%; transform: none; background: color-mix(in srgb, currentColor 9%, transparent); transition: background .35s, color .35s, rotate .5s var(--tb-go); }
  .tabs-block--plus .tabs-block__chevron::before, .tabs-block--plus .tabs-block__chevron::after { content: ''; position: absolute; inset: 0; margin: auto; width: 13px; height: 1.6px; border-radius: 2px; background: currentColor; }
  .tabs-block--plus .tabs-block__chevron::after { width: 1.6px; height: 13px; }
  .tabs-block--plus .is-open .tabs-block__chevron { transform: none; rotate: 135deg; background: var(--tb-text, #111); color: var(--tb-inv, #fff); }
  .tabs-block--plus .is-open .tabs-block__panel { padding: 4px 0 20px !important; }
  .tabs-block--few .is-later { display: none; }
  .tabs-block__more { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; min-height: 52px; margin-top: 18px; padding: 0 22px; border: 0; border-radius: 99px; background: color-mix(in srgb, currentColor 10%, transparent); color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
  .tabs-block__more svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  /* A moving change is for the tabs of a computer: as an accordion every question stands in its place. */
  .tabs-block--moves.tabs-block--accordion-m > .tabs-block__stage { display: block; }
  .tabs-block--moves.tabs-block--accordion-m .tabs-block__item, .tabs-block--moves.tabs-block--accordion-m .tabs-block__item:not(.is-active) { visibility: visible; opacity: 1; pointer-events: auto; transition: none; }
  .tabs-block--moves.tabs-block--accordion-m .tabs-block__item:not(.is-open) > .tabs-block__panel { display: none; }
  .tabs-block--moves.tabs-block--accordion-m .tabs-block__item > .tabs-block__panel { height: auto; }
  .tabs-block__more:focus-visible { outline: 2px solid var(--tb-active, currentColor); outline-offset: 2px; }
}
@media (max-width: 767px) and (prefers-reduced-motion: no-preference) {
  .tabs-block--plus .is-open .tabs-block__panel { animation: tb-rise .55s var(--tb-go); }
}
@media (prefers-reduced-motion: reduce) {
  .tabs-strips__item, .tabs-strips__in :deep(.sb-block), .tabs-block__tab img, .tabs-block__tab::after { transition: none !important; }
}
</style>
