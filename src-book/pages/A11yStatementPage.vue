<template>
  <div class="a11y-statement">
    <h1>{{ he ? 'הצהרת נגישות' : 'Accessibility statement' }}</h1>
    <template v-if="he">
      <h2>המחויבות שלנו</h2>
      <p>{{ name || 'העסק' }} רוצה שכל אחד ואחת יוכלו לקבוע תור באתר בקלות, גם אנשים עם מוגבלות. אנחנו פועלים להנגיש את האתר לפי תקן ישראלי 5568, המבוסס על הנחיות WCAG ברמה AA.</p>
      <h2>מה עשינו באתר</h2>
      <ul>
        <li>אפשר לגלוש בכל האתר ולקבוע תור במקלדת, עם סימון ברור של המקום הנוכחי וקישור "דילוג לתוכן" בתחילת כל עמוד.</li>
        <li>לשדות הטפסים יש תוויות, והודעות שגיאה מוקראות.</li>
        <li>השפה וכיוון הכתיבה של כל עמוד מוגדרים, כדי שקוראי מסך יקריאו נכון.</li>
        <li>האתר מכבד את הגדרת "הפחתת תנועה" של המכשיר, ואפשר להגדיל אותו עד 200% בלי לאבד תוכן.</li>
      </ul>
      <h2>כלי ההתאמות</h2>
      <p>בפינת המסך יש כפתור נגישות. אפשר להגדיל טקסט, לשנות ריווח וגופן, לבחור ניגודיות, להדגיש קישורים וכותרות, לעצור אנימציות ועוד. הבחירות נשמרות במכשיר שלכם בלבד.</p>
      <h2>מה עוד לא נגיש</h2>
      <p>אנחנו ממשיכים לבדוק ולשפר. אם מצאתם חלק באתר שלא נוח לשימוש, ספרו לנו ונתקן.</p>
      <h2>פניות בנושא נגישות</h2>
      <p>נתקלתם בבעיה, או צריכים התאמה? נשמח לשמוע ולעזור.</p>
      <ul v-if="phone || email">
        <li v-if="phone">טלפון: <a :href="'tel:' + phoneDigits" dir="ltr">{{ phone }}</a></li>
        <li v-if="email">אימייל: <a :href="'mailto:' + email" dir="ltr">{{ email }}</a></li>
      </ul>
    </template>
    <template v-else>
      <h2>Our commitment</h2>
      <p>{{ name || 'We' }} want{{ name ? 's' : '' }} everyone to be able to book here easily, including people with disabilities. We work to make this site accessible following WCAG at level AA (in Israel, Israeli Standard 5568).</p>
      <h2>What we did</h2>
      <ul>
        <li>The whole site, booking included, works with a keyboard, with a clear mark on where you are and a "Skip to content" link at the top of every page.</li>
        <li>Form fields have labels, and error messages are read out.</li>
        <li>Every page states its language and direction, so screen readers read it correctly.</li>
        <li>The site follows your device's "reduce motion" setting, and you can zoom to 200% without losing content.</li>
      </ul>
      <h2>The accessibility tool</h2>
      <p>The accessibility button in the corner of the screen lets you make text bigger, change spacing and font, pick a contrast, highlight links and headings, stop animations and more. Your choices stay on your device only.</p>
      <h2>What isn't accessible yet</h2>
      <p>We keep checking and improving. If part of the site is hard to use, tell us and we'll fix it.</p>
      <h2>Contact us about accessibility</h2>
      <p>Ran into a problem, or need an adjustment? We're happy to help.</p>
      <ul v-if="phone || email">
        <li v-if="phone">Phone: <a :href="'tel:' + phoneDigits">{{ phone }}</a></li>
        <li v-if="email">Email: <a :href="'mailto:' + email">{{ email }}</a></li>
      </ul>
    </template>
  </div>
</template>

<script setup>
/**
 * Openly Bookings: the booking site's accessibility statement (/accessibility-statement, linked from the built-in
 * bottom line and the accessibility panel). Written here from the business's name and contact details (tenant), as
 * the store's Qwoo_Accessibility::statement does for a store.
 */
import { computed } from 'vue'
import { useQuasar } from 'quasar'
import { useSeoMeta } from 'src/composables/useSeo.js'
import { storeName } from 'src/utils/site-info.js'

const $q = useQuasar()
const he = computed(() => !!$q.lang.rtl)
const site = typeof window === 'undefined' ? globalThis.__QWOO_SITE : window.__QWOO_SITE__
const name = storeName()
const phone = String(site?.contact?.phone || '')
const email = String(site?.contact?.email || '')
const phoneDigits = phone.replace(/[^\d+]/g, '')
useSeoMeta({ title: he.value ? 'הצהרת נגישות' : 'Accessibility statement' })
</script>

<style scoped>
.a11y-statement { max-width: 760px; margin: 0 auto; padding: 32px 16px 64px; }
.a11y-statement h1 { font-size: 34px; line-height: 1.2; margin: 0 0 8px; }
.a11y-statement h2 { font-size: 22px; margin: 28px 0 8px; }
.a11y-statement ul { padding-inline-start: 22px; }
.a11y-statement li { margin: 4px 0; }
</style>
