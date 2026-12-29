/**
 * The built-in texts of a website without a store: the same as the store's (src/i18n/index.js, which this file
 * replaces in the website build), except the ones that say "the store", "cart" or "products".
 * Key: the text as the shared code writes it. A new built-in text about the store: add its website version here.
 */
import { loadDictionary as storeDictionary } from 'src/i18n/index.js'

export * from 'src/i18n/index.js'

const TEXTS = {
  // Cookie banner
  'We use cookies to run the store and to improve your experience.': {
    en: 'We use cookies to run the website and to improve your experience.',
    he: 'אנחנו משתמשים בעוגיות כדי להפעיל את האתר ולשפר את החוויה שלך.',
  },
  'We use cookies to run the store, see how it\'s used and measure our ads. You can turn them off.': {
    en: 'We use cookies to run the website, see how it\'s used and measure our ads. You can turn them off.',
    he: 'אנחנו משתמשים בעוגיות כדי להפעיל את האתר, להבין איך משתמשים בו ולמדוד את הפרסום שלנו. אפשר לכבות אותן.',
  },
  'We use cookies to run the store. With your permission, we also use them to see how the store is used and to measure our ads.': {
    en: 'We use cookies to run the website. With your permission, we also use them to see how the website is used and to measure our ads.',
    he: 'אנחנו משתמשים בעוגיות כדי להפעיל את האתר. באישורך, נשתמש בהן גם כדי להבין איך משתמשים באתר ולמדוד את הפרסום שלנו.',
  },
  'Needed for the store to work: your cart, signing in, checkout.': {
    en: 'Needed for the website to work, for example to remember this choice.',
    he: 'דרושות כדי שהאתר יעבוד, למשל כדי לזכור את הבחירה הזאת.',
  },
  'Helps the store see how it\'s used.': {
    en: 'Helps us see how the website is used.',
    he: 'עוזרות לנו להבין איך משתמשים באתר.',
  },
  'Helps the store see how it\'s used and show you products you\'ll like.': {
    en: 'Helps us see how the website is used and show you what may interest you.',
    he: 'עוזרות לנו להבין איך משתמשים באתר ולהציג לך תוכן שיכול לעניין אותך.',
  },
  'Lets the store measure its ads and show you relevant ones.': {
    en: 'Lets us measure our ads and show you relevant ones.',
    he: 'מאפשרות לנו למדוד את הפרסום שלנו ולהציג לך מודעות רלוונטיות.',
  },
  // Messages, bookings, accessibility, updating
  'The store': { en: 'Us', he: 'אנחנו' },
  'Waiting for the store': { en: 'Waiting for approval', he: 'מחכה לאישור' },
  'Go to the store': { en: 'Go to the website', he: 'לאתר' },
  'Thank you. The store got your report and will get back to you.': {
    en: 'Thank you. We got your report and will get back to you.',
    he: 'תודה. קיבלנו את הדיווח, ונחזור אליך.',
  },
  'We\'re updating the store': { en: 'We\'re updating the website', he: 'אנחנו מעדכנים את האתר' },
}

export async function loadDictionary(code) {
  const dict = { ...(await storeDictionary(code)) }
  for (const [text, own] of Object.entries(TEXTS)) if (own[code]) dict[text] = own[code]
  return dict
}
