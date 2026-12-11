<template>
  <div v-if="show" class="bkx bkn" :class="{ 'bkx--card': d.card !== false }" :style="vars">
    <div v-if="state === 'sent'" class="bkn__said" role="status">
      <h2 class="bkx__title" :class="titleText.class" :style="titleText.style">{{ t('One step left: confirm it in your email') }}</h2>
      <p :class="bodyText.class" :style="bodyText.style">{{ t('We sent a link to {email}. It makes sure nobody signs you up but you.', { email }) }}</p>
    </div>
    <form v-else class="bkn__form" @submit.prevent="send">
      <h2 class="bkx__title" :class="titleText.class" :style="titleText.style">{{ d.title || t('Be the first to know') }}</h2>
      <p v-if="d.text" class="bkn__intro" :class="bodyText.class" :style="bodyText.style">{{ d.text }}</p>
      <div class="bkn__row">
        <label class="bkn__field" :for="fid('email')"><span>{{ t('Email') }}</span>
          <input :id="fid('email')" v-model.trim="email" type="email" inputmode="email" autocomplete="email" dir="ltr" maxlength="190" required>
        </label>
        <button type="submit" class="bkn__btn" :style="button" :disabled="state === 'busy'">{{ state === 'busy' ? t('One moment…') : joinWord }}</button>
      </div>
      <!-- Bots fill every field; people don't see this one. -->
      <input v-model="website" class="bkn__pot" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p v-if="problem" class="bkn__bad" role="alert">{{ problem }}</p>
      <p class="bkn__ask">{{ ask }}</p>
    </form>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { inkOn } from 'src/utils/on-color.js'
import { useFieldIds } from 'src/utils/field-id.js'
import { bookingApi, failText } from 'src/composables/useBooking.js'
import { useBkPage } from './useBkPage.js'

/**
 * News Sign-up (bk_news): join the business's news and offers by email. The sentence people agree to comes from the
 * platform (kept as proof, the owner can't change it), and so does the button's word that the sentence names. The email
 * gets a link to confirm; until then nothing is sent. Off (or not answered): nothing shows on the live page.
 */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' } })
const { t } = useI18n()
const fid = useFieldIds()
const d = computed(() => props.data.data || {})
const page = useBkPage()
const got = ref(null) // { text, on }
const email = ref('')
const website = ref('')
const state = ref('')
const problem = ref('')
let lang = ''

onMounted(async () => {
  try { lang = document.documentElement.lang || '' } catch { /* no document */ }
  const res = await bookingApi.newsJoin(lang)
  got.value = res.ok && res.data?.text ? res.data : null
})
const show = computed(() => !!got.value?.on || page.editor.value)
const he = computed(() => /[֐-׿]/.test(got.value?.text || ''))
const joinWord = computed(() => (got.value ? (he.value ? 'להצטרף' : 'Join') : t('Join')))
const ask = computed(() => got.value?.text || t('By pressing "Join" I ask to get news and offers (ads) by email. I can stop at any time.'))

async function send() {
  if (page.editor.value || state.value === 'busy') return
  state.value = 'busy'
  problem.value = ''
  const res = await bookingApi.newsAsk({ email: email.value, lang, website: website.value })
  state.value = res.ok ? 'sent' : ''
  if (!res.ok) problem.value = failText(res, t('Something went wrong. Please try again.'))
}

const vars = computed(() => {
  const bg = d.value.card !== false ? resolveGlobalColor(d.value.card_bg || '') : ''
  return bg ? { '--bkx-bg': bg } : {}
})
const button = computed(() => {
  const bg = resolveGlobalColor(d.value.button_bg || '')
  return bg ? { background: bg, color: inkOn(d.value.button_bg) || undefined } : {}
})
const titleText = computed(() => textStyle(d.value, tsKeys('title'), 'headings'))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))
</script>

<style>
.bkn p { margin: 0; }
.bkn__form, .bkn__said { display: grid; gap: 12px; }
.bkn__row { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; }
.bkn__field { flex: 1 1 220px; display: grid; gap: 6px; font-weight: 600; min-width: 0; }
.bkn__field input { font: inherit; font-weight: 400; padding: 11px 12px; border-radius: 10px; border: 1px solid color-mix(in srgb, currentColor 30%, transparent); background: transparent; color: inherit; min-height: 48px; width: 100%; box-sizing: border-box; }
.bkn__field input:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.bkn__btn { border: 0; border-radius: 10px; padding: 12px 26px; min-height: 48px; font: inherit; font-weight: 600; cursor: pointer; background: var(--q-secondary, #2f5bd8); color: var(--q-on-secondary, #fff); }
.bkn__btn:disabled { opacity: .7; cursor: default; }
.bkn__ask { font-size: .88em; line-height: 1.5; opacity: .8; }
.bkn__bad { padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, #d92d20 12%, transparent); }
.bkn__pot { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); border: 0; padding: 0; margin: -1px; }
</style>
