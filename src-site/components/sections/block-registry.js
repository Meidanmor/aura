/**
 * The Store builder blocks a website without a store can draw: replaces src/components/sections/block-registry.js
 * in the website build. A type that isn't here is simply not drawn: products, cart, wishlist, accounts, courses,
 * personal offers and push notifications. A new block for every site: add it here too.
 */
import { defineAsyncComponent } from 'vue'
import TestimonialsSection from 'src/components/sections/TestimonialsSection.vue'
import LatestPostsSection from 'src/components/sections/LatestPostsSection.vue'
import AdvantagesSection from 'src/components/sections/AdvantagesSection.vue'
import TextBlock from 'src/components/sections/TextBlock.vue'
import ImageBlock from 'src/components/sections/ImageBlock.vue'
import SpacerBlock from 'src/components/sections/SpacerBlock.vue'
import PostTitleBlock from 'src/components/blocks/blog/PostTitleBlock.vue'
import PostMetaBlock from 'src/components/blocks/blog/PostMetaBlock.vue'
import PostImageBlock from 'src/components/blocks/blog/PostImageBlock.vue'
import PostContentBlock from 'src/components/blocks/blog/PostContentBlock.vue'
import PostMoreBlock from 'src/components/blocks/blog/PostMoreBlock.vue'
import PostBackBlock from 'src/components/blocks/blog/PostBackBlock.vue'
import PostAuthorBlock from 'src/components/blocks/blog/PostAuthorBlock.vue'
import AuthorProfileBlock from 'src/components/blocks/blog/AuthorProfileBlock.vue'
import AuthorsListBlock from 'src/components/blocks/blog/AuthorsListBlock.vue'
import BlogTitleBlock from 'src/components/blocks/blog/BlogTitleBlock.vue'
import BlogCategoriesBlock from 'src/components/blocks/blog/BlogCategoriesBlock.vue'
import BlogPostsBlock from 'src/components/blocks/blog/BlogPostsBlock.vue'
import HeadingBlock from 'src/components/blocks/HeadingBlock.vue'
import ButtonBlock from 'src/components/blocks/ButtonBlock.vue'
import FormBlock from 'src/components/blocks/FormBlock.vue'
import VideoBlock from 'src/components/blocks/VideoBlock.vue'
import IconListBlock from 'src/components/blocks/IconListBlock.vue'
import IconBlock from 'src/components/blocks/IconBlock.vue'
import LogoBlock from 'src/components/blocks/LogoBlock.vue'
import RunningTextBlock from 'src/components/blocks/RunningTextBlock.vue'
import FaqBlock from 'src/components/blocks/FaqBlock.vue'
import TimelineBlock from 'src/components/blocks/TimelineBlock.vue'
import PaymentIconsBlock from 'src/components/blocks/PaymentIconsBlock.vue'
import TabsBlock from 'src/components/blocks/TabsBlock.vue'
import CountdownBlock from 'src/components/blocks/CountdownBlock.vue'
import CarouselBlock from 'src/components/blocks/CarouselBlock.vue'
import SocialLinksBlock from 'src/components/blocks/SocialLinksBlock.vue'
import SocialFeedBlock from 'src/components/blocks/SocialFeedBlock.vue'
import SocialEmbedBlock from 'src/components/blocks/SocialEmbedBlock.vue'
import SocialProfileBlock from 'src/components/blocks/SocialProfileBlock.vue'
import HtmlBlock from 'src/components/blocks/HtmlBlock.vue'
import Model3dBlock from 'src/components/blocks/Model3dBlock.vue'
import MenuWidget from 'src/components/blocks/MenuWidget.vue'
import LanguageSwitcherBlock from 'src/components/blocks/LanguageSwitcherBlock.vue'
import SearchBlock from 'src/components/blocks/SearchBlock.vue'
import BookingBlock from 'src/components/blocks/BookingBlock.vue'
import ContactCardBlock from 'src/components/blocks/ContactCardBlock.vue'
import LoopImage from 'src/components/loops/LoopImage.vue'
import LoopText from 'src/components/loops/LoopText.vue'
import LoopStars from 'src/components/loops/LoopStars.vue'

export const blockComponents = {
  heading: HeadingBlock,
  text_block: TextBlock,
  image_block: ImageBlock,
  button: ButtonBlock,
  spacer: SpacerBlock,
  form: FormBlock,
  booking: BookingBlock,
  contact_card: ContactCardBlock,
  latest_posts: LatestPostsSection,
  post_title: PostTitleBlock,
  post_meta: PostMetaBlock,
  post_featured_image: PostImageBlock,
  post_content: PostContentBlock,
  post_more: PostMoreBlock,
  post_back: PostBackBlock,
  post_author: PostAuthorBlock,
  author_profile: AuthorProfileBlock,
  authors_list: AuthorsListBlock,
  blog_title: BlogTitleBlock,
  blog_categories: BlogCategoriesBlock,
  blog_posts: BlogPostsBlock,
  testimonials: TestimonialsSection,
  advantages: AdvantagesSection,
  video: VideoBlock,
  icon_list: IconListBlock,
  icon: IconBlock,
  logo: LogoBlock,
  running_text: RunningTextBlock,
  faq: FaqBlock,
  timeline: TimelineBlock,
  payment_icons: PaymentIconsBlock,
  tabs: TabsBlock,
  countdown: CountdownBlock,
  // Slides, pictures and logos: a carousel of products or categories is empty here.
  carousel: CarouselBlock,
  social_links: SocialLinksBlock,
  social_feed: SocialFeedBlock,
  social_embed: SocialEmbedBlock,
  social_profile: SocialProfileBlock,
  html_block: HtmlBlock,
  model_3d: Model3dBlock,
  menu_widget: MenuWidget,
  language_switcher: LanguageSwitcherBlock,
  search: SearchBlock,
  // Card designs of blog posts and reviews.
  lpo_image: LoopImage,
  lpo_title: LoopText, lpo_date: LoopText, lpo_excerpt: LoopText, lpo_category: LoopText,
  lr_text: LoopText, lr_name: LoopText, lr_verified: LoopText, lr_product: LoopText,
  lr_stars: LoopStars,
  // The booking page (/booking/:id): loaded only there.
  booking_details: defineAsyncComponent(() => import('src/components/blocks/shop/BookingDetailsBlock.vue')),
  booking_message: defineAsyncComponent(() => import('src/components/blocks/shop/BookingMessageBlock.vue')),
}
