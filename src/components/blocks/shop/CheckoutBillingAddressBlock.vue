<template>
  <q-form v-if="c?.ready && c.addressNeeded" ref="formEl" class="checkout-billing-address" @submit.prevent="c.placeOrder">
    <CheckoutPart :data="{ ...d, show_title: c.differentBillingAddress && d.show_title !== false }" :default-title="t('Billing Address')">
      <q-checkbox v-model="c.differentBillingAddress" :label="d.checkbox_label || t('Different billing address?')" color="secondary" :class="{ 'q-mb-sm': c.differentBillingAddress }" @update:model-value="c.handleCheckboxBlur" />
      <template v-if="c.differentBillingAddress">
        <q-input autocomplete="billing address-line1" aria-required="true" :for="fid('f1')" v-model="c.form.billing.address_1" v-bind="look" :label="t('Billing Address *')" class="q-mb-sm" @blur="c.handleInputBlur" />
        <q-input autocomplete="billing address-level2" aria-required="true" :for="fid('f2')" v-model="c.form.billing.city" v-bind="look" :label="t('City *')" class="q-mb-sm" @blur="c.handleInputBlur" />
        <q-input autocomplete="billing postal-code" :for="fid('f3')" v-model="c.form.billing.postcode" v-bind="look" :label="t('Postcode')" class="q-mb-sm" @blur="c.handleInputBlur" />
        <q-input autocomplete="billing country-name" :for="fid('f4')" :model-value="countryName(c.form.billing.country)" v-bind="look" readonly :label="t('Country')" @blur="c.handleInputBlur" />
      </template>
    </CheckoutPart>
  </q-form>
</template>

<script setup>
import { useFieldIds } from 'src/utils/field-id.js'
import { computed, inject, onUnmounted, ref, watch } from 'vue'
import CheckoutPart from './CheckoutPart.vue'
import { countryName } from 'src/utils/country-name.js'

const fid = useFieldIds()

/** "Billing Address" (checkout page template): "Different billing address?", then its fields. */
const props = defineProps({ data: { type: Object, required: true }, blockId: { type: String, default: '' }, page: { type: String, default: '' } })
const c = inject('checkoutPage', null)
const d = computed(() => props.data.data || {})
// Filled / outlined / underlined / plain fields (Quasar's own looks).
const LOOKS = new Set(['filled', 'outlined', 'standard', 'borderless'])
const look = computed(() => { const l = LOOKS.has(d.value.field_look) ? d.value.field_look : 'filled'; return l === 'standard' ? {} : { [l]: true } })
const formEl = ref(null)
let unregister = () => {}
watch(formEl, (el) => {
  unregister()
  unregister = el && c ? c.registerForm(el) : () => {}
})
onUnmounted(() => unregister())
</script>
