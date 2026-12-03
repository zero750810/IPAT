<template>
  <div>
    <!-- 成員列表 -->
    <section class="py-5">
      <div class="container">
        <SectionTitle title="成員介紹" />
        <LoadingSpinner v-if="loading" />
        <p v-else-if="loadError" class="text-danger mt-4" role="alert">
          {{ loadError }}
          <button type="button" class="btn btn-sm btn-outline-primary ms-2" @click="load">重試</button>
        </p>
        <div v-else class="row mt-4">
          <div
            v-for="member in members"
            :key="member.id"
            class="col-md-12 mb-4"
          >
            <div class="card member-card">
              <div class="row g-0">
                <div class="col-md-1"></div>
                <div class="col-md-3">
                  <img
                    :src="imageErrors.has(member.id) || !member.image_url ? FALLBACK_IMAGE : member.image_url"
                    class="img-fluid rounded-start"
                    :alt="member.name"
                    @error="onImageError(member.id)"
                  />
                </div>
                <div class="col-md-7">
                  <div class="card-body">
                    <h5>{{ member.name }} - {{ parseTags(member.tags).join('、') }}</h5>
                    <p v-html="safeHtml(member.introduction)"></p>
                    <div v-if="parseUrls(member.urls).length">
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
                </div>
                <div class="col-md-1"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useMembers } from '../composables/useApi'
import { parseUrls, safeHtml } from '../utils/content'
import SectionTitle from '../components/SectionTitle.vue'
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
