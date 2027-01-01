/**
 * Every Store builder block the storefront can draw, by its type (SectionTemplate.vue draws them).
 * To add a block type: register its component here. The Openly Bookings build (QWOO_APP=book) uses
 * its own, shorter list instead: src-book/components/sections/block-registry.js.
 */
import CategoryGridSection from './CategoryGridSection.vue'
import TestimonialsSection from './TestimonialsSection.vue'
import FeaturedProductsSection from './FeaturedProductsSection.vue'
import LatestPostsSection from './LatestPostsSection.vue'
import PostTitleBlock from '../blocks/blog/PostTitleBlock.vue'
import PostMetaBlock from '../blocks/blog/PostMetaBlock.vue'
import PostImageBlock from '../blocks/blog/PostImageBlock.vue'
import PostContentBlock from '../blocks/blog/PostContentBlock.vue'
import PostMoreBlock from '../blocks/blog/PostMoreBlock.vue'
import PostBackBlock from '../blocks/blog/PostBackBlock.vue'
import PostAuthorBlock from '../blocks/blog/PostAuthorBlock.vue'
import AuthorProfileBlock from '../blocks/blog/AuthorProfileBlock.vue'
import AuthorsListBlock from '../blocks/blog/AuthorsListBlock.vue'
import BlogTitleBlock from '../blocks/blog/BlogTitleBlock.vue'
import BlogCategoriesBlock from '../blocks/blog/BlogCategoriesBlock.vue'
import BlogPostsBlock from '../blocks/blog/BlogPostsBlock.vue'
import AdvantagesSection from './AdvantagesSection.vue'
import TextBlock from './TextBlock.vue'
import ImageBlock from './ImageBlock.vue'
import SpacerBlock from './SpacerBlock.vue'
import HeadingBlock from '../blocks/HeadingBlock.vue'
import ButtonBlock from '../blocks/ButtonBlock.vue'
import FormBlock from '../blocks/FormBlock.vue'
import VideoBlock from '../blocks/VideoBlock.vue'
import IconListBlock from '../blocks/IconListBlock.vue'
import IconBlock from '../blocks/IconBlock.vue'
import LogoBlock from '../blocks/LogoBlock.vue'
import RunningTextBlock from '../blocks/RunningTextBlock.vue'
import FaqBlock from '../blocks/FaqBlock.vue'
import TimelineBlock from '../blocks/TimelineBlock.vue'
import PaymentIconsBlock from '../blocks/PaymentIconsBlock.vue'
import TabsBlock from '../blocks/TabsBlock.vue'
import CountdownBlock from '../blocks/CountdownBlock.vue'
import ProductGridBlock from '../blocks/ProductGridBlock.vue'
import ProductSetBlock from '../blocks/ProductSetBlock.vue'
import CarouselBlock from '../blocks/CarouselBlock.vue'
import SocialLinksBlock from '../blocks/SocialLinksBlock.vue'
import SocialFeedBlock from '../blocks/SocialFeedBlock.vue'
import SocialEmbedBlock from '../blocks/SocialEmbedBlock.vue'
import SocialProfileBlock from '../blocks/SocialProfileBlock.vue'
import HtmlBlock from '../blocks/HtmlBlock.vue'
import Model3dBlock from '../blocks/Model3dBlock.vue'
import MenuWidget from '../blocks/MenuWidget.vue'
import LanguageSwitcherBlock from '../blocks/LanguageSwitcherBlock.vue'
import PushNotificationsBlock from '../blocks/PushNotificationsBlock.vue'
import LoopImage from '../loops/LoopImage.vue'
import LoopText from '../loops/LoopText.vue'
import LoopPrice from '../loops/LoopPrice.vue'
import LoopStars from '../loops/LoopStars.vue'
import LoopCartButton from '../loops/LoopCartButton.vue'
import LoopAttribute from '../loops/LoopAttribute.vue'
import MiniCartBlock from "components/blocks/MiniCartBlock.vue";
import MiniWishlistBlock from "components/blocks/MiniWishlistBlock.vue";
import SearchBlock from "components/blocks/SearchBlock.vue";
import { shopBlocks } from '../blocks/shop/index.js'
import { accountBlocks } from '../blocks/account/index.js'
import AccountWidgetBlock from 'components/blocks/AccountWidgetBlock.vue'
import PersonalizedOfferBlock from 'components/blocks/PersonalizedOfferBlock.vue'
import BookingBlock from 'components/blocks/BookingBlock.vue'
import ContactCardBlock from 'components/blocks/ContactCardBlock.vue'
import CourseOutlineBlock from 'components/blocks/CourseOutlineBlock.vue'

export const blockComponents = {
  personalized_offer: PersonalizedOfferBlock,
  booking: BookingBlock,
  contact_card: ContactCardBlock,
  course_outline: CourseOutlineBlock,
  heading: HeadingBlock,
  text_block: TextBlock,
  image_block: ImageBlock,
  button: ButtonBlock,
  spacer: SpacerBlock,
  form: FormBlock,
  featured_products: FeaturedProductsSection,
  latest_posts: LatestPostsSection,
  // Blog templates (Store builder → Blog): the post or posts of the page.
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
  category_grid: CategoryGridSection,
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
  product_grid: ProductGridBlock,
  product_set: ProductSetBlock,
  carousel: CarouselBlock,
  social_links: SocialLinksBlock,
  social_feed: SocialFeedBlock,
  social_embed: SocialEmbedBlock,
  social_profile: SocialProfileBlock,
  html_block: HtmlBlock,
  model_3d: Model3dBlock,
  menu_widget: MenuWidget,
  language_switcher: LanguageSwitcherBlock,
  push_notifications: PushNotificationsBlock,
  mini_cart: MiniCartBlock,
  mini_wishlist: MiniWishlistBlock,
  search: SearchBlock,
  account_widget: AccountWidgetBlock,
  // Card designs (src/components/loops): the card's own item.
  lp_image: LoopImage, lc_image: LoopImage, lpo_image: LoopImage,
  lp_title: LoopText, lp_excerpt: LoopText, lp_category: LoopText,
  lc_name: LoopText, lc_count: LoopText, lc_description: LoopText,
  lpo_title: LoopText, lpo_date: LoopText, lpo_excerpt: LoopText, lpo_category: LoopText,
  lr_text: LoopText, lr_name: LoopText, lr_verified: LoopText, lr_product: LoopText,
  lp_price: LoopPrice,
  lp_rating: LoopStars, lr_stars: LoopStars,
  lp_cart: LoopCartButton,
  lp_attribute: LoopAttribute,
  ...shopBlocks,
  ...accountBlocks,
}
