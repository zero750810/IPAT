<script setup lang="ts">
// 文章卡：首頁與文章專區共用
import type { ArticleSummary } from '../types'
import { formatDate } from '../utils/date'

defineProps<{ article: ArticleSummary }>()
</script>

<template>
  <RouterLink :to="`/articles/${article.id}`" class="news-item article-card">
    <img v-if="article.image_url" :src="article.image_url" class="news-item-img" alt="" loading="lazy" />
    <span v-if="article.category" class="article-category">{{ article.category }}</span>
    <span class="news-item-title">{{ article.title }}</span>
    <span class="news-item-text">{{ article.excerpt }}</span>
    <span class="news-item-date">{{ [article.author, formatDate(article.published_at)].filter(Boolean).join('　·　') }}</span>
  </RouterLink>
</template>
