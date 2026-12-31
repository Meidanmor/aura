// We need to extract the 'purgecss' property from the required object
const { purgeCSSPlugin } = require('@fullhuman/postcss-purgecss');
module.exports = {
  plugins: [
    require('autoprefixer')({
      overrideBrowserslist: [
        'last 4 Chrome versions',
        'last 4 Firefox versions',
        'last 4 Edge versions',
        'last 4 Safari versions',
        'last 4 Android versions',
        'last 4 ChromeAndroid versions',
        'last 4 FirefoxAndroid versions',
        'last 4 iOS versions'
      ]
    }),

    // Right-to-left (Hebrew): every rule with a direction also gets a mirrored
    // [dir="rtl"] version, so one build serves both directions (Quasar's
    // own CSS included). The page sets <html dir> from the store's language.
    require('postcss-rtlcss')({}),

    // "Stop animations" in the accessibility tool = the device's "reduce motion", in every style rule.
    require('./postcss-still.cjs')(),

    // Now we call the extracted function
    purgeCSSPlugin({
      content: [
        './src/**/*.vue',
        './src/**/*.js',
        // Openly Bookings (QWOO_APP=book): its own pages and components, else their classes are purged.
        './src-book/**/*.vue',
        './src-book/**/*.js',
        './index.html',
        './.quasar/**/*.js' // Important for SSR!
      ],
safelist: {
    standard: [
        'html', 'body',
        // The accessibility tool's classes are put together in code (a11y-s1…3, a11y-sp…), so purge can't find them.
        /^a11y-/,
        // Floating buttons (src/utils/floating-dock.js).
        /^dock-/,
        /q-app/, /q-layout/, /q-page/, /q-header/, /q-footer/,
        /q-body--/,        // Vital for drawer-open overflow handling
        /q-layout--/,      // Vital for header/drawer positioning
        // --- Drawer Fixes ---
        /q-drawer/,        // Re-added: Covers q-drawer, q-drawer--left, etc.
        'q-page-container', // Ensures page content shifts correctly
        // --- Header & Shadow Fixes ---
        'q-header--hidden',
        'q-layout__shadow',
        'q-focus-helper',
        'q-focusable',
        /^absolute/,
        'fullscreen',
        'fixed-full',
        'no-pointer-events',
        'overflow-hidden',
        'bg-black',
        // Quasar's colour classes are put together from color="…" (q-btn, toasts), so purge can't find them: without
        // these, Quick Checkout (accent) and "Yes, cancel it" (negative) were white text with no fill (2026-12-11).
        'bg-accent', 'bg-negative', 'bg-positive', 'bg-warning', 'bg-info',
        'q-slider',
'q-range',
'q-range__track',
'q-range__track-container',
'q-range__thumb',
'q-range__pin',
'q-range__text',
'q-range__marker',
        // --- Positioning & Stacking ---
        'fixed-top', 'fixed-bottom', 'absolute-top', 'sticky', 'fixed', 'absolute',
        'z-top', 'z-max',

        // --- Utility Fixes ---
        'fit', 'scroll', 'no-scroll', 'hide-scrollbar',
        'row', 'column', 'flex', 'items-center', /^justify-/, 'no-wrap',
        /^q-scrollarea/,
        /q-item/,           // Protects q-item, q-item-section, q-item-label
        /q-list/,
        /^q-img/,
        /q-separator/,      // If you use lines between menu items
        'q-router-link--active', // Highlights the current page in the menu
        'q-link',           // Base link styles
        /^q-loading-bar/,

        // --- Select Specifics ---
        /q-field/,
        /q-input/,
        /q-textarea/,
        /^q-option-group/,
        /^q-radio/,
        /truthy/,
        /falsy/,
        /^q-checkbox/,
        /^q-toggle/,
        /^q-focusable/,
        /^q-manual-focusable/,
        /^q-ripple/,
        'q-select',
        'q-menu',             // The popup container (Critical!)
        'q-position-engine',  // Quasar's logic for positioning the dropdown

        // --- List & Items (Inside the dropdown) ---
        'q-list',
        'q-item',
        'q-item__section',
        'q-item__label',
        'q-virtual-scroll__content', // Selects often use virtual scroll
        /^q-virtual-scroll/,         // …and its padding/size helpers (Form block dropdowns)

        // --- Shop Builder blocks ---
        'q-gutter-x-sm',  // spacing between inline radios/checkboxes (Form block option groups)
        'q-panel',        // slide wrapper inside q-carousel (Carousel block hero slides)

        // --- States ---
        'q-manual-focusable',
        'q-hoverable',
        'q-focusable',
        'text-primary',      // Often used for the active item
        // ----- Carousel styles -----
        /^q-carousel/,      // Keeps all carousel structural classes
        /^q-transition/,    // Keeps all transition/animation classes
        // --- Notification System Fixes ---
        'q-notifications',      // The main container wrapper (Crucial!)
        /^q-notification/,     // Individual notification wrapper
        /^q-notify/,           // Quasar notification classes

        'q-spinner',
        'q-spinner-mat', // Or whatever spinner type you use
        /^q-transition/,  // Important for fade-in/out of the spinner
        // --- Transition/Animation Fixes ---
        // Notifications use Quasar's internal transitions to fade in/out
        'q-transition--fade',
        'q-transition--scale',
        'q-transition--slide-up',
    ],
    deep: [
        /q-focus-helper/,/^q-scrollarea/, /q-btn/, /q-icon/, /q-ripple/, /q-scrollarea/, /q-layout__shadow/, /q-drawer/, /q-list/, /^q-carousel/, /q-spinner/, /q-menu/, /q-select/, /q-img/, /q-field/, /q-input/, /q-textarea/, /q-option-group/, /q-radio/, /q-checkbox/, /^q-range/, /^q-slider/, /^q-tabs/
    ],
    greedy: [ /^q-scrollarea/, /q-transition/, /rotate/, /^q-radio/, /^q-range/]
},
      // [dir="ltr"] / [dir="rtl"] rules (postcss-rtlcss) depend on <html dir>, set at runtime.
      dynamicAttributes: ['dir'],
      defaultExtractor: content => content.match(/[\w-/:]+(?<!:)/g) || []
    })
  ]
}