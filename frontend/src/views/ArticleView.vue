<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ApiError, fetchArticle } from '../composables/useApi'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import type { Article } from '../types'
import { safeHtml } from '../utils/content'
import { formatDate } from '../utils/date'

const props = defineProps<{ id: string }>()
const SITE_TITLE = '國際遊戲協會台灣分會 IPAT'

const article = ref<Article | null>(null)
const state = ref<'loading' | 'ready' | 'missing' | 'error'>('loading')

async function load() {
  const id = props.id
  state.value = 'loading'
  try {
    const found = await fetchArticle(id)
    if (id !== props.id) return
    article.value = found
    state.value = 'ready'
    document.title = `${found.title}｜國際遊戲協會台灣分會`
  } catch (e) {
    if (id !== props.id) return
    state.value = e instanceof ApiError && e.status === 404 ? 'missing' : 'error'
    document.title = SITE_TITLE
  }
}
watch(() => props.id, load, { immediate: true })
onBeforeUnmount(() => { document.title = SITE_TITLE })
</script>

<template>
  <article class="article-page">
    <div class="container">
      <RouterLink to="/articles" class="link-more">文章專區</RouterLink>
      <LoadingSpinner v-if="state === 'loading'" />
      <p v-else-if="state === 'missing'" class="mt-5" role="alert">找不到這篇文章，可能已經下架。</p>
      <p v-else-if="state === 'error'" class="text-danger mt-5" role="alert">
        讀取失敗
        <button type="button" class="btn btn-sm btn-outline-primary ms-2" @click="load">重試</button>
      </p>
      <template v-else-if="article">
        <header class="article-head">
          <RouterLink v-if="article.category" :to="{ path: '/articles', query: { category: article.category } }" class="article-category">{{ article.category }}</RouterLink>
          <h1 class="article-title">{{ article.title }}</h1>
          <p class="article-meta">{{ [article.author, formatDate(article.published_at)].filter(Boolean).join('　·　') }}</p>
        </header>
        <img v-if="article.image_url" :src="article.image_url" class="article-cover" alt="" />
        <div class="rich-text article-body" v-html="safeHtml(article.content)"></div>
      </template>
    </div>
  </article>
</template>
