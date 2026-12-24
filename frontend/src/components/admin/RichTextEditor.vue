<script setup lang="ts">
// 文章內文編輯器：小標、粗體、清單、引言、連結、插圖
import { nextTick, ref, watch } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { useAdmin } from '../../composables/useApi'
import { safeUrl } from '../../utils/content'

const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; uploading: [value: boolean] }>()

const { uploadImage } = useAdmin()
const fileInput = ref<HTMLInputElement>()
const linkInput = ref<HTMLInputElement>()
const linkOpen = ref(false)
const linkUrl = ref('')
const error = ref('')
const uploading = ref(false)

// 只收自己上傳的圖：從 Word 或別的網站貼上的圖片連結會失效，不收
const SiteImage = Image.extend({ parseHTML: () => [{ tag: 'img[src^="/images/"]' }] })

const imagesIn = (data: DataTransfer | null) => [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/'))

const editor = useEditor({
  content: props.modelValue,
  extensions: [
    StarterKit.configure({
      heading: { levels: [2, 3] }, code: false, codeBlock: false, strike: false, underline: false,
      link: { openOnClick: false, defaultProtocol: 'https' },
    }),
    SiteImage,
  ],
  editorProps: {
    attributes: { class: 'article-editor-body', 'aria-label': '內文', role: 'textbox', 'aria-multiline': 'true' },
    handlePaste: (_view, event) => {
      const doc = new DOMParser().parseFromString(event.clipboardData?.getData('text/html') ?? '', 'text/html')
      // Word、試算表貼上時會同時帶文字和一張截圖，有文字就照文字貼
      if (!doc.body.textContent?.trim()) return addImages(imagesIn(event.clipboardData))
      error.value = doc.querySelector('img:not([src^="/images/"])')
        ? '文字貼好了，但裡面的圖片帶不過來，請把圖片存下來再用「插入圖片」放。'
        : ''
      return false
    },
    // 打到最下面時，游標不要被底部的按鈕列蓋住
    scrollThreshold: { top: 80, bottom: 140, left: 0, right: 0 },
    scrollMargin: { top: 80, bottom: 140, left: 0, right: 0 },
    handleDrop: (_view, event) => addImages(imagesIn(event.dataTransfer)),
  },
  onUpdate: ({ editor }) => emit('update:modelValue', editor.isEmpty ? '' : editor.getHTML()),
})

watch(() => props.modelValue, (value) => {
  const e = editor.value
  if (e && value !== (e.isEmpty ? '' : e.getHTML())) e.commands.setContent(value, { emitUpdate: false })
})

function addImages(files: File[]): boolean {
  if (!files.length) return false
  void uploadAll(files)
  return true
}

async function uploadAll(files: File[]) {
  error.value = ''
  uploading.value = true
  emit('uploading', true)
  const images: Array<{ type: string; attrs?: { src: string } }> = []
  try {
    for (const file of files) images.push({ type: 'image', attrs: { src: await uploadImage('article', file) } })
  } catch (e: any) {
    error.value = (images.length ? `只放進 ${images.length} 張，其他沒有成功：` : '圖片沒有放進去：') + (e.message || '上傳失敗')
  } finally {
    const e = editor.value
    // 後面接一個空段落、游標停在那裡，接著打字才不會把圖片取代掉
    if (e && images.length) e.chain().focus().insertContentAt(e.state.selection.to, [...images, { type: 'paragraph' }]).run()
    uploading.value = false
    emit('uploading', false)
  }
}

function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  addImages([...(input.files ?? [])])
  input.value = ''
}

async function openLink() {
  linkUrl.value = editor.value?.getAttributes('link').href ?? ''
  linkOpen.value = true
  await nextTick()
  linkInput.value?.focus()
}

function applyLink() {
  const raw = linkUrl.value.trim()
  const e = editor.value
  if (!e) return
  if (!raw) {
    e.chain().focus().extendMarkRange('link').unsetLink().run()
  } else {
    const href = safeUrl(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`)
    if (!href) {
      error.value = '網址不對，請貼 https:// 開頭的網址'
      return
    }
    // 沒有選取文字時，直接把網址放進去當文字
    if (e.state.selection.empty && !e.isActive('link')) {
      e.chain().focus().insertContent({ type: 'text', text: raw, marks: [{ type: 'link', attrs: { href } }] }).run()
    } else {
      e.chain().focus().extendMarkRange('link').setLink({ href }).run()
    }
  }
  error.value = ''
  linkOpen.value = false
}

const tools = [
  { label: '大標', on: () => editor.value?.isActive('heading', { level: 2 }), run: () => editor.value?.chain().focus().toggleHeading({ level: 2 }).run() },
  { label: '小標', on: () => editor.value?.isActive('heading', { level: 3 }), run: () => editor.value?.chain().focus().toggleHeading({ level: 3 }).run() },
  { label: '粗體', icon: 'bi-type-bold', on: () => editor.value?.isActive('bold'), run: () => editor.value?.chain().focus().toggleBold().run() },
  { label: '項目清單', icon: 'bi-list-ul', on: () => editor.value?.isActive('bulletList'), run: () => editor.value?.chain().focus().toggleBulletList().run() },
  { label: '編號清單', icon: 'bi-list-ol', on: () => editor.value?.isActive('orderedList'), run: () => editor.value?.chain().focus().toggleOrderedList().run() },
  { label: '引言', icon: 'bi-quote', on: () => editor.value?.isActive('blockquote'), run: () => editor.value?.chain().focus().toggleBlockquote().run() },
  { label: '連結', icon: 'bi-link-45deg', on: () => editor.value?.isActive('link'), run: openLink },
]
</script>

<template>
  <div class="article-editor">
    <div class="article-editor-tools" role="toolbar" aria-label="內文格式">
      <button
        v-for="tool in tools"
        :key="tool.label"
        type="button"
        class="btn btn-sm"
        :class="tool.on() ? 'btn-secondary' : 'btn-light'"
        :title="tool.label"
        :aria-label="tool.label"
        :aria-pressed="!!tool.on()"
        @mousedown.prevent
        @click="tool.run()"
      ><i v-if="tool.icon" class="bi" :class="tool.icon" aria-hidden="true"></i><template v-else>{{ tool.label }}</template></button>
      <button type="button" class="btn btn-sm btn-light" :disabled="uploading" @click="fileInput?.click()">
        <i class="bi bi-image" aria-hidden="true"></i> {{ uploading ? '上傳中…' : '插入圖片' }}
      </button>
      <input ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden @change="onFile" />
      <div v-if="linkOpen" class="article-editor-link">
        <input
          ref="linkInput"
          v-model="linkUrl"
          type="text"
          inputmode="url"
          class="form-control form-control-sm"
          placeholder="貼上網址；清空就是拿掉連結"
          aria-label="連結網址"
          @keydown.enter.prevent="applyLink"
          @keydown.esc.prevent="linkOpen = false"
        />
        <button type="button" class="btn btn-sm btn-primary text-nowrap" @click="applyLink">套用</button>
        <button type="button" class="btn btn-sm btn-light text-nowrap" @click="linkOpen = false">取消</button>
      </div>
      <div v-if="error" class="text-danger small w-100" role="alert">{{ error }}</div>
    </div>
    <EditorContent :editor="editor" />
  </div>
</template>

<style scoped>
.article-editor { border: 1.5px solid #dee2e6; border-radius: 8px; background: #fff; }
.article-editor-tools {
  position: sticky; top: -1.5rem; z-index: 5; display: flex; flex-wrap: wrap; gap: 0.25rem;
  padding: 0.5rem; background: #f8f9fa; border-bottom: 1px solid #dee2e6; border-radius: 8px 8px 0 0;
}
.article-editor-link { display: flex; gap: 0.25rem; flex: 1 1 100%; }
:deep(.article-editor-body) { min-height: 22rem; padding: 1.25rem; outline: none; font-size: 1.05rem; line-height: 1.9; overflow-wrap: anywhere; }
:deep(.article-editor-body p) { margin-bottom: 1rem; }
:deep(.article-editor-body h2) { font-size: 1.5rem; font-weight: 700; margin: 1.75rem 0 0.75rem; }
:deep(.article-editor-body h3) { font-size: 1.2rem; font-weight: 700; margin: 1.5rem 0 0.5rem; }
:deep(.article-editor-body blockquote) { padding-left: 1rem; border-left: 4px solid #ffe600; }
:deep(.article-editor-body li > p) { margin-bottom: 0; }
:deep(.article-editor-body img) { display: block; max-width: 100%; height: auto; margin: 0 auto 1rem; }
:deep(.article-editor-body img.ProseMirror-selectednode) { outline: 3px solid #0068b7; }
</style>
