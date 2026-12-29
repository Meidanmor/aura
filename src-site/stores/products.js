/** A website has no products: replaces src/stores/products.js. Every list is empty and nothing is asked. */
import { ref } from 'vue'

const empty = async () => []

export const totalProducts = ref(0)
export const totalPages = ref(1)

export default {
  products: ref([]),
  categories: ref([]),
  initialized: ref(true),
  productsLoading: ref(false),
  totalProducts,
  totalPages,
  getById: () => null,
  fetchById: async () => null,
  queryProducts: empty,
  queryCategories: empty,
  prefetchCategories: empty,
  getFeaturedProducts: empty,
}
