/** A website sends no notifications and isn't added to the home screen: replaces src/services/push/shared.js. */
const CONFIG = {
  key: '',
  ask: { when: 'never', views: 3, seconds: 20, texts: null },
  notifyMe: false,
  backForm: false,
  backPush: false,
  backEmail: false,
  backWa: false,
  backSms: false,
  install: { on: false },
}

export const getPushConfig = async () => CONFIG
export const queueDeviceSync = () => {}
export const queueCartTokenSync = () => {}
export const setPushSources = () => {}
