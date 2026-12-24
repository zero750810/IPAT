<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useArticles } from '../composables/useApi'
import ArticleCard from '../components/ArticleCard.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import PageHero from '../components/PageHero.vue'

const { articles, loading, fetchArticles } = useArticles()
const route = useRoute()
const loadError = ref(false)
const showCount = ref(9)

// 分類記在網址上：點進文章再返回，還是停在同一類
const categories = computed(() => [...new Set(articles.value.map((a) => a.category).filter(Boolean))])
const category = computed(() => {
  const q = route.query.category
  return typeof q === 'string' && categories.value.includes(q) ? q : ''
})
const filtered = computed(() => articles.value.filter((a) => !category.value || a.category === category.value))

async function load() {
  loadError.value = false
  try {
    await fetchArticles()
  } catch {
    loadError.value = true
  }
}
onMounted(load)
</script>

<template>
  <div>
    <PageHero title="文章專區" eyebrow="ARTICLES" />
    <section class="sec">
      <div class="container">
        <LoadingSpinner v-if="loading" />
        <p v-else-if="loadError" class="text-danger" role="alert">
          讀取失敗
          <button type="button" class="btn btn-sm btn-outline-primary ms-2" @click="load">重試</button>
        </p>
        <p v-else-if="articles.length === 0" class="text-sub">目前沒有文章</p>
        <template v-else>
          <nav v-if="categories.length > 1" class="article-filter" aria-label="文章分類">
            <RouterLink to="/articles" replace :class="{ 'is-on': !category }" :aria-current="!category || undefined">全部</RouterLink>
            <RouterLink
              v-for="name in categories"
              :key="name"
              :to="{ path: '/articles', query: { category: name } }"
              replace
              :class="{ 'is-on': category === name }"
              :aria-current="category === name || undefined"
            >{{ name }}</RouterLink>
          </nav>
          <div class="row row-cols-1 row-cols-md-2 row-cols-lg-3 g-4 g-lg-5">
            <div v-for="article in filtered.slice(0, showCount)" :key="article.id" class="col">
              <ArticleCard :article="article" />
            </div>
          </div>
          <div v-if="showCount < filtered.length" class="text-center mt-5">
            <button type="button" class="btn btn-outline-primary" @click="showCount += 9">加載更多</button>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>
