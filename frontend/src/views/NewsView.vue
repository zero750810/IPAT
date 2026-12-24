<template>
  <div>
    <PageHero title="最新消息" eyebrow="NEWS" />

    <section class="sec">
      <div class="container">
        <LoadingSpinner v-if="loading" />
        <p v-else-if="loadError" class="text-danger" role="alert">
          讀取失敗
          <button type="button" class="btn btn-sm btn-outline-primary ms-2" @click="load">重試</button>
        </p>
        <p v-else-if="newsList.length === 0" class="text-sub">目前沒有消息</p>
        <div v-else class="row row-cols-1 row-cols-md-3 g-4 g-lg-5">
          <div
            v-for="item in newsList"
            :key="item.id"
            class="col"
          >
            <button type="button" class="news-item" @click="openModal(item)">
              <img v-if="item.image_url" :src="item.image_url" class="news-item-img" :alt="item.title" />
              <span class="news-item-date">{{ formatDate(item.updated_at) }}</span>
              <span class="news-item-title">{{ item.title }}</span>
              <span class="news-item-text">{{ truncate(item.content, 40) }}</span>
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Modal -->
    <div
      v-if="showModal && selectedItem"
      class="modal fade show d-block"
      tabindex="-1"
      @click.self="showModal = false"
    >
      <div class="modal-dialog modal-lg">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">{{ selectedItem.title }}</h5>
            <button
              type="button"
              class="btn-close"
              aria-label="關閉"
              @click="showModal = false"
            ></button>
          </div>
          <div class="modal-body">
            <p class="text-muted">
              {{ formatDate(selectedItem.updated_at) }}
            </p>
            <img v-if="selectedItem.image_url" :src="selectedItem.image_url" class="img-fluid mb-3" :alt="selectedItem.title" />
            <div v-html="safeHtml(selectedItem.content)"></div>
            <div v-if="parseUrls(selectedItem.urls).length" class="mt-3">
              <a
                v-for="(urlItem, index) in parseUrls(selectedItem.urls)"
                :key="index"
                :href="urlItem.link"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn-outline-primary me-2 mb-2"
              >
                {{ urlItem.text }}
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div v-if="showModal" class="modal-backdrop fade show"></div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useNews } from '../composables/useApi'
import PageHero from '../components/PageHero.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import type { News } from '../types'
import { parseUrls, safeHtml } from '../utils/content'

const { news: newsList, loading, fetchNews } = useNews()
const selectedItem = ref<News | null>(null)
const showModal = ref(false)

function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('zh-TW', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

function truncate(text: string, length: number): string {
  const stripped = text.replace(/<[^>]*>/g, '')
  return stripped.length > length ? stripped.slice(0, length) + '...' : stripped
}

function openModal(item: News) {
  selectedItem.value = item
  showModal.value = true
}

const loadError = ref(false)

async function load() {
  loadError.value = false
  try {
    await fetchNews()
  } catch {
    loadError.value = true
  }
}

onMounted(load)
</script>
