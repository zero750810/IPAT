<template>
  <div>
    <!-- 主視覺 -->
    <section class="home-hero">
      <div class="container">
        <div class="eyebrow eyebrow-light eyebrow-rule">依循聯合國兒童人權公約</div>
        <h1 class="home-hero-title">遊戲，<br><span class="text-nowrap">是一種<span class="hl">權利</span>。</span></h1>
        <div class="home-hero-foot">
          <p class="home-hero-lead">國際遊戲協會台灣分會致力於保障所有兒童的遊戲權利，並促進兒童、青年直至銀髮樂齡者之遊戲權利與機會。</p>
          <div class="home-hero-actions">
            <RouterLink to="/about" class="btn btn-accent btn-lg">認識我們的宗旨</RouterLink>
            <RouterLink to="/courses" class="btn btn-ghost-light btn-lg">課程與報名</RouterLink>
          </div>
        </div>
      </div>
    </section>

    <!-- 宗旨 -->
    <section class="home-mission">
      <div class="container home-mission-in">
        <span class="home-mission-label">我們的宗旨</span>
        <p class="home-mission-text">促進兒童與家庭各年齡層的健康與教育福祉，並依照聯合國兒童人權公約，致力於保障所有兒童的遊戲權利。</p>
      </div>
    </section>

    <!-- 關於我們 -->
    <section class="sec">
      <div class="container">
        <div class="row g-4 g-lg-5">
          <div class="col-lg-4">
            <SectionTitle title="關於我們" eyebrow="ABOUT" />
            <img src="/img/about.jpg" class="img-fluid mt-3" alt="孩子與大人一起玩積木" />
          </div>
          <div class="col-lg-8">
            <p class="lead-serif">本會為國際遊戲協會在台灣成立的分會，為認同國際遊戲協會之宗旨，在台依法設立、非以營利為目的之社會團體。</p>
            <p class="text-sub">國際遊戲協會台灣分會提供一個國際論壇平台，促進所有兒童、青年直至銀髮樂齡者之遊戲權利與機會。</p>
            <ol class="pillars">
              <li>
                <span class="pillars-no" aria-hidden="true">01</span>
                <div>
                  <div class="pillars-title">保障遊戲權利</div>
                  <div class="text-sub">依照聯合國兒童人權公約，致力於保障所有兒童的遊戲權利。</div>
                </div>
              </li>
              <li>
                <span class="pillars-no" aria-hidden="true">02</span>
                <div>
                  <div class="pillars-title">推動遊戲學習</div>
                  <div class="text-sub">增強人際互動功能，開展閒暇時間利用和遊戲學習方案。</div>
                </div>
              </li>
              <li>
                <span class="pillars-no" aria-hidden="true">03</span>
                <div>
                  <div class="pillars-title">改善遊戲環境</div>
                  <div class="text-sub">改善與提供遊戲環境、發展遊具、玩物與遊戲空間。</div>
                </div>
              </li>
            </ol>
            <RouterLink to="/about" class="link-more">關於我們與本會組織</RouterLink>
          </div>
        </div>
      </div>
    </section>

    <!-- 最新課程 -->
    <section class="sec sec-soft">
      <div class="container">
        <div class="sec-row">
          <SectionTitle title="最新課程" eyebrow="COURSES" />
          <RouterLink to="/courses" class="link-more">全部課程</RouterLink>
        </div>
        <LoadingSpinner v-if="coursesLoading" />
        <p v-else-if="coursesError" class="text-danger mt-4" role="alert">
          讀取失敗
          <button type="button" class="btn btn-sm btn-outline-primary ms-2" @click="loadCourses">重試</button>
        </p>
        <p v-else-if="coursesList.length === 0" class="text-sub mt-4">目前沒有開放的課程</p>
        <ul v-else class="course-rows">
          <li
            v-for="course in visibleCourses"
            :key="course.id"
            class="course-row"
            :class="{ 'is-ended': isCourseEnded(course.start_date) }"
          >
            <button type="button" class="course-row-main" @click="openCourseModal(course)">
              <span class="course-row-time">{{ formatCourseTime(course.start_date, course.end_date) }}</span>
              <span class="course-row-body">
                <span class="course-row-title">{{ course.title }}</span>
                <span class="course-row-meta">
                  <span><i class="bi bi-person" aria-hidden="true"></i> {{ course.teacher }}</span>
                  <span><i class="bi bi-currency-dollar" aria-hidden="true"></i> {{ formatPrice(course.price) }}</span>
                  <span v-if="formatSeats(course, isCourseEnded(course.start_date))"><i class="bi bi-people" aria-hidden="true"></i> {{ formatSeats(course, isCourseEnded(course.start_date)) }}</span>
                </span>
              </span>
            </button>
            <router-link
              v-if="canRegister(course)"
              :to="{ path: '/courses', query: { course: course.id } }"
              class="btn btn-primary"
            >
              我要報名
            </router-link>
            <span v-else-if="isCourseEnded(course.start_date)" class="badge bg-secondary">已結束</span>
          </li>
        </ul>
        <div
          v-if="coursesShowCount < coursesList.length"
          class="text-center mt-4"
        >
          <button
            class="btn btn-outline-primary"
            @click="coursesShowCount += 6"
          >
            加載更多
          </button>
        </div>
      </div>
    </section>

    <!-- 最新消息 -->
    <section class="sec">
      <div class="container">
        <div class="sec-row">
          <SectionTitle title="最新消息" eyebrow="NEWS" />
          <RouterLink to="/news" class="link-more">全部消息</RouterLink>
        </div>
        <LoadingSpinner v-if="newsLoading" />
        <p v-else-if="newsError" class="text-danger mt-4" role="alert">
          讀取失敗
          <button type="button" class="btn btn-sm btn-outline-primary ms-2" @click="loadNews">重試</button>
        </p>
        <div v-else class="row g-4 g-lg-5 mt-0">
          <div
            v-for="item in visibleNews"
            :key="item.id"
            class="col-md-4"
          >
            <button type="button" class="news-item" @click="openNewsModal(item)">
              <span class="news-item-date">{{ formatDate(item.updated_at) }}</span>
              <span class="news-item-title">{{ item.title }}</span>
              <span class="news-item-text">{{ truncate(item.content, 40) }}</span>
            </button>
          </div>
        </div>
        <div v-if="newsShowCount < newsList.length" class="text-center mt-4">
          <button class="btn btn-outline-primary" @click="newsShowCount += 6">
            加載更多
          </button>
        </div>
      </div>
    </section>

    <!-- 活動花絮 -->
    <section v-if="albumsLoading || albumsList.length" class="sec pt-0">
      <div class="container">
        <SectionTitle title="活動花絮" eyebrow="GALLERY" />
        <LoadingSpinner v-if="albumsLoading" />
        <div v-else class="row g-4 mt-0">
          <div
            v-for="album in visibleAlbums"
            :key="album.id"
            class="col-6 col-md-4"
          >
            <a :href="safeUrl(album.url) ?? undefined" target="_blank" rel="noopener noreferrer" class="album-card">
              <img
                v-if="album.image_url"
                :src="album.image_url"
                :alt="album.title"
              />
              <span class="album-card-title">{{ album.title }}</span>
            </a>
          </div>
        </div>
        <div v-if="albumsShowCount < albumsList.length" class="text-center mt-4">
          <button class="btn btn-outline-primary" @click="albumsShowCount += 6">
            加載更多
          </button>
        </div>
      </div>
    </section>

    <!-- 消息 Modal -->
    <div
      v-if="showNewsModal && selectedNews"
      class="modal fade show d-block"
      tabindex="-1"
      @click.self="showNewsModal = false"
    >
      <div class="modal-dialog modal-lg">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">{{ selectedNews.title }}</h5>
            <button
              type="button"
              class="btn-close"
              aria-label="關閉"
              @click="showNewsModal = false"
            ></button>
          </div>
          <div class="modal-body">
            <p class="text-muted">
              {{ formatDate(selectedNews.updated_at) }}
            </p>
            <div v-html="safeHtml(selectedNews.content)"></div>
            <div v-if="parseUrls(selectedNews.urls).length" class="mt-3">
              <a
                v-for="(urlItem, index) in parseUrls(selectedNews.urls)"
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
    <div v-if="showNewsModal" class="modal-backdrop fade show"></div>

    <!-- 課程 Modal -->
    <div
      v-if="showCourseModal && selectedCourse"
      class="modal fade show d-block"
      tabindex="-1"
      @click.self="showCourseModal = false"
    >
      <div class="modal-dialog modal-lg">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">{{ selectedCourse.title }}</h5>
            <button
              type="button"
              class="btn-close"
              aria-label="關閉"
              @click="showCourseModal = false"
            ></button>
          </div>
          <div class="modal-body">
            <p><strong>講師：</strong>{{ selectedCourse.teacher }}</p>
            <p><strong>地點：</strong>{{ selectedCourse.location }}</p>
            <p><strong>費用：</strong>{{ formatPrice(selectedCourse.price) }}</p>
            <p><strong>時間：</strong>{{ formatCourseTime(selectedCourse.start_date, selectedCourse.end_date) }}</p>
            <p v-if="formatSeats(selectedCourse, isCourseEnded(selectedCourse.start_date))"><strong>名額：</strong>{{ formatSeats(selectedCourse, isCourseEnded(selectedCourse.start_date)) }}</p>
            <div v-if="selectedCourse.description" v-html="safeHtml(selectedCourse.description)"></div>
            <div v-if="parseUrls(selectedCourse.urls).length" class="mt-3">
              <a
                v-for="(urlItem, index) in parseUrls(selectedCourse.urls)"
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
          <div v-if="canRegister(selectedCourse)" class="modal-footer">
            <router-link
              :to="{ path: '/courses', query: { course: selectedCourse.id } }"
              class="btn btn-primary"
              @click="showCourseModal = false"
            >
              我要報名
            </router-link>
          </div>
        </div>
      </div>
    </div>
    <div v-if="showCourseModal" class="modal-backdrop fade show"></div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useNews, useCourses, usePhotoAlbums } from '../composables/useApi'
import SectionTitle from '../components/SectionTitle.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import type { News, Course } from '../types'
import { formatCourseRange, isCourseEnded } from '../../../shared/course-time'
import { parseUrls, safeHtml, safeUrl } from '../utils/content'
import { formatPrice, formatSeats } from '../utils/course'

const { news: newsList, loading: newsLoading, fetchNews } = useNews()
const { courses: coursesList, loading: coursesLoading, fetchCourses } = useCourses()
const { albums: albumsList, loading: albumsLoading, fetchAlbums } = usePhotoAlbums()

const newsShowCount = ref(6)
const coursesShowCount = ref(6)
const albumsShowCount = ref(6)

const selectedNews = ref<News | null>(null)
const showNewsModal = ref(false)
const selectedCourse = ref<Course | null>(null)
const showCourseModal = ref(false)

const visibleNews = computed(() => newsList.value.slice(0, newsShowCount.value))
const visibleCourses = computed(() => coursesList.value.slice(0, coursesShowCount.value))
const visibleAlbums = computed(() => albumsList.value.slice(0, albumsShowCount.value))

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

const formatCourseTime = formatCourseRange
// 已開課的課程不給報名
const canRegister = (course: Course) => !isCourseEnded(course.start_date)

function openNewsModal(item: News) {
  selectedNews.value = item
  showNewsModal.value = true
}

function openCourseModal(course: Course) {
  selectedCourse.value = course
  showCourseModal.value = true
}

const newsError = ref(false)
const coursesError = ref(false)

async function loadNews() {
  newsError.value = false
  try {
    await fetchNews()
  } catch {
    newsError.value = true
  }
}

async function loadCourses() {
  coursesError.value = false
  try {
    await fetchCourses(true)
  } catch {
    coursesError.value = true
  }
}

onMounted(() => {
  loadNews()
  loadCourses()
  fetchAlbums().catch(() => {})
})
</script>
