<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, useAdmin } from '../../composables/useApi'
import ImageUploadField from '../../components/ImageUploadField.vue'
import RichTextEditor from '../../components/admin/RichTextEditor.vue'
import type { AdminArticle, Member } from '../../types'

const props = defineProps<{ id: string }>() // 'new' = 新文章
const router = useRouter()
const { getAll, getArticle, saveArticle } = useAdmin()

type Form = Pick<AdminArticle, 'title' | 'category' | 'author' | 'content' | 'image_url'>
const pick = (a: Form): Form => ({ title: a.title, category: a.category, author: a.author, content: a.content, image_url: a.image_url })
const emptyForm = (): Form => ({ title: '', category: '', author: '', content: '', image_url: '' })

const saved = ref<AdminArticle | null>(null) // 伺服器上的版本
const form = ref<Form>(emptyForm())
const baseUpdatedAt = ref('') // 這次編輯是從哪一版開始改的
const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const uploading = ref(false)
const message = ref('')
const error = ref('')
const conflict = ref(false)
const restored = ref(false)

const DEFAULT_CATEGORIES = ['遊戲方法', '觀察與故事', '論壇與活動紀錄', '遊戲權利']
const categories = ref(DEFAULT_CATEGORIES)
const authors = ref<string[]>([])

const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(saved.value ? pick(saved.value) : emptyForm()))

// 還沒存的內容先留在這台電腦：關掉分頁、登入過期、斷網都接得回來
const backupKey = () => `ipat_article_${saved.value?.id ?? 'new'}`
function writeBackup() {
  try {
    if (dirty.value) localStorage.setItem(backupKey(), JSON.stringify({ form: form.value, base: baseUpdatedAt.value }))
    else localStorage.removeItem(backupKey())
  } catch { /* 空間滿了或被瀏覽器擋掉：不影響編輯 */ }
}
function readBackup(): { form: Form; base: string } | null {
  try {
    const backup = JSON.parse(localStorage.getItem(backupKey()) ?? 'null')
    return typeof backup?.form?.content === 'string' ? backup : null
  } catch {
    return null
  }
}

function useSaved(article: AdminArticle | null) {
  saved.value = article
  form.value = article ? pick(article) : emptyForm()
  baseUpdatedAt.value = article?.updated_at ?? ''
  conflict.value = false
  restored.value = false
}

async function load() {
  loadError.value = ''
  loading.value = true
  try {
    useSaved(props.id === 'new' ? null : await getArticle(props.id))
    const backup = readBackup()
    if (backup) {
      form.value = { ...emptyForm(), ...backup.form }
      baseUpdatedAt.value = backup.base
      restored.value = dirty.value
    }
  } catch (e: any) {
    loadError.value = '讀取失敗：' + (e.message || '未知錯誤')
  } finally {
    loading.value = false
  }
}

watch(form, () => {
  if (loading.value) return
  if (dirty.value) message.value = ''
  writeBackup()
}, { deep: true })

async function save(published: boolean) {
  if (saving.value || uploading.value) return
  error.value = ''
  message.value = ''
  if (!form.value.title.trim()) {
    error.value = '請先填標題'
    return
  }
  saving.value = true
  const sent = { ...form.value }
  try {
    const wasPublished = !!saved.value?.published
    const id = saved.value?.id
    const result = await saveArticle(
      { ...sent, published, ...(id ? { base_updated_at: baseUpdatedAt.value } : {}) }, id)
    // 存檔途中又打的字要留著
    const typedMore = JSON.stringify(form.value) !== JSON.stringify(sent)
    const current = { ...form.value }
    if (!id) localStorage.removeItem(backupKey()) // 新文章有了編號，「新增」那份暫存用不到了
    useSaved(result)
    if (typedMore) form.value = current
    message.value = published ? (wasPublished ? '已更新，網站上已經是新的內容' : '已上架') : wasPublished ? '已下架，網站上看不到了' : '草稿已存'
    writeBackup()
    if (!id) await router.replace(`/admin/articles/${result.id}`)
  } catch (e: any) {
    conflict.value = e instanceof ApiError && e.code === 'ARTICLE_CONFLICT'
    if (!conflict.value) error.value = '沒有存成功，你寫的內容還在：' + (e.message || '未知錯誤')
  } finally {
    saving.value = false
  }
}

function discard() {
  useSaved(saved.value)
  writeBackup()
}

// 別人先存過：看對方的版本，或用自己的蓋過去
async function resolveConflict(keepMine: boolean) {
  try {
    const latest = await getArticle(props.id)
    if (keepMine) {
      saved.value = latest
      baseUpdatedAt.value = latest.updated_at
      conflict.value = false
      await save(!!latest.published)
    } else {
      useSaved(latest)
      writeBackup()
    }
  } catch (e: any) {
    error.value = '讀取失敗：' + (e.message || '未知錯誤')
  }
}

const warnUploading = (event: BeforeUnloadEvent) => { if (saving.value || uploading.value) event.preventDefault() }
// 新文章存檔後網址會換成它的編號，那不用重讀
watch(() => props.id, (id) => { if (id !== saved.value?.id) load() })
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
onBeforeUnmount(() => window.removeEventListener('beforeunload', warnUploading))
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
        <ImageUploadField v-model="form.image_url" category="article" label="封面圖（可以不放）" />
      </div>
      <div class="mb-3">
        <div class="form-label">內文</div>
        <RichTextEditor v-model="form.content" @uploading="uploading = $event" />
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
            <button type="button" class="btn btn-primary" :disabled="saving || uploading || conflict || !dirty" @click="save(true)">更新文章</button>
            <button type="button" class="btn btn-outline-secondary" :disabled="saving || uploading || conflict" @click="save(false)">下架</button>
            <a :href="`/articles/${saved.id}`" target="_blank" class="btn btn-link">看網頁</a>
          </template>
          <template v-else>
            <button type="button" class="btn btn-primary" :disabled="saving || uploading || conflict" @click="save(true)">上架</button>
            <button type="button" class="btn btn-outline-secondary" :disabled="saving || uploading || conflict || !dirty" @click="save(false)">存成草稿</button>
          </template>
          <span class="small text-muted" role="status">
            {{ saving ? '儲存中…' : uploading ? '圖片上傳中…' : message || (dirty ? '還沒存（先留在這台裝置上）' : '') }}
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
