/** A website sends no notifications: replaces src/services/push/web.js (the browser's push module). */
export const subscribeToWebPush = async () => false
export const checkNativePermission = async () => 'unsupported'
export const initNativePush = async () => 'unsupported'
export default () => {}
