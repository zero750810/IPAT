<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAdmin } from '../../composables/useApi'
import type { AdminArticle } from '../../types'
import { listBackups, removeBackup } from '../../utils/article-backup'

type Row = Omit<AdminArticle, 'content' | 'image_url'>

const { getAll, saveArticle, remove } = useAdmin()
const items = ref<Row[]>([])
const search = ref('')
const loading = ref(true)
const loadError = ref('')
const busyId = ref('')
const backups = ref(listBackups()) // 這台裝置上還沒存進去的內容
const unsavedIds = computed(() => new Set(backups.value.map((b) => b.id)))
const unsavedNew = computed(() => backups.value.filter((b) => !items.value.some((a) => a.id === b.id)))

const filteredItems = computed(() => {
  const q = search.value.trim().toLowerCase()
  return items.value.filter((a) => [a.title, a.category, a.author].some((v) => v.toLowerCase().includes(q)))
})

const fetchData = async () => {
  loadError.value = ''
  try {
    items.value = await getAll<Row>('articles')
    backups.value = listBackups()
  } catch (e: any) {
    loadError.value = '讀取失敗：' + (e.message || '未知錯誤')
  } finally {
    loading.value = false
  }
}

const act = async (item: Row, failText: string, run: () => Promise<unknown>) => {
  busyId.value = item.id
  try {
    await run()
  } catch (e: any) {
    alert(failText + '：' + (e.message || '未知錯誤'))
  } finally {
    await fetchData()
    busyId.value = ''
  }
}

const togglePublished = (item: Row) => {
  if (!item.published && unsavedIds.value.has(item.id)
    && !confirm('這篇有還沒存的修改，現在上架的會是上次存的版本。要繼續嗎？')) return
  return act(item, item.published ? '下架失敗' : '上架失敗', () =>
    saveArticle(item.id, { published: !item.published, base_updated_at: item.updated_at }))
}

const dropBackup = (id: string) => {
  if (!confirm('確定丟掉這份還沒存的內容嗎？丟掉就找不回來。')) return
  removeBackup(id)
  backups.value = listBackups()
}

const handleDelete = (item: Row) => {
  if (!confirm(`確定要刪除「${item.title}」嗎？刪掉就救不回來；只是不想給人看，請改按「下架」。`)) return
  return act(item, '刪除失敗', () => remove('articles', item.id).then(() => removeBackup(item.id)))
}

const formatDate = (d: string | null) => (d ? new Date(d).toLocaleDateString('zh-TW') : '—')
const status = (item: Row) => (item.published ? '上架中' : item.published_at ? '已下架' : '草稿')

onMounted(fetchData)
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center mb-4">
      <h2>文章專區</h2>
      <RouterLink to="/admin/articles/new" class="btn btn-primary">新增文章</RouterLink>
    </div>
    <div class="mb-3">
      <input v-model="search" type="text" class="form-control" placeholder="搜尋標題、分類、作者..." />
    </div>
    <div v-if="loading" class="text-center py-5"><div class="spinner-border" role="status"></div></div>
    <div v-else-if="loadError" class="alert alert-danger d-flex align-items-center justify-content-between" role="alert">
      <span>{{ loadError }}</span>
      <button type="button" class="btn btn-sm btn-outline-danger" @click="fetchData">重試</button>
    </div>
    <template v-else>
      <div v-for="draft in unsavedNew" :key="draft.id" class="alert alert-info d-flex flex-wrap gap-2 align-items-center justify-content-between">
        <span>寫到一半、還沒存：{{ draft.title || '（還沒有標題）' }}</span>
        <span>
          <RouterLink :to="{ path: `/admin/articles/${draft.id}`, query: { new: '1' } }" class="btn btn-sm btn-primary me-1">接著寫</RouterLink>
          <button type="button" class="btn btn-sm btn-outline-secondary" @click="dropBackup(draft.id)">丟掉</button>
        </span>
      </div>
    <div class="table-responsive">
      <table class="table table-hover align-middle">
        <thead>
          <tr><th>標題</th><th>狀態</th><th>分類</th><th>作者</th><th>刊登日期</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="item in filteredItems" :key="item.id">
            <td style="min-width: 12rem"><RouterLink :to="`/admin/articles/${item.id}`" class="text-body">{{ item.title }}</RouterLink></td>
            <td class="text-nowrap"><span class="badge" :class="item.published ? 'bg-success' : 'bg-secondary'">{{ status(item) }}</span> <span v-if="unsavedIds.has(item.id)" class="badge bg-warning text-dark">有沒存的修改</span></td>
            <td class="text-nowrap">{{ item.category || '—' }}</td>
            <td class="text-nowrap">{{ item.author || '—' }}</td>
            <td class="text-nowrap">{{ formatDate(item.published_at) }}</td>
            <td class="text-nowrap">
              <RouterLink :to="`/admin/articles/${item.id}`" class="btn btn-sm btn-outline-primary me-1">編輯</RouterLink>
              <button class="btn btn-sm btn-outline-secondary me-1" :disabled="busyId === item.id" @click="togglePublished(item)">{{ item.published ? '下架' : '上架' }}</button>
              <a v-if="item.published" :href="`/articles/${item.id}`" target="_blank" class="btn btn-sm btn-outline-secondary me-1">看網頁</a>
              <button class="btn btn-sm btn-outline-danger" :disabled="busyId === item.id" @click="handleDelete(item)">刪除</button>
            </td>
          </tr>
          <tr v-if="filteredItems.length === 0">
            <td colspan="6" class="text-center text-muted py-4">{{ items.length ? '找不到符合的文章' : '還沒有文章，按右上角「新增文章」開始寫' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    </template>
  </div>
</template>
