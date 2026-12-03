<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useAdmin, useCourses } from '../../composables/useApi'
import ImageUploadField from '../../components/ImageUploadField.vue'
import LinksField from '../../components/admin/LinksField.vue'
import { linksError } from '../../utils/links'
import { isEndBeforeStart } from '../../../../shared/course-time'
import type { Course } from '../../types'

const { getAll, create, update, remove } = useAdmin()

const items = ref<Course[]>([])
// 已報名人數只有公開課程 API 有（正取人數），依課程 id 對照
const { courses: publicCourses, fetchCourses: fetchPublicCourses } = useCourses()
const acceptedById = computed(() => new Map(publicCourses.value.map(c => [c.id, c.accepted_count ?? 0])))
const formatStart = (d: string) => (d ? d.replace('T', ' ') : '-')
const seats = (item: Course) => `${acceptedById.value.get(item.id) ?? 0} / ${item.capacity > 0 ? item.capacity : '不限'}`
const search = ref('')
const showModal = ref(false)
const editingItem = ref<Partial<Course>>({})
const loading = ref(true)
const loadError = ref('')

const filteredItems = computed(() => {
  if (!search.value) return items.value
  const q = search.value.toLowerCase()
  return items.value.filter(
    item => item.title.toLowerCase().includes(q) || item.teacher.toLowerCase().includes(q)
  )
})

const fetchData = async () => {
  loadError.value = ''
  try {
    items.value = await getAll<Course>('courses')
    fetchPublicCourses().catch(() => { /* 讀不到就只顯示 0 */ })
  } catch (e: any) {
    loadError.value = '讀取失敗：' + (e.message || '未知錯誤')
  } finally {
    loading.value = false
  }
}

const openCreate = () => {
  editingItem.value = {
    title: '',
    teacher: '',
    location: '',
    price: 0,
    urls: '[]',
    start_date: '',
    end_date: '',
    capacity: 0,
    active: 1,
    description: '',
    image_url: '',
  }
  showModal.value = true
}

const openEdit = (item: Course) => {
  editingItem.value = { ...item }
  showModal.value = true
}

const handleSave = async () => {
  const linkProblem = linksError(editingItem.value.urls)
  if (linkProblem) {
    alert(linkProblem)
    return
  }
  if (isEndBeforeStart(editingItem.value.start_date, editingItem.value.end_date)) {
    alert('結束時間不可早於開始時間')
    return
  }
  try {
    if (editingItem.value.id) {
      await update<Course>('courses', editingItem.value.id, editingItem.value)
    } else {
      await create<Course>('courses', editingItem.value)
    }
    showModal.value = false
    await fetchData()
  } catch (e: any) {
    alert('儲存失敗：' + (e.message || '未知錯誤'))
  }
}

const handleDelete = async (item: Course) => {
  if (!confirm(`確定要刪除「${item.title}」嗎？`)) return
  try {
    await remove('courses', item.id)
    await fetchData()
  } catch (e: any) {
    // 後端會說明原因（例如已有報名資料、請改用停用），直接顯示給管理員
    alert(e.message || '刪除失敗，請稍後再試')
  }
}

onMounted(fetchData)
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center mb-4">
      <h2>課程管理</h2>
      <button class="btn btn-primary" @click="openCreate">新增課程</button>
    </div>

    <div class="mb-3">
      <input v-model="search" type="text" class="form-control" placeholder="搜尋標題或講師..." />
    </div>

    <div v-if="loading" class="text-center py-5">
      <div class="spinner-border" role="status"></div>
    </div>
    <div v-else-if="loadError" class="alert alert-danger d-flex align-items-center justify-content-between" role="alert">
      <span>{{ loadError }}</span>
      <button type="button" class="btn btn-sm btn-outline-danger" @click="fetchData">重試</button>
    </div>
    <div v-else class="table-responsive">
      <table class="table table-hover">
        <thead>
          <tr>
            <th>標題</th>
            <th>講師</th>
            <th>開課日期</th>
            <th>地點</th>
            <th>費用</th>
            <th>已報名 / 名額</th>
            <th>狀態</th>
            <th style="width: 150px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in filteredItems" :key="item.id">
            <td>{{ item.title }}</td>
            <td>{{ item.teacher }}</td>
            <td class="text-nowrap">{{ formatStart(item.start_date) }}</td>
            <td>{{ item.location }}</td>
            <td>{{ item.price }}</td>
            <td>{{ seats(item) }}</td>
            <td>
              <span :class="['badge', item.active ? 'bg-success' : 'bg-secondary']">
                {{ item.active ? '啟用' : '停用' }}
              </span>
            </td>
            <td>
              <button class="btn btn-sm btn-outline-primary me-1" @click="openEdit(item)">編輯</button>
              <button class="btn btn-sm btn-outline-danger" @click="handleDelete(item)">刪除</button>
            </td>
          </tr>
          <tr v-if="filteredItems.length === 0">
            <td colspan="8" class="text-center text-muted py-4">尚無資料</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Modal -->
    <div v-if="showModal" class="modal d-block" tabindex="-1" style="background: rgba(0,0,0,0.5)">
      <div class="modal-dialog modal-lg">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">{{ editingItem.id ? '編輯課程' : '新增課程' }}</h5>
            <button type="button" class="btn-close" @click="showModal = false"></button>
          </div>
          <form @submit.prevent="handleSave">
            <div class="modal-body">
              <div class="row g-3">
                <div class="col-md-6">
                  <label class="form-label">標題</label>
                  <input v-model="editingItem.title" type="text" class="form-control" required />
                </div>
                <div class="col-md-6">
                  <label class="form-label">講師</label>
                  <input v-model="editingItem.teacher" type="text" class="form-control" required />
                </div>
                <div class="col-md-6">
                  <label class="form-label">地點</label>
                  <input v-model="editingItem.location" type="text" class="form-control" required />
                </div>
                <div class="col-md-3">
                  <label class="form-label">費用</label>
                  <input v-model.number="editingItem.price" type="number" class="form-control" required />
                </div>
                <div class="col-md-3">
                  <label class="form-label">人數上限</label>
                  <input v-model.number="editingItem.capacity" type="number" class="form-control" required />
                </div>
                <div class="col-md-6">
                  <label class="form-label">開始時間</label>
                  <input v-model="editingItem.start_date" type="datetime-local" class="form-control" required />
                </div>
                <div class="col-md-6">
                  <label class="form-label">結束時間</label>
                  <input v-model="editingItem.end_date" type="datetime-local" class="form-control" required />
                </div>
                <div class="col-12">
                  <label class="form-label">說明</label>
                  <textarea v-model="editingItem.description" class="form-control" rows="4"></textarea>
                </div>
                <div class="col-12">
                  <LinksField v-model="editingItem.urls" />
                </div>
                <div class="col-md-9">
                  <ImageUploadField v-model="editingItem.image_url" category="course" label="圖片" />
                </div>
                <div class="col-md-3 d-flex align-items-end">
                  <div class="form-check">
                    <input v-model="editingItem.active" :true-value="1" :false-value="0" type="checkbox" class="form-check-input" id="activeCheck" />
                    <label class="form-check-label" for="activeCheck">啟用課程</label>
                  </div>
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" @click="showModal = false">取消</button>
              <button type="submit" class="btn btn-primary">儲存</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  </div>
</template>
