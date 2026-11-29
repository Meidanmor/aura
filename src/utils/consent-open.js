import { ref } from 'vue'

/**
 * Whether the cookie bar (ConsentBanner.vue) is showing. Other asks wait until it's answered and gone, so a
 * shopper never gets two at once (2026-11-29: the push ask "don't miss anything" sat half behind the cookie bar
 * on the first visit). MainLayout's push soft ask reads it.
 */
export const consentBarOpen = ref(false)
