<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useAdmin } from '../../composables/useApi'
import ImageUploadField from '../../components/ImageUploadField.vue'
import LinksField from '../../components/admin/LinksField.vue'
import { linksError } from '../../utils/links'
import type { News } from '../../types'

const { getAll, create, update, remove } = useAdmin()

const items = ref<News[]>([])
const search = ref('')
const showModal = ref(false)
const editingItem = ref<Partial<News>>({})
const loading = ref(true)
const loadError = ref('')

const filteredItems = computed(() => {
  if (!search.value) return items.value
  const q = search.value.toLowerCase()
  return items.value.filter(item => item.title.toLowerCase().includes(q))
})

const fetchData = async () => {
  loadError.value = ''
  try {
    items.value = await getAll<News>('news')
  } catch (e: any) {
    loadError.value = '讀取失敗：' + (e.message || '未知錯誤')
  } finally {
    loading.value = false
  }
}

const openCreate = () => {
  editingItem.value = { title: '', content: '', urls: '[]', image_url: '' }
  showModal.value = true
}

const openEdit = (item: News) => {
  editingItem.value = { ...item }
  showModal.value = true
}

const handleSave = async () => {
  const linkProblem = linksError(editingItem.value.urls)
  if (linkProblem) {
    alert(linkProblem)
    return
  }
  try {
    if (editingItem.value.id) {
      await update<News>('news', editingItem.value.id, editingItem.value)
    } else {
      await create<News>('news', editingItem.value)
    }
    showModal.value = false
    await fetchData()
  } catch (e: any) {
    alert('儲存失敗：' + (e.message || '未知錯誤'))
  }
}

const handleDelete = async (item: News) => {
  if (!confirm(`確定要刪除「${item.title}」嗎？`)) return
  try {
    await remove('news', item.id)
    await fetchData()
  } catch (e: any) {
    alert('刪除失敗：' + (e.message || '未知錯誤'))
  }
}

const formatDate = (d: string) => new Date(d).toLocaleDateString('zh-TW')

onMounted(fetchData)
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center mb-4">
      <h2>最新消息</h2>
      <button class="btn btn-primary" @click="openCreate">新增消息</button>
    </div>

    <div class="mb-3">
      <input v-model="search" type="text" class="form-control" placeholder="搜尋標題..." />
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
            <th>更新日期</th>
            <th style="width: 150px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in filteredItems" :key="item.id">
            <td>{{ item.title }}</td>
            <td>{{ formatDate(item.updated_at) }}</td>
            <td>
              <button class="btn btn-sm btn-outline-primary me-1" @click="openEdit(item)">編輯</button>
              <button class="btn btn-sm btn-outline-danger" @click="handleDelete(item)">刪除</button>
            </td>
          </tr>
          <tr v-if="filteredItems.length === 0">
            <td colspan="3" class="text-center text-muted py-4">尚無資料</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Modal -->
    <div v-if="showModal" class="modal d-block" tabindex="-1" style="background: rgba(0,0,0,0.5)">
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">{{ editingItem.id ? '編輯消息' : '新增消息' }}</h5>
            <button type="button" class="btn-close" @click="showModal = false"></button>
          </div>
          <form @submit.prevent="handleSave">
            <div class="modal-body">
              <div class="mb-3">
                <label class="form-label">標題</label>
                <input v-model="editingItem.title" type="text" class="form-control" required />
              </div>
              <div class="mb-3">
                <label class="form-label">內容</label>
                <textarea v-model="editingItem.content" class="form-control" rows="5" required></textarea>
              </div>
              <div class="mb-3">
                <LinksField v-model="editingItem.urls" />
              </div>
              <div class="mb-3">
                <ImageUploadField v-model="editingItem.image_url" category="news" label="圖片" />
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
