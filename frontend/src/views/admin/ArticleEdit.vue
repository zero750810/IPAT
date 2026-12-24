<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ApiError, useAdmin } from '../../composables/useApi'
import ImageUploadField from '../../components/ImageUploadField.vue'
import RichTextEditor from '../../components/admin/RichTextEditor.vue'
import type { AdminArticle, Member } from '../../types'
import { readBackup, removeBackup, writeBackup, type ArticleForm } from '../../utils/article-backup'

const props = defineProps<{ id: string }>()
const route = useRoute()
const { getAll, getArticle, saveArticle } = useAdmin()

const pick = (a: ArticleForm): ArticleForm =>
  ({ title: a.title, category: a.category, author: a.author, content: a.content, image_url: a.image_url })
const emptyForm = (): ArticleForm => ({ title: '', category: '', author: '', content: '', image_url: '' })
const same = (a: ArticleForm, b: ArticleForm) => JSON.stringify(pick(a)) === JSON.stringify(pick(b))

const saved = ref<AdminArticle | null>(null) // 伺服器上的版本；null = 還沒存過
const form = ref<ArticleForm>(emptyForm())
const baseUpdatedAt = ref('') // 這次編輯是從哪一版開始改的
const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const bodyUploading = ref(false)
const coverUploading = ref(false)
const uploading = computed(() => bodyUploading.value || coverUploading.value)
const message = ref('')
const error = ref('')
const conflict = ref<{ published: boolean } | null>(null) // 撞到別人的版本時，原本要做的是上架還是下架
const restored = ref(false)
const backedUp = ref(true)

const DEFAULT_CATEGORIES = ['遊戲方法', '觀察與故事', '論壇與活動紀錄', '遊戲權利']
const categories = ref(DEFAULT_CATEGORIES)
const authors = ref<string[]>([])

const dirty = computed(() => !same(form.value, saved.value ?? emptyForm()))

function syncBackup() {
  if (dirty.value) backedUp.value = writeBackup(props.id, { form: form.value, base: baseUpdatedAt.value })
  else removeBackup(props.id)
}

function useSaved(article: AdminArticle | null) {
  saved.value = article
  form.value = article ? pick(article) : emptyForm()
  baseUpdatedAt.value = article?.updated_at ?? ''
  conflict.value = null
  restored.value = false
}

async function load() {
  const id = props.id
  loadError.value = ''
  message.value = ''
  error.value = ''
  loading.value = true
  try {
    const backup = readBackup(id)
    const article = await getArticle(id).catch((e) => {
      // 新文章，或寫到一半時被別人刪掉：都當作還沒存過，讓暫存的內容接得回來
      if (e instanceof ApiError && e.status === 404 && (backup || route.query.new)) return null
      throw e
    })
    if (id !== props.id) return
    useSaved(article)
    if (backup) {
      form.value = { ...emptyForm(), ...backup.form }
      if (article) baseUpdatedAt.value = backup.base || article.updated_at
      restored.value = dirty.value
    }
  } catch (e: any) {
    if (id === props.id) loadError.value = '讀取失敗：' + (e.message || '未知錯誤')
  } finally {
    if (id === props.id) loading.value = false
  }
}

watch(form, () => {
  if (loading.value) return
  if (dirty.value) message.value = ''
  syncBackup()
}, { deep: true })

let alive = true
async function save(published: boolean) {
  if (saving.value || uploading.value) return
  error.value = ''
  message.value = ''
  if (!form.value.title.trim()) {
    error.value = '請先填標題'
    return
  }
  saving.value = true
  const id = props.id
  const sent = { ...form.value }
  try {
    const wasPublished = !!saved.value?.published
    const result = await saveArticle(id, { ...sent, published, base_updated_at: baseUpdatedAt.value || undefined })
    if (!alive || id !== props.id) {
      // 存檔途中已經離開這一頁：只收掉這次存進去的暫存
      const backup = readBackup(id)
      if (backup && same(backup.form, sent)) removeBackup(id)
      return
    }
    // 存檔途中又打的字要留著
    const current = { ...form.value }
    useSaved(result)
    if (!same(current, sent)) form.value = current
    message.value = published ? (wasPublished ? '已更新，網站上已經是新的內容' : '已上架') : wasPublished ? '已下架，網站上看不到了' : '草稿已存'
    syncBackup()
  } catch (e: any) {
    if (e instanceof ApiError && e.code === 'ARTICLE_CONFLICT') conflict.value = { published }
    else if (e instanceof ApiError && e.status === 404) {
      // 被別人刪掉了：再按一次就重新存成一篇
      saved.value = null
      baseUpdatedAt.value = ''
      syncBackup()
      error.value = '這篇文章已經被刪除。你寫的內容還在，要留下來請再存一次。'
    } else error.value = '沒有存成功，你寫的內容還在：' + (e.message || '未知錯誤')
  } finally {
    saving.value = false
  }
}

function discard() {
  if (!confirm('確定不要這份還沒存的內容嗎？丟掉就找不回來。')) return
  useSaved(saved.value)
  syncBackup()
}

// 別人先存過：看對方的版本，或用自己的蓋過去
async function resolveConflict(keepMine: boolean) {
  const wanted = conflict.value
  if (!wanted || (!keepMine && !confirm('確定放棄你寫的，改用那一版嗎？'))) return
  try {
    const latest = await getArticle(props.id)
    if (keepMine) {
      saved.value = latest
      baseUpdatedAt.value = latest.updated_at
      conflict.value = null
      await save(wanted.published)
    } else {
      useSaved(latest)
      syncBackup()
    }
  } catch (e: any) {
    error.value = '讀取失敗：' + (e.message || '未知錯誤')
  }
}

const warnUploading = (event: BeforeUnloadEvent) => { if (saving.value || uploading.value) event.preventDefault() }
watch(() => props.id, load)
onMounted(() => {
  load()
  window.addEventListener('beforeunload', warnUploading)
  // 選單的建議字，拿不到也不影響寫文章
  getAll<AdminArticle>('articles').then((rows) => {
    categories.value = [...new Set([...rows.map((r) => r.category).filter(Boolean), ...DEFAULT_CATEGORIES])]
  }).catch(() => {})
  getAll<Member>('members').then((rows) => {
    authors.value = [...new Set(['國際遊戲協會台灣分會', ...rows.map((r) => r.name)])]
  }).catch(() => {})
})
onBeforeUnmount(() => {
  alive = false
  window.removeEventListener('beforeunload', warnUploading)
})
</script>

<template>
  <div class="article-edit">
    <RouterLink to="/admin/articles" class="d-inline-block mb-2">← 所有文章</RouterLink>
    <div v-if="loading" class="text-center py-5"><div class="spinner-border" role="status"></div></div>
    <div v-else-if="loadError" class="alert alert-danger d-flex align-items-center justify-content-between" role="alert">
      <span>{{ loadError }}</span>
      <button type="button" class="btn btn-sm btn-outline-danger" @click="load">重試</button>
    </div>
    <form v-else @submit.prevent>
      <h2 class="mb-3">{{ saved ? '編輯文章' : '新增文章' }}</h2>
      <div v-if="restored" class="alert alert-info d-flex flex-wrap gap-2 align-items-center justify-content-between">
        <span>已帶回你上次還沒存的內容。</span>
        <button type="button" class="btn btn-sm btn-outline-secondary" @click="discard">{{ saved ? '改用已存的版本' : '清空重寫' }}</button>
      </div>

      <div class="mb-3">
        <label class="form-label" for="articleTitle">標題</label>
        <input id="articleTitle" v-model="form.title" type="text" maxlength="200" class="form-control form-control-lg" />
      </div>
      <div class="row">
        <div class="col-md-6 mb-3">
          <label class="form-label" for="articleCategory">分類</label>
          <input id="articleCategory" v-model="form.category" type="text" maxlength="20" class="form-control" list="articleCategories" placeholder="選一個，或直接打新的" />
          <datalist id="articleCategories"><option v-for="c in categories" :key="c" :value="c" /></datalist>
        </div>
        <div class="col-md-6 mb-3">
          <label class="form-label" for="articleAuthor">作者</label>
          <input id="articleAuthor" v-model="form.author" type="text" maxlength="50" class="form-control" list="articleAuthors" placeholder="選一位成員，或直接打名字" />
          <datalist id="articleAuthors"><option v-for="a in authors" :key="a" :value="a" /></datalist>
        </div>
      </div>
      <div class="mb-3">
        <ImageUploadField v-model="form.image_url" category="article" label="封面圖（可以不放）" @uploading="coverUploading = $event" />
      </div>
      <div class="mb-3">
        <div class="form-label">內文</div>
        <RichTextEditor v-model="form.content" @uploading="bodyUploading = $event" />
      </div>

      <div class="article-edit-bar">
        <div v-if="conflict" class="alert alert-warning mb-2" role="alert">
          這篇文章在別的地方改過了，所以還沒存進去。你寫的內容還在。
          <div class="d-flex flex-wrap gap-2 mt-2">
            <button type="button" class="btn btn-sm btn-primary" :disabled="saving" @click="resolveConflict(true)">用我寫的蓋過去</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="saving" @click="resolveConflict(false)">放棄我的，改用那一版</button>
          </div>
        </div>
        <div v-if="error" class="text-danger mb-2" role="alert">{{ error }}</div>
        <div class="d-flex flex-wrap gap-2 align-items-center">
          <template v-if="saved?.published">
            <button type="button" class="btn btn-primary" :disabled="saving || uploading || !!conflict || !dirty" @click="save(true)">更新文章</button>
            <button type="button" class="btn btn-outline-secondary" :disabled="saving || uploading || !!conflict" @click="save(false)">下架</button>
            <a :href="`/articles/${saved.id}`" target="_blank" class="btn btn-link">看網頁</a>
          </template>
          <template v-else>
            <button type="button" class="btn btn-primary" :disabled="saving || uploading || !!conflict" @click="save(true)">上架</button>
            <button type="button" class="btn btn-outline-secondary" :disabled="saving || uploading || !!conflict || !dirty" @click="save(false)">存成草稿</button>
          </template>
          <span class="small text-muted" role="status">
            {{ saving ? '儲存中…' : uploading ? '圖片上傳中…' : message || (!dirty ? '' : backedUp ? '還沒存（先留在這台裝置上）' : '還沒存，請記得按存檔') }}
          </span>
        </div>
      </div>
    </form>
  </div>
</template>

<style scoped>
.article-edit { max-width: 860px; }
.article-edit-bar {
  position: sticky; bottom: -1.5rem; z-index: 6; margin: 0 -0.25rem -1.5rem; padding: 0.75rem 0.25rem;
  background: #fafafa; border-top: 1px solid #dee2e6;
}
.article-edit-bar .btn-primary:disabled { background-color: #e6a817; border-color: #e6a817; opacity: 0.5; }
</style>
