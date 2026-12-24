<template>
  <div>
    <PageHero title="成員介紹" eyebrow="MEMBERS" />

    <!-- 成員列表 -->
    <section class="sec">
      <div class="container">
        <LoadingSpinner v-if="loading" />
        <p v-else-if="loadError" class="text-danger" role="alert">
          {{ loadError }}
          <button type="button" class="btn btn-sm btn-outline-primary ms-2" @click="load">重試</button>
        </p>
        <div v-else class="member-list">
          <article
            v-for="member in members"
            :key="member.id"
            class="member-item"
          >
            <img
              :src="imageErrors.has(member.id) || !member.image_url ? FALLBACK_IMAGE : member.image_url"
              class="member-photo"
              :alt="member.name"
              @error="onImageError(member.id)"
            />
            <div class="member-body">
              <h2 class="member-name">{{ member.name }}</h2>
              <p v-if="parseTags(member.tags).length" class="member-tags">{{ parseTags(member.tags).join('、') }}</p>
              <div class="rich-text" v-html="safeHtml(member.introduction)"></div>
              <div v-if="parseUrls(member.urls).length" class="mt-3">
                <a
                  v-for="(urlItem, index) in parseUrls(member.urls)"
                  :key="index"
                  :href="urlItem.link"
                  class="btn btn-outline-primary me-2 mb-2"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {{ urlItem.text }}
                </a>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useMembers } from '../composables/useApi'
import { parseUrls, safeHtml } from '../utils/content'
import PageHero from '../components/PageHero.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'

const { members, loading, fetchMembers } = useMembers()
const FALLBACK_IMAGE = '/img/logo-150x150.jpeg'
const loadError = ref('')
const imageErrors = ref<Set<string>>(new Set())

function parseTags(tags: string): string[] {
  try {
    return JSON.parse(tags)
  } catch {
    return []
  }
}

function onImageError(id: string) {
  if (imageErrors.value.has(id)) return
  imageErrors.value.add(id)
  imageErrors.value = new Set(imageErrors.value)
}

async function load() {
  loadError.value = ''
  try {
    await fetchMembers()
  } catch {
    loadError.value = '讀取失敗，請重新整理'
  }
}

onMounted(load)
</script>
