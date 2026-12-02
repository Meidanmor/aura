<template>
  <!-- One of Openly's demo stores (the site pointer's "demo", qwoo-core Qwoo_Demo_Store): Place order shows
       this card instead of placing an order. In the store's colours, like the checkout's other popups. -->
  <q-dialog v-model="open" class="demo-card-dialog">
    <div class="demo-card" role="document">
      <q-btn flat round dense class="demo-card__close" :icon="matClose" :aria-label="t('Close')" @click="open = false" />
      <div class="demo-card__badge">{{ t('Demo store') }}</div>
      <h2 class="demo-card__title">{{ t('This is a demo store') }}</h2>
      <p class="demo-card__text">{{ t("Everything here works like a real store, but no order is placed and nothing is charged.") }}</p>
      <p class="demo-card__text">{{ t('Like what you see? Build a store like this one with Openly.') }}</p>
      <div class="demo-card__actions">
        <q-btn v-if="buildUrl" unelevated no-caps class="demo-card__build" :label="t('Build yours')" :href="buildUrl" target="_blank" rel="noopener" />
        <q-btn flat no-caps class="demo-card__stay" :label="t('Keep looking')" @click="open = false" />
      </div>
    </div>
  </q-dialog>
</template>

<script setup>
import { computed } from 'vue'
import { matClose } from '@quasar/extras/material-icons'
import { useI18n } from 'src/i18n/index.js'

/** v-model: shown or not. buildUrl: the platform's sign-up (https), or '' (no button). */
const props = defineProps({ modelValue: { type: Boolean, default: false }, buildUrl: { type: String, default: '' } })
const emit = defineEmits(['update:modelValue'])
const { t } = useI18n()
const open = computed({ get: () => props.modelValue, set: (v) => emit('update:modelValue', v) })
</script>

<style>
.demo-card-dialog { z-index: 10000; }
.demo-card { position: relative; background: var(--q-primary, #fff); color: var(--q-secondary, #1d1d1d); width: 440px; max-width: calc(100vw - 32px); border-radius: 18px; padding: 28px 24px 22px; text-align: center; box-shadow: 0 18px 50px rgba(0, 0, 0, .18); }
.demo-card__close { position: absolute; top: 8px; inset-inline-end: 8px; }
.demo-card__badge { display: inline-block; padding: 4px 12px; border-radius: 999px; font-size: 13px; font-weight: 600; letter-spacing: .02em; background: var(--q-secondary, #1d1d1d); color: var(--q-on-secondary, #fff); }
.demo-card__title { margin: 14px 0 10px; font-size: 24px; line-height: 1.25; font-weight: 700; }
.demo-card__text { margin: 0 0 8px; font-size: 16px; line-height: 1.55; opacity: .85; }
.demo-card__actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 18px; }
.demo-card .q-btn.demo-card__build { background: var(--q-secondary, #1d1d1d) !important; color: var(--q-on-secondary, #fff) !important; border-radius: 999px; padding: 6px 22px; font-weight: 600; }
.demo-card .q-btn.demo-card__stay { color: inherit; border-radius: 999px; }
</style>
