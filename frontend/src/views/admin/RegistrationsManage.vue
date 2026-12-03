<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useAdmin } from '../../composables/useApi'
import type { Course, Registration } from '../../types'

const { getAll, remove, setRegistrationStatus, resendConfirmation, sendReminders } = useAdmin()

const items = ref<Registration[]>([])
const courses = ref<Course[]>([])
const courseId = ref('')
const search = ref('')
const statusFilter = ref<'' | 'accepted' | 'waitlisted'>('')
const notice = ref('')
const loading = ref(true)
const saved = ref('')
let savedTimer: ReturnType<typeof setTimeout> | undefined
const markSaved = (key: string) => {
  saved.value = key
  clearTimeout(savedTimer)
  savedTimer = setTimeout(() => { saved.value = '' }, 2000)
}
const loadError = ref('')

const filteredItems = computed(() => {
  const byStatus = statusFilter.value
    ? items.value.filter(item => item.status === statusFilter.value)
    : items.value
  if (!search.value) return byStatus
  const q = search.value.toLowerCase()
  return byStatus.filter(
    item =>
      item.name.toLowerCase().includes(q) ||
      (item.course_title && item.course_title.toLowerCase().includes(q)) ||
      item.email.toLowerCase().includes(q)
  )
})

const sumPeople = (list: Registration[]) => list.reduce((sum, item) => sum + item.participants, 0)
const totals = computed(() => {
  const accepted = filteredItems.value.filter(item => item.status === 'accepted')
  const waitlisted = filteredItems.value.filter(item => item.status === 'waitlisted')
  return {
    acceptedCount: accepted.length,
    acceptedPeople: sumPeople(accepted),
    waitlistedCount: waitlisted.length,
    waitlistedPeople: sumPeople(waitlisted),
    fee: accepted.reduce((sum, item) => sum + item.total_fee, 0),
  }
})

const fetchData = async () => {
  loadError.value = ''
  loading.value = true
  try {
    const query = courseId.value ? `?course_id=${encodeURIComponent(courseId.value)}` : ''
    items.value = await getAll<Registration>('registrations', query)
  } catch (e: any) {
    loadError.value = '讀取失敗：' + (e.message || '未知錯誤')
  } finally {
    loading.value = false
  }
}

const fetchCourses = async () => {
  try {
    courses.value = await getAll<Course>('courses')
  } catch {
    // 篩選選單讀不到就只留「全部課程」；名單本身的讀取錯誤已在頁面顯示
    courses.value = []
  }
}

const toggle = async (item: Registration, field: 'checked_in' | 'paid') => {
  try {
    const next = await setRegistrationStatus(item.id, { [field]: !item[field] })
    item.checked_in = next.checked_in
    item.paid = next.paid
    markSaved(`${item.id}:${field}`)
  } catch (e: any) {
    alert('更新失敗：' + (e.message || '未知錯誤'))
  }
}

const toggleStatus = async (item: Registration) => {
  const target = item.status === 'accepted' ? 'waitlisted' : 'accepted'
  try {
    const next = await setRegistrationStatus(item.id, { status: target })
    item.status = next.status
    markSaved(`${item.id}:status`)
    notice.value = next.status === 'accepted' && next.capacity > 0 && next.accepted_count > next.capacity
      ? `已超出名額（${next.accepted_count}/${next.capacity}）`
      : ''
  } catch (e: any) {
    alert('更新失敗：' + (e.message || '未知錯誤'))
  }
}

const sending = ref(false)
const info = ref('')

const resend = async (item: Registration) => {
  info.value = ''
  try {
    await resendConfirmation(item.id)
    info.value = `已重寄確認信給 ${item.email}`
  } catch (e: any) {
    alert('寄信失敗：' + (e.message || '未知錯誤'))
  }
}

const sendDueReminders = async () => {
  sending.value = true
  info.value = ''
  try {
    const r = await sendReminders()
    info.value = r.sent || r.failed || r.skipped
      ? `已寄出 ${r.sent} 封提醒信` + (r.failed ? `，${r.failed} 封失敗` : '') + (r.skipped ? `，${r.skipped} 封略過` : '')
      : '沒有需要寄的提醒信'
  } catch (e: any) {
    alert('寄信失敗：' + (e.message || '未知錯誤'))
  } finally {
    sending.value = false
  }
}

const handleDelete = async (item: Registration) => {
  if (!confirm(`確定要刪除「${item.name}」的報名紀錄嗎？`)) return
  try {
    await remove('registrations', item.id)
    await fetchData()
  } catch (e: any) {
    alert('刪除失敗：' + (e.message || '未知錯誤'))
  }
}

const formatDate = (d: string) => new Date(d).toLocaleDateString('zh-TW')

onMounted(() => {
  fetchCourses()
  fetchData()
})
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center mb-4">
      <h2>報名管理</h2>
      <button class="btn btn-outline-primary" :disabled="sending" @click="sendDueReminders">寄提醒信</button>
    </div>

    <div class="row g-2 mb-3">
      <div class="col-md-4">
        <select v-model="courseId" class="form-select" aria-label="依課程篩選" @change="fetchData">
          <option value="">全部課程</option>
          <option v-for="course in courses" :key="course.id" :value="course.id">{{ course.title }}</option>
        </select>
      </div>
      <div class="col-md-2">
        <select v-model="statusFilter" class="form-select" aria-label="依狀態篩選">
          <option value="">全部狀態</option>
          <option value="accepted">正取</option>
          <option value="waitlisted">候補</option>
        </select>
      </div>
      <div class="col-md-6">
        <input v-model="search" type="text" class="form-control" placeholder="搜尋姓名、課程或 Email..." />
      </div>
    </div>

    <p v-if="!loadError" class="text-muted mb-1">
      正取 {{ totals.acceptedCount }} 筆 {{ totals.acceptedPeople }} 人，候補 {{ totals.waitlistedCount }} 筆 {{ totals.waitlistedPeople }} 人，正取金額 NT$ {{ totals.fee }}
    </p>
    <p v-if="notice" class="text-danger" role="alert">{{ notice }}</p>
    <p v-if="info" class="text-success" role="status">{{ info }}</p>

    <div v-if="loading" class="text-center py-5">
      <div class="spinner-border" role="status"></div>
    </div>
    <div v-else-if="loadError" class="alert alert-danger d-flex align-items-center justify-content-between" role="alert">
      <span>{{ loadError }}</span>
      <button type="button" class="btn btn-sm btn-outline-danger" @click="fetchData">重試</button>
    </div>
    <div v-else class="table-responsive">
      <table class="table table-hover align-middle">
        <thead>
          <tr>
            <th>課程</th>
            <th>姓名</th>
            <th>Email</th>
            <th>電話</th>
            <th>人數</th>
            <th>金額</th>
            <th>狀態</th>
            <th>報名日期</th>
            <th>報到</th>
            <th>匯款</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in filteredItems" :key="item.id">
            <td>{{ item.course_title || '-' }}</td>
            <td>{{ item.name }}</td>
            <td>{{ item.email }}</td>
            <td>{{ item.phone }}</td>
            <td>{{ item.participants }}</td>
            <td>{{ item.total_fee }}</td>
            <td>
              <button
                :class="['btn btn-sm text-nowrap', item.status === 'waitlisted' ? 'btn-warning' : 'btn-outline-success']"
                style="cursor: pointer"
                :title="item.status === 'waitlisted' ? '改為正取' : '改為候補'"
                @click="toggleStatus(item)"
              >{{ item.status === 'waitlisted' ? '候補' : '正取' }}</button>
              <small v-if="saved === `${item.id}:status`" class="text-success ms-1">已儲存</small>
            </td>
            <td>{{ formatDate(item.created_at) }}</td>
            <td>
              <button
                :class="['btn btn-sm text-nowrap', item.checked_in ? 'btn-success' : 'btn-outline-secondary']"
                style="cursor: pointer"
                @click="toggle(item, 'checked_in')"
              >{{ item.checked_in ? '已報到' : '未報到' }}</button>
              <small v-if="saved === `${item.id}:checked_in`" class="text-success ms-1">已儲存</small>
            </td>
            <td>
              <button
                :class="['btn btn-sm text-nowrap', item.paid ? 'btn-success' : 'btn-outline-secondary']"
                style="cursor: pointer"
                @click="toggle(item, 'paid')"
              >{{ item.paid ? '已匯款' : '未匯款' }}</button>
              <small v-if="saved === `${item.id}:paid`" class="text-success ms-1">已儲存</small>
            </td>
            <td>
              <button class="btn btn-sm btn-outline-primary text-nowrap me-1" :disabled="!item.email" @click="resend(item)">重寄確認信</button>
              <button class="btn btn-sm btn-outline-danger" @click="handleDelete(item)">刪除</button>
            </td>
          </tr>
          <tr v-if="filteredItems.length === 0">
            <td colspan="11" class="text-center text-muted py-4">尚無資料</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
