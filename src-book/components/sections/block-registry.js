/**
 * Openly Bookings: the Store builder blocks a booking page can draw (plans/bookings-architecture.md §3,
 * "Allowed blocks"). Replaces src/components/sections/block-registry.js in the bookings build: a block
 * type that isn't here is simply not drawn (no products, cart, account, blog, forms or owner HTML).
 * Keep in step with the platform's allow-list when the Store builder comes to bookings (phase 2).
 */
import { defineAsyncComponent } from 'vue'
import TestimonialsSection from 'src/components/sections/TestimonialsSection.vue'
import AdvantagesSection from 'src/components/sections/AdvantagesSection.vue'
import TextBlock from 'src/components/sections/TextBlock.vue'
import ImageBlock from 'src/components/sections/ImageBlock.vue'
import SpacerBlock from 'src/components/sections/SpacerBlock.vue'
import HeadingBlock from 'src/components/blocks/HeadingBlock.vue'
import ButtonBlock from 'src/components/blocks/ButtonBlock.vue'
import VideoBlock from 'src/components/blocks/VideoBlock.vue'
import IconListBlock from 'src/components/blocks/IconListBlock.vue'
import IconBlock from 'src/components/blocks/IconBlock.vue'
import LogoBlock from 'src/components/blocks/LogoBlock.vue'
import RunningTextBlock from 'src/components/blocks/RunningTextBlock.vue'
import FaqBlock from 'src/components/blocks/FaqBlock.vue'
import TimelineBlock from 'src/components/blocks/TimelineBlock.vue'
import TabsBlock from 'src/components/blocks/TabsBlock.vue'
import CountdownBlock from 'src/components/blocks/CountdownBlock.vue'
import CarouselBlock from 'src/components/blocks/CarouselBlock.vue'
import SocialLinksBlock from 'src/components/blocks/SocialLinksBlock.vue'
import SocialProfileBlock from 'src/components/blocks/SocialProfileBlock.vue'
import MenuWidget from 'src/components/blocks/MenuWidget.vue'
import LanguageSwitcherBlock from 'src/components/blocks/LanguageSwitcherBlock.vue'
import PushNotificationsBlock from 'src/components/blocks/PushNotificationsBlock.vue'
import BookingBlock from 'src/components/blocks/BookingBlock.vue'
import ContactCardBlock from 'src/components/blocks/ContactCardBlock.vue'
import BkHeroBlock from 'src/components/blocks/bk/BkHeroBlock.vue'
import BkServicesBlock from 'src/components/blocks/bk/BkServicesBlock.vue'
import BkHoursBlock from 'src/components/blocks/bk/BkHoursBlock.vue'
import BkLocationBlock from 'src/components/blocks/bk/BkLocationBlock.vue'
import BkPolicyBlock from 'src/components/blocks/bk/BkPolicyBlock.vue'
import BkTeamBlock from 'src/components/blocks/bk/BkTeamBlock.vue'
import BkGalleryBlock from 'src/components/blocks/bk/BkGalleryBlock.vue'
import BkNewsBlock from 'src/components/blocks/bk/BkNewsBlock.vue'
import BkBookBarBlock from 'src/components/blocks/bk/BkBookBarBlock.vue'

export const blockComponents = {
  booking: BookingBlock,
  contact_card: ContactCardBlock,
  heading: HeadingBlock,
  text_block: TextBlock,
  image_block: ImageBlock,
  button: ButtonBlock,
  spacer: SpacerBlock,
  testimonials: TestimonialsSection,
  advantages: AdvantagesSection,
  video: VideoBlock,
  icon_list: IconListBlock,
  icon: IconBlock,
  logo: LogoBlock,
  running_text: RunningTextBlock,
  faq: FaqBlock,
  timeline: TimelineBlock,
  tabs: TabsBlock,
  countdown: CountdownBlock,
  // Pictures only: a carousel of products or categories has nothing to show here.
  carousel: CarouselBlock,
  social_links: SocialLinksBlock,
  social_profile: SocialProfileBlock,
  menu_widget: MenuWidget,
  language_switcher: LanguageSwitcherBlock,
  push_notifications: PushNotificationsBlock,
  // The booking page (/booking/:id): loaded only there.
  booking_details: defineAsyncComponent(() => import('src/components/blocks/shop/BookingDetailsBlock.vue')),
  booking_message: defineAsyncComponent(() => import('src/components/blocks/shop/BookingMessageBlock.vue')),
  // The booking page's own blocks (design round 2026-12-03; schema kinds ['bookings']).
  bk_hero: BkHeroBlock,
  bk_services: BkServicesBlock,
  bk_hours: BkHoursBlock,
  bk_location: BkLocationBlock,
  bk_policy: BkPolicyBlock,
  bk_team: BkTeamBlock,
  bk_gallery: BkGalleryBlock,
  bk_book_bar: BkBookBarBlock,
  bk_news: BkNewsBlock,
}
