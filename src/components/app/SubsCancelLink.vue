<template>
  <!-- The store sells subscriptions (the live pointer says `subs`): a clear way to cancel one from every page, as
       consumer law asks. My account asks to sign in first and then opens the subscriptions list. -->
  <div v-if="shown" class="subs-cancel-link">
    <router-link :to="to">{{ t('Cancel a subscription') }}</router-link>
  </div>
</template>

<script setup>
import { useI18n } from 'src/i18n/index.js'
import { localPath } from 'src/i18n/lang.js'
import { showSubsLink } from 'src/utils/site-info.js'

const { t } = useI18n()
const shown = showSubsLink()
const to = localPath('/my-account/subscriptions')
</script>

<style>
.subs-cancel-link {
  padding: 8px 16px 0;
  text-align: center;
  font-size: 12px;
  line-height: 1.4;
  opacity: 0.75;
}
.subs-cancel-link a {
  color: inherit;
  text-decoration: underline;
}
</style>
