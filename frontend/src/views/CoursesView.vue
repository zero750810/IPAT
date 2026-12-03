<template>
  <div>
    <!-- 課程須知 -->
    <section class="py-5">
      <div class="container">
        <SectionTitle title="課程須知" />
        <div class="accordion mt-4" id="courseNoticeAccordion">
          <!-- Item 1 -->
          <div class="accordion-item">
            <h2 class="accordion-header" id="headingOne">
              <button
                class="accordion-button collapsed bg-primary text-white"
                type="button"
                data-bs-toggle="collapse"
                data-bs-target="#collapseOne"
                aria-expanded="false"
                aria-controls="collapseOne"
              >
                課程通知及未開成班通知
              </button>
            </h2>
            <div
              id="collapseOne"
              class="accordion-collapse collapse"
              aria-labelledby="headingOne"
              data-bs-parent="#courseNoticeAccordion"
            >
              <div class="accordion-body">
                <ol>
                  <li>本會課程皆以能開成班為前提，如無特殊狀況，最遲於開課前2至3天於本會網站公告上課時間與地點，不另行電話通知，敬請密切注意本會官網公告。</li>
                  <li>課程如因「未達開班人數」或「其他原因」，而無法開班，將於開課日前2至3天前在本會網站公告，您可選擇辦理保留轉班或退費。</li>
                  <li>本會課程開班訊息及相關資訊，均以本會網站公告為準。</li>
                </ol>
              </div>
            </div>
          </div>
          <!-- Item 2 -->
          <div class="accordion-item">
            <h2 class="accordion-header" id="headingTwo">
              <button
                class="accordion-button collapsed bg-primary text-white"
                type="button"
                data-bs-toggle="collapse"
                data-bs-target="#collapseTwo"
                aria-expanded="false"
                aria-controls="collapseTwo"
              >
                課程異動通知
              </button>
            </h2>
            <div
              id="collapseTwo"
              class="accordion-collapse collapse"
              aria-labelledby="headingTwo"
              data-bs-parent="#courseNoticeAccordion"
            >
              <div class="accordion-body">
                <ol>
                  <li>本會保留調整、修訂課程時間、上課地點及老師之權利，如不得已須異動時，異動資訊將在開課前2至3天公布至本會網站。</li>
                  <li>完成報名手續至上課前，課程資訊若有異動，請密切注意本會官網公告。不另以電話通知。</li>
                </ol>
              </div>
            </div>
          </div>
          <!-- Item 3 -->
          <div class="accordion-item">
            <h2 class="accordion-header" id="headingThree">
              <button
                class="accordion-button collapsed bg-primary text-white"
                type="button"
                data-bs-toggle="collapse"
                data-bs-target="#collapseThree"
                aria-expanded="false"
                aria-controls="collapseThree"
              >
                報名及退費
              </button>
            </h2>
            <div
              id="collapseThree"
              class="accordion-collapse collapse"
              aria-labelledby="headingThree"
              data-bs-parent="#courseNoticeAccordion"
            >
              <div class="accordion-body">
                <ol>
                  <li>報名時請以ATM轉帳<br>戶名：{{ BANK.accountName }}<br>銀行代號：{{ BANK.bankCode }}<br>帳號：{{ BANK.accountNumber }}<br>轉帳後請 Email 告知姓名與帳號後 5 碼：<a :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a></li>
                  <li>開課前二週取消上課退費者，退還已繳費用95%。開課前一週取消上課退費者，退還已繳費用75%。開課前5日內因須於課前備妥材料恕不退費。</li>
                  <li>無論退費原因為何，退費時，本會將扣除應退費總金額2%之ATM轉帳手續費。</li>
                  <li>請學員妥慎保管ATM轉帳繳費明細正本，必要時，憑正本辦理退費。</li>
                </ol>
              </div>
            </div>
          </div>
          <!-- Item 4 -->
          <div class="accordion-item">
            <h2 class="accordion-header" id="headingFour">
              <button
                class="accordion-button collapsed bg-primary text-white"
                type="button"
                data-bs-toggle="collapse"
                data-bs-target="#collapseFour"
                aria-expanded="false"
                aria-controls="collapseFour"
              >
                其他注意事項
              </button>
            </h2>
            <div
              id="collapseFour"
              class="accordion-collapse collapse"
              aria-labelledby="headingFour"
              data-bs-parent="#courseNoticeAccordion"
            >
              <div class="accordion-body">
                <ol>
                  <li>上課時手機請關靜音，若需接聯電話時請到教室外，避免干擾課程進行。</li>
                  <li>如遇颱風，上課與否，依照電台或電視台播報政府之規定辦理，本會不另行個別通知。</li>
                  <li>本會不設旁聽席，不接受錄影、照相及攜帶寵物上課。</li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 最新課程 -->
    <section class="py-5 bg-light">
      <div class="container">
        <SectionTitle title="最新課程" />
        <LoadingSpinner v-if="loading" />
        <p v-else-if="loadError" class="text-danger mt-4" role="alert">
          {{ loadError }}
          <button type="button" class="btn btn-sm btn-outline-primary ms-2" @click="load">重試</button>
        </p>
        <p v-else-if="activeCourses.length === 0" class="text-muted mt-4">目前沒有開放的課程</p>
        <div v-else class="row mt-4">
          <div
            v-for="course in activeCourses"
            :key="course.id"
            class="col-md-3 mb-4"
          >
            <div
              class="card h-100"
              :class="{ 'opacity-75': ended(course) }"
              style="cursor: pointer"
              @click="openDetail(course)"
            >
              <img v-if="course.image_url" :src="course.image_url" class="card-img-top" :alt="course.title" />
              <div class="card-body d-flex flex-column">
                <h5 class="card-title">{{ course.title }}</h5>
                <p class="card-text mb-1">
                  <strong>講師：</strong>{{ course.teacher }}
                </p>
                <p class="card-text mb-1">
                  <strong>時間：</strong>{{ formatCourseTime(course.start_date, course.end_date) }}
                </p>
                <p class="card-text mb-1">
                  <strong>費用：</strong>{{ formatPrice(course.price) }}
                </p>
                <p v-if="course.capacity > 0" class="card-text mb-1">
                  <strong>名額：</strong>{{ formatSeats(course, ended(course)) }}
                </p>
                <p v-if="!ended(course) && isFull(course)" class="card-text mb-1 text-danger">已額滿，可報名候補</p>
                <div class="mt-auto pt-2">
                  <span v-if="ended(course)" class="badge bg-secondary">已結束</span>
                  <button
                    v-else
                    type="button"
                    class="btn btn-primary w-100"
                    @click.stop="openRegistration(course)"
                  >
                    {{ isFull(course) ? '報名候補' : '報名' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 課程詳情 Modal -->
    <div
      v-if="showDetailModal && selectedCourse"
      class="modal fade show d-block"
      tabindex="-1"
      @click.self="showDetailModal = false"
    >
      <div class="modal-dialog modal-xl">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">{{ selectedCourse.title }}</h5>
            <button
              type="button"
              class="btn-close"
              @click="showDetailModal = false"
            ></button>
          </div>
          <div class="modal-body">
            <div class="row mb-3">
              <div class="col-md-2">
                <strong>授課教師</strong>
                <p>{{ selectedCourse.teacher }}</p>
              </div>
              <div class="col-md-2">
                <strong>課程費用</strong>
                <p>{{ formatPrice(selectedCourse.price) }}</p>
              </div>
              <div class="col-md-3">
                <strong>上課時間</strong>
                <p>{{ formatCourseTime(selectedCourse.start_date, selectedCourse.end_date) }}</p>
              </div>
              <div class="col-md-3">
                <strong>上課地點</strong>
                <p>{{ selectedCourse.location }}</p>
              </div>
              <div v-if="selectedCourse.capacity > 0" class="col-md-2">
                <strong>課程名額</strong>
                <p>{{ formatSeats(selectedCourse, ended(selectedCourse)) }}</p>
                <p v-if="!ended(selectedCourse) && isFull(selectedCourse)" class="text-danger">已額滿，可報名候補</p>
              </div>
            </div>
            <img v-if="selectedCourse.image_url" :src="selectedCourse.image_url" class="img-fluid mb-3" :alt="selectedCourse.title" />
            <div v-if="selectedCourse.description" class="mb-3">
              <div v-html="safeHtml(selectedCourse.description)"></div>
            </div>
            <div v-if="parsedUrls.length > 0" class="mb-3">
              <a
                v-for="(link, idx) in parsedUrls"
                :key="idx"
                :href="link.link"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn-sm btn-outline-primary me-2 mb-2"
              >
                {{ link.text }}
              </a>
            </div>
          </div>
          <div class="modal-footer">
            <button
              type="button"
              class="btn btn-secondary"
              @click="showDetailModal = false"
            >
              關閉
            </button>
            <span v-if="ended(selectedCourse)" class="badge bg-secondary">已結束</span>
            <button
              v-else
              type="button"
              class="btn btn-primary"
              @click="openRegistration(selectedCourse)"
            >
              {{ isFull(selectedCourse) ? '報名候補' : '報名課程' }}
            </button>
          </div>
        </div>
      </div>
    </div>
    <div v-if="showDetailModal" class="modal-backdrop fade show"></div>

    <!-- 報名 Modal -->
    <div
      v-if="showRegModal && selectedCourse"
      class="modal fade show d-block"
      tabindex="-1"
      @click.self="showRegModal = false"
    >
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">{{ result ? (result.status === 'waitlisted' ? '已列入候補' : '報名成功') : `報名：${selectedCourse.title}` }}</h5>
            <button
              type="button"
              class="btn-close"
              @click="showRegModal = false"
            ></button>
          </div>
          <div v-if="result" class="modal-body">
            <p class="mb-1"><strong>{{ selectedCourse.title }}</strong></p>
            <p class="mb-1">{{ result.status === 'waitlisted' ? '候補' : '正取' }}，{{ result.participants }} 人</p>
            <p class="mb-3">金額：NT$ {{ result.total_fee }}</p>
            <div v-if="result.status === 'waitlisted'" class="alert alert-info mb-0">
              目前額滿，已列入候補。有名額時會再與您聯絡。
            </div>
            <div v-else-if="result.total_fee > 0" class="alert alert-success mb-0">
              <p class="mb-1"><strong>請轉帳</strong></p>
              <p class="mb-1">戶名：{{ BANK.accountName }}</p>
              <p class="mb-1">銀行代號：{{ BANK.bankCode }}</p>
              <p class="mb-2">帳號：{{ BANK.accountNumber }}</p>
              <p class="mb-0">轉帳後請 Email 告知姓名與帳號後 5 碼：<a :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a></p>
            </div>
          </div>
          <div v-if="result" class="modal-footer">
            <button type="button" class="btn btn-primary" @click="showRegModal = false">關閉</button>
          </div>
          <div v-else class="modal-body">
            <form @submit.prevent="handleSubmit">
              <div v-if="errorNotice" class="alert alert-danger" role="alert">{{ errorNotice }}</div>
              <div v-if="priceNotice" class="alert alert-warning" role="alert">{{ priceNotice }}</div>
              <input type="hidden" :value="selectedCourse.id" />
              <input type="hidden" :value="selectedCourse.title" />
              <div class="mb-3">
                <label for="regName" class="form-label">姓名</label>
                <input
                  id="regName"
                  v-model="form.name"
                  type="text"
                  class="form-control"
                  maxlength="50"
                  required
                />
              </div>
              <div class="mb-3">
                <label for="regPhone" class="form-label">電話</label>
                <input
                  id="regPhone"
                  v-model="form.phone"
                  type="tel"
                  class="form-control"
                  required
                />
              </div>
              <div class="mb-3">
                <label for="regEmail" class="form-label">聯絡信箱</label>
                <input
                  id="regEmail"
                  v-model="form.email"
                  type="email"
                  class="form-control"
                  required
                />
              </div>
              <div class="mb-3">
                <label for="regParticipants" class="form-label">報名人數</label>
                <input
                  id="regParticipants"
                  v-model.number="form.participants"
                  type="number"
                  min="1"
                  max="50"
                  class="form-control"
                  @change="calculateFee"
                />
              </div>
              <div class="mb-3">
                <label for="regFee" class="form-label">費用試算</label>
                <input
                  id="regFee"
                  :value="calculatedFee"
                  type="text"
                  class="form-control"
                  readonly
                />
              </div>
              <div ref="turnstileEl" class="mb-3"></div>
              <p v-if="turnstile.failed.value" class="text-danger small">真人驗證載入失敗，請重新整理頁面後再試。</p>
              <div class="form-check mb-1">
                <input id="regConsent" v-model="form.agreed" type="checkbox" class="form-check-input" required />
                <label for="regConsent" class="form-check-label small">
                  我同意{{ ORG_NAME }}蒐集姓名、電話、Email，僅用於本次課程報名聯繫與通知；可來信 {{ CONTACT_EMAIL }} 查詢、更正或刪除。
                </label>
              </div>
              <details class="small mb-3">
                <summary>完整說明</summary>
                <ul class="mt-2 mb-0 ps-3">
                  <li>蒐集目的：課程報名、繳費確認、開課與異動通知。</li>
                  <li>個資類別：姓名、電話、Email。</li>
                  <li>利用期間：本課程辦理期間及結束後的必要保存期間。</li>
                  <li>利用地區與對象：台灣地區，僅{{ ORG_NAME }}辦理本課程的人員。</li>
                  <li>利用方式：以電話、Email 聯絡與通知。</li>
                  <li>您的權利：可來信 {{ CONTACT_EMAIL }} 查詢、閱覽、複製、更正、停止利用或刪除。</li>
                  <li>不提供的影響：無法完成報名。</li>
                </ul>
              </details>
              <button
                type="submit"
                class="btn btn-primary w-100"
                :disabled="submitting || !turnstile.token.value || !form.agreed"
              >
                {{ submitting ? '送出中...' : !turnstile.token.value ? '驗證中...' : priceNotice ? '確認新價格並重新送出' : '送出報名' }}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
    <div v-if="showRegModal" class="modal-backdrop fade show"></div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { ApiError, useCourses, submitRegistration } from '../composables/useApi'
import SectionTitle from '../components/SectionTitle.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import type { Course } from '../types'
import { BANK, CONTACT_EMAIL, ORG_NAME } from '../../../shared/association'
import { formatCourseRange, isCourseEnded } from '../../../shared/course-time'
import { useRoute } from 'vue-router'
import { useTurnstile } from '../composables/useTurnstile'
import { parseUrls, safeHtml } from '../utils/content'
import { formatPrice, formatSeats, isCourseFull } from '../utils/course'

const { courses, loading, fetchCourses } = useCourses()
const route = useRoute()
const selectedCourse = ref<Course | null>(null)
const showDetailModal = ref(false)
const showRegModal = ref(false)
const submitting = ref(false)
const priceNotice = ref('')
const errorNotice = ref('')
const loadError = ref('')
const result = ref<{ status: 'accepted' | 'waitlisted'; total_fee: number; participants: number } | null>(null)
const turnstileEl = ref<HTMLElement | null>(null)
const turnstile = useTurnstile('register')

// 報名表打開時掛上真人驗證；關掉或送出成功（表單消失）時拿掉
watch(() => showRegModal.value && !result.value, async (visible) => {
  if (visible) {
    await nextTick()
    turnstile.mount(turnstileEl.value)
  } else {
    turnstile.unmount()
  }
})
onBeforeUnmount(() => turnstile.unmount())

const form = reactive({
  name: '',
  email: '',
  phone: '',
  participants: 1,
  agreed: false,
})

const ended = (course: Course) => isCourseEnded(course.start_date)

// 開放中的在前、已結束的在後，各組內維持 API 原順序
const activeCourses = computed(() => {
  const list = courses.value.filter((c) => c.active !== 0)
  return [...list.filter((c) => !ended(c)), ...list.filter(ended)]
})

const parsedUrls = computed(() => parseUrls(selectedCourse.value?.urls))

const calculatedFee = computed(() => {
  if (!selectedCourse.value) return 0
  return form.participants * selectedCourse.value.price
})

const formatCourseTime = formatCourseRange

function calculateFee() {
  if (form.participants < 1) form.participants = 1
}

function isFull(course: Course) {
  return isCourseFull(course)
}

function openDetail(course: Course) {
  selectedCourse.value = course
  showDetailModal.value = true
}

function openRegistration(course: Course) {
  selectedCourse.value = course
  showDetailModal.value = false
  result.value = null
  errorNotice.value = ''
  form.name = ''
  form.email = ''
  form.phone = ''
  form.participants = 1
  form.agreed = false
  priceNotice.value = ''
  showRegModal.value = true
}

async function handleSubmit() {
  if (!selectedCourse.value || !form.agreed) return
  submitting.value = true
  errorNotice.value = ''
  try {
    const res = await submitRegistration({
      course_id: selectedCourse.value.id,
      name: form.name,
      email: form.email,
      phone: form.phone,
      participants: form.participants,
      expected_price: selectedCourse.value.price,
    }, turnstile.token.value)
    result.value = { status: res.status, total_fee: res.total_fee, participants: form.participants }
    load()
  } catch (error) {
    if (error instanceof ApiError && error.code === 'PRICE_CHANGED' &&
        Number.isSafeInteger(error.currentPrice) && error.currentPrice! >= 0 && selectedCourse.value) {
      selectedCourse.value = { ...selectedCourse.value, price: error.currentPrice! }
      priceNotice.value = `課程價格已改為 NT$ ${error.currentPrice}，目前費用為 NT$ ${calculatedFee.value}。請確認後重新送出。`
    } else {
      errorNotice.value = error instanceof Error ? error.message : '報名失敗，請稍後再試。'
    }
  } finally {
    submitting.value = false
    // 驗證碼只能用一次：沒成功（還要重送）就換一個新的
    if (!result.value) turnstile.reset()
  }
}

async function load() {
  loadError.value = ''
  try {
    await fetchCourses()
  } catch {
    loadError.value = '讀取失敗，請重新整理'
  }
}

// 從首頁「我要報名」進來時（/courses?course=代號），直接打開那門課的介紹
onMounted(async () => {
  await load()
  const id = route.query.course
  const target = typeof id === 'string' ? activeCourses.value.find((c) => c.id === id) : undefined
  if (target) openDetail(target)
})
</script>
