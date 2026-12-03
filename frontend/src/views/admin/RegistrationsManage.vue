<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useAdmin } from '../../composables/useApi'
import type { Course, Registration } from '../../types'

const { getAll, remove, setRegistrationStatus } = useAdmin()

const items = ref<Registration[]>([])
const courses = ref<Course[]>([])
const courseId = ref('')
const search = ref('')
const loading = ref(true)

const filteredItems = computed(() => {
  if (!search.value) return items.value
  const q = search.value.toLowerCase()
  return items.value.filter(
    item =>
      item.name.toLowerCase().includes(q) ||
      (item.course_title && item.course_title.toLowerCase().includes(q)) ||
      item.email.toLowerCase().includes(q)
  )
})

const totals = computed(() => ({
  people: filteredItems.value.reduce((sum, item) => sum + item.participants, 0),
  fee: filteredItems.value.reduce((sum, item) => sum + item.total_fee, 0),
}))

const fetchData = async () => {
  loading.value = true
  try {
    const query = courseId.value ? `?course_id=${encodeURIComponent(courseId.value)}` : ''
    items.value = await getAll<Registration>('registrations', query)
  } catch (e: any) {
    alert('載入失敗：' + (e.message || '未知錯誤'))
  } finally {
    loading.value = false
  }
}

const fetchCourses = async () => {
  try {
    courses.value = await getAll<Course>('courses')
  } catch (e: any) {
    alert('載入課程失敗：' + (e.message || '未知錯誤'))
  }
}

const toggle = async (item: Registration, field: 'checked_in' | 'paid') => {
  try {
    const next = await setRegistrationStatus(item.id, { [field]: !item[field] })
    item.checked_in = next.checked_in
    item.paid = next.paid
  } catch (e: any) {
    alert('更新失敗：' + (e.message || '未知錯誤'))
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
    </div>

    <div class="row g-2 mb-3">
      <div class="col-md-4">
        <select v-model="courseId" class="form-select" aria-label="依課程篩選" @change="fetchData">
          <option value="">全部課程</option>
          <option v-for="course in courses" :key="course.id" :value="course.id">{{ course.title }}</option>
        </select>
      </div>
      <div class="col-md-8">
        <input v-model="search" type="text" class="form-control" placeholder="搜尋姓名、課程或 Email..." />
      </div>
    </div>

    <p class="text-muted">共 {{ filteredItems.length }} 筆，{{ totals.people }} 人，NT$ {{ totals.fee }}</p>

    <div v-if="loading" class="text-center py-5">
      <div class="spinner-border" role="status"></div>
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
            <th>報名日期</th>
            <th>報到</th>
            <th>匯款</th>
            <th style="width: 80px">操作</th>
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
            <td>{{ formatDate(item.created_at) }}</td>
            <td>
              <button
                :class="['btn btn-sm text-nowrap', item.checked_in ? 'btn-success' : 'btn-outline-secondary']"
                @click="toggle(item, 'checked_in')"
              >{{ item.checked_in ? '已報到' : '未報到' }}</button>
            </td>
            <td>
              <button
                :class="['btn btn-sm text-nowrap', item.paid ? 'btn-success' : 'btn-outline-secondary']"
                @click="toggle(item, 'paid')"
              >{{ item.paid ? '已匯款' : '未匯款' }}</button>
            </td>
            <td>
              <button class="btn btn-sm btn-outline-danger" @click="handleDelete(item)">刪除</button>
            </td>
          </tr>
          <tr v-if="filteredItems.length === 0">
            <td colspan="10" class="text-center text-muted py-4">尚無資料</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
